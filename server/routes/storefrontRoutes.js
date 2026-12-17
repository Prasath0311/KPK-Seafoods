const express = require("express");
const { query } = require("../config/db");
const {
  mapBrand,
  mapCategory,
  mapProduct,
  mapProductAdmin,
  mapVariety,
  mapReview,
  mapBlogPost
} = require("../models/mappers");
const { attachAiFlags } = require("../models/aiFlags");
const { hasAdminRead } = require("../middleware/auth");
const { DEFAULT_BRAND } = require("../seed/defaultData");
const { getCachedStorefront, setCachedStorefront } = require("../utils/storefrontCache");
const { getPublicNewUserOffers } = require("../services/pricing");

const router = express.Router();

function buildStorefrontQuery(includeAllProducts = false) {
  const prodWhere = includeAllProducts ? "" : "WHERE p.status = 'active'";
  return `
  SELECT
    (SELECT row_to_json(b) FROM (SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1) b) AS brand,
    (SELECT COALESCE(json_agg(c ORDER BY c.sort_order ASC, c.created_at ASC), '[]'::json) FROM categories c) AS categories,
    (SELECT COALESCE(json_agg(p ORDER BY p.sort_order ASC, p.created_at DESC), '[]'::json) FROM products p ${prodWhere}) AS products,
    (SELECT COALESCE(json_agg(v ORDER BY v.sort_order ASC), '[]'::json) FROM varieties v) AS varieties,
    (SELECT COALESCE(json_agg(r ORDER BY r.is_default ASC, r.created_at DESC, r.id DESC), '[]'::json) FROM reviews r) AS reviews,
    (SELECT COALESCE(json_agg(bp ORDER BY bp.sort_order ASC, bp.created_at DESC), '[]'::json) FROM blog_posts bp) AS blogs
  `;
}

router.get("/", async (req, res) => {
  try {
    const admin = req.query.admin === "1" && (await hasAdminRead(req, "products"));
    const bypassCache = admin || (req.query && req.query.fresh === "1");
    if (!bypassCache) {
      const cached = getCachedStorefront();
      if (cached) {
        res.setHeader("ETag", cached.etag);
        res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
        res.setHeader("X-Storefront-Cache", "HIT");
        if (req.headers["if-none-match"] === cached.etag) {
          return res.status(304).end();
        }
        return res.type("application/json").send(cached.jsonString);
      }
    }

    const [result, newUserOffers] = await Promise.all([
      query(buildStorefrontQuery(admin)),
      getPublicNewUserOffers(query).catch(() => [])
    ]);
    const agg = result.rows[0] || {};

    const brandObj = mapBrand(agg.brand) || DEFAULT_BRAND;
    const tickerSlides =
      Array.isArray(brandObj.tickerSlides) && brandObj.tickerSlides.length
        ? brandObj.tickerSlides
        : DEFAULT_BRAND.tickerSlides;

    const allReviews = (Array.isArray(agg.reviews) ? agg.reviews : []).map(mapReview);
    const userReviews = allReviews.filter((r) => !r.isDefault);
    const defaultTestimonials = allReviews.filter((r) => r.isDefault);
    const mappedProducts = await attachAiFlags(
      (Array.isArray(agg.products) ? agg.products : []).map(admin ? mapProductAdmin : mapProduct)
    );

    const payload = {
      brand: {
        name: brandObj.name,
        subname: brandObj.subname,
        tagline: brandObj.tagline,
        logo: brandObj.logo,
        phone: brandObj.phone,
        email: brandObj.email,
        address: brandObj.address,
        whatsappNumber: brandObj.whatsappNumber,
        freeDeliveryMin: brandObj.freeDeliveryMin
      },
      tickerSlides,
      categories: (Array.isArray(agg.categories) ? agg.categories : []).map(mapCategory),
      products: mappedProducts,
      varieties: (Array.isArray(agg.varieties) ? agg.varieties : []).map(mapVariety),
      testimonials: [...userReviews, ...defaultTestimonials],
      userReviews,
      defaultTestimonials,
      blogPosts: (Array.isArray(agg.blogs) ? agg.blogs : []).map(mapBlogPost),
      newUserOffers
    };

    if (admin) {
      res.setHeader("Cache-Control", "no-store");
      return res.json(payload);
    }

    const cached = setCachedStorefront(payload);
    res.setHeader("ETag", cached.etag);
    res.setHeader("Cache-Control", bypassCache ? "no-store" : "public, max-age=0, must-revalidate");
    res.setHeader("X-Storefront-Cache", "MISS");
    return res.type("application/json").send(cached.jsonString);
  } catch (err) {
    return res.status(500).json({ error: "Failed to load storefront data", details: err.message });
  }
});

module.exports = router;
