const express = require("express");
const { query } = require("../config/db");
const {
  mapBrand,
  mapCategory,
  mapProduct,
  mapVariety,
  mapReview,
  mapBlogPost
} = require("../models/mappers");
const { DEFAULT_BRAND } = require("../seed/defaultData");

const router = express.Router();

router.get("/", async (_req, res) => {
  try {
    const [brandRes, catRes, prodRes, varRes, revRes, blogRes] = await Promise.all([
      query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1"),
      query("SELECT * FROM categories ORDER BY sort_order ASC, created_at ASC"),
      query("SELECT * FROM products ORDER BY sort_order ASC, created_at DESC"),
      query("SELECT * FROM varieties ORDER BY sort_order ASC"),
      query("SELECT * FROM reviews ORDER BY is_default ASC, created_at DESC, id DESC"),
      query("SELECT * FROM blog_posts ORDER BY sort_order ASC, created_at DESC")
    ]);

    const brandObj = mapBrand(brandRes.rows[0]) || DEFAULT_BRAND;
    const tickerSlides =
      Array.isArray(brandObj.tickerSlides) && brandObj.tickerSlides.length
        ? brandObj.tickerSlides
        : DEFAULT_BRAND.tickerSlides;

    const allReviews = revRes.rows.map(mapReview);
    const userReviews = allReviews.filter((r) => !r.isDefault);
    const defaultTestimonials = allReviews.filter((r) => r.isDefault);

    res.json({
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
      categories: catRes.rows.map(mapCategory),
      products: prodRes.rows.map(mapProduct),
      varieties: varRes.rows.map(mapVariety),
      testimonials: [...userReviews, ...defaultTestimonials],
      userReviews,
      defaultTestimonials,
      blogPosts: blogRes.rows.map(mapBlogPost)
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load storefront data", details: err.message });
  }
});

module.exports = router;
