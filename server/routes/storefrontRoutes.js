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
const {
  DEFAULT_BRAND,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  DEFAULT_TESTIMONIALS,
  DEFAULT_VARIETIES,
  DEFAULT_BLOG_POSTS
} = require("../seed/defaultData");

const router = express.Router();

const CATEGORY_IMAGE_DEFAULTS = {
  "fresh-fish": "/assets/images/fish-king.webp",
  prawns: "/assets/images/prawns.webp",
  crabs: "/assets/images/crab.webp",
  squid: "/assets/images/squid.webp",
  salmon: "/assets/images/salmon.webp",
  others: "/assets/images/river-fish.webp",
  "sea-water": "/assets/images/fish-king.webp",
  "river-fish": "/assets/images/river-fish.webp",
  "prawns-shrimps": "/assets/images/prawns.webp",
  "squid-octopus": "/assets/images/squid.webp"
};

function hasText(v) {
  return typeof v === "string" && v.trim().length > 0;
}

async function safeQuery(sql, params) {
  try {
    const res = await query(sql, params);
    return res && Array.isArray(res.rows) ? res.rows : null;
  } catch (err) {
    console.warn("[Storefront] Database query unavailable, using built-in defaults:", err.message);
    return null;
  }
}

router.get("/", async (_req, res) => {
  const [brandRows, catRows, prodRows, varRows, revRows, blogRows] = await Promise.all([
    safeQuery("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1"),
    safeQuery("SELECT * FROM categories ORDER BY sort_order ASC, created_at ASC"),
    safeQuery("SELECT * FROM products ORDER BY sort_order ASC, created_at DESC"),
    safeQuery("SELECT * FROM varieties ORDER BY sort_order ASC"),
    safeQuery("SELECT * FROM reviews ORDER BY is_default ASC, created_at DESC, id DESC"),
    safeQuery("SELECT * FROM blog_posts ORDER BY sort_order ASC, created_at DESC")
  ]);

  const rawBrand = brandRows && brandRows[0] ? mapBrand(brandRows[0]) : null;
  const brandObj = rawBrand
    ? {
        name: hasText(rawBrand.name) ? rawBrand.name : DEFAULT_BRAND.name,
        subname: hasText(rawBrand.subname) ? rawBrand.subname : DEFAULT_BRAND.subname,
        tagline: hasText(rawBrand.tagline) ? rawBrand.tagline : DEFAULT_BRAND.tagline,
        logo: hasText(rawBrand.logo) ? rawBrand.logo : DEFAULT_BRAND.logo,
        phone: hasText(rawBrand.phone) ? rawBrand.phone : DEFAULT_BRAND.phone,
        email: hasText(rawBrand.email) ? rawBrand.email : DEFAULT_BRAND.email,
        address: hasText(rawBrand.address) ? rawBrand.address : DEFAULT_BRAND.address,
        whatsappNumber: hasText(rawBrand.whatsappNumber)
          ? rawBrand.whatsappNumber
          : DEFAULT_BRAND.whatsappNumber,
        freeDeliveryMin:
          Number(rawBrand.freeDeliveryMin) > 0
            ? Number(rawBrand.freeDeliveryMin)
            : DEFAULT_BRAND.freeDeliveryMin
      }
    : { ...DEFAULT_BRAND };

  const tickerSlides =
    rawBrand && Array.isArray(rawBrand.tickerSlides) && rawBrand.tickerSlides.length
      ? rawBrand.tickerSlides
      : DEFAULT_BRAND.tickerSlides;

  const categories =
    catRows && catRows.length
      ? catRows.map((row) => {
          const item = mapCategory(row);
          if (!hasText(item.image)) {
            const defCat = DEFAULT_CATEGORIES.find((c) => c.id === item.id);
            item.image = (defCat && defCat.image) || CATEGORY_IMAGE_DEFAULTS[item.id] || "/assets/images/fish-king.webp";
          }
          return item;
        })
      : DEFAULT_CATEGORIES;

  const products =
    prodRows && prodRows.length
      ? prodRows.map((row) => {
          const item = mapProduct(row);
          const defProd = DEFAULT_PRODUCTS.find((p) => p.id === item.id);
          const fallbackImg =
            (defProd && defProd.image) ||
            CATEGORY_IMAGE_DEFAULTS[item.category] ||
            CATEGORY_IMAGE_DEFAULTS[item.variety] ||
            "/assets/images/fish-king.webp";
          if (!hasText(item.image)) {
            item.image = fallbackImg;
          }
          const cleanImgs = Array.isArray(item.images) ? item.images.filter(hasText) : [];
          item.images = cleanImgs.length ? cleanImgs : [item.image];
          return item;
        })
      : DEFAULT_PRODUCTS;

  const varieties =
    varRows && varRows.length
      ? varRows.map((row) => {
          const item = mapVariety(row);
          if (!hasText(item.image)) {
            const defVar = DEFAULT_VARIETIES.find((v) => v.id === item.id);
            item.image = (defVar && defVar.image) || CATEGORY_IMAGE_DEFAULTS[item.id] || "/assets/images/fish-king.webp";
          }
          return item;
        })
      : DEFAULT_VARIETIES;

  const allReviews =
    revRows && revRows.length
      ? revRows.map(mapReview)
      : DEFAULT_TESTIMONIALS.map((r, i) => ({
          _id: `default-rev-${i + 1}`,
          id: `default-rev-${i + 1}`,
          ...r
        }));
  const userReviews = allReviews.filter((r) => !r.isDefault);
  const defaultTestimonials = allReviews.filter((r) => r.isDefault);

  const blogPosts =
    blogRows && blogRows.length
      ? blogRows.map((row) => {
          const item = mapBlogPost(row);
          if (!hasText(item.image)) {
            const defBlog = DEFAULT_BLOG_POSTS.find((b) => b.id === item.id);
            item.image = (defBlog && defBlog.image) || "/assets/images/hero-platter.webp";
          }
          return item;
        })
      : DEFAULT_BLOG_POSTS;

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
    categories,
    products,
    varieties,
    testimonials: [...userReviews, ...defaultTestimonials],
    userReviews,
    defaultTestimonials,
    blogPosts
  });
});

module.exports = router;
