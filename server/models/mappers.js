function normalizeWhatsappDigits(value, fallback = "918925189720") {
  const digits = String(value || "").replace(/\D+/g, "");
  if (!digits) return fallback;
  return digits.length === 10 ? `91${digits}` : digits;
}

function mapBrand(row) {
  if (!row) return null;
  return {
    name: row.name,
    subname: row.subname,
    tagline: row.tagline,
    logo: row.logo,
    phone: row.phone,
    email: row.email,
    address: row.address,
    whatsappNumber: normalizeWhatsappDigits(row.whatsapp_number),
    freeDeliveryMin: Number(row.free_delivery_min) || 499,
    tickerSlides: Array.isArray(row.ticker_slides) ? row.ticker_slides : []
  };
}

function mapCategory(row) {
  return {
    id: row.id,
    name: row.name,
    image: row.image,
    description: row.description,
    count: row.count,
    sortOrder: Number(row.sort_order) || 0
  };
}

function clampOfferPercent(value) {
  const n = Math.floor(Number(value) || 0);
  return Math.min(90, Math.max(0, n));
}

function computeOfferPrice(basePrice, offerPercent) {
  const base = Number(basePrice) || 0;
  const pct = clampOfferPercent(offerPercent);
  if (pct <= 0 || base <= 0) return base;
  return Math.max(1, Math.round((base * (100 - pct)) / 100));
}

function mapProduct(row) {
  const price = Number(row.price);
  const offerPercent = clampOfferPercent(row.offer_percent);
  const videos = (
    Array.isArray(row.videos) && row.videos.length
      ? row.videos
      : row.video
      ? [row.video]
      : []
  )
    .map((v) => String(v || "").trim())
    .filter(Boolean)
    .slice(0, 2);
  return {
    id: row.id,
    name: row.name,
    localName: row.local_name,
    category: row.category,
    variety: row.variety,
    price,
    offerPercent,
    offerPrice: computeOfferPrice(price, offerPercent),
    unit: row.unit,
    rating: Number(row.rating),
    reviews: row.reviews,
    image: row.image,
    images: Array.isArray(row.images) ? row.images.slice(0, 4) : [row.image],
    video: videos[0] || "",
    videos,
    badge: row.badge,
    mostSold: Boolean(row.most_sold),
    origin: row.origin,
    netWeight: row.net_weight,
    cuts: Array.isArray(row.cuts) ? row.cuts : ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: Array.isArray(row.cooking_best) ? row.cooking_best : ["Tawa Fry", "Coastal Curry", "Grill"],
    nutrition: row.nutrition || { protein: "20g", calories: "120 kcal", omega3: "1.1g" },
    shelfLife: row.shelf_life,
    prepNote: row.prep_note,
    description: row.description,
    story: row.story,
    sortOrder: Number(row.sort_order) || 0,
    shortDescription: row.short_description || "",
    seoTitle: row.seo_title || "",
    metaDescription: row.meta_description || "",
    seoKeywords: Array.isArray(row.seo_keywords) ? row.seo_keywords : [],
    imageAlt: row.image_alt || "",
    faqs: Array.isArray(row.faqs) ? row.faqs : [],
    tags: Array.isArray(row.tags) ? row.tags : [],
    status: row.status || "active",
    available:
      (row.status || "active") === "active" &&
      (row.stock_qty === null || row.stock_qty === undefined || row.stock_qty > 0),
    lowStock:
      row.stock_qty !== null && row.stock_qty !== undefined && row.stock_qty > 0 && row.stock_qty <= 5
  };
}

function mapProductAdmin(row) {
  return {
    ...mapProduct(row),
    stockQty: row.stock_qty === null || row.stock_qty === undefined ? null : Number(row.stock_qty)
  };
}

function mapVariety(row) {
  return {
    id: row.id,
    name: row.name,
    image: row.image,
    subtitle: row.subtitle,
    link: row.link,
    sortOrder: Number(row.sort_order) || 0
  };
}

function mapOrder(row) {
  return {
    id: row.id,
    customer: row.customer,
    phone: row.phone,
    address: row.address,
    pincode: row.pincode,
    slot: row.slot,
    promoCode: row.promo_code,
    discount: Number(row.discount) || 0,
    deliveryFee: Number(row.delivery_fee) || 0,
    items: Array.isArray(row.items) ? row.items : [],
    total: Number(row.total) || 0,
    method: row.method,
    status: row.status,
    paymentStatus: row.payment_status || "unpaid",
    createdAtLabel: row.created_at_label,
    userId: row.user_id ? String(row.user_id) : null,
    userEmail: row.user_email || "",
    createdAt: row.created_at
  };
}

function mapReview(row) {
  return {
    _id: String(row.id),
    id: String(row.id),
    name: row.name,
    quote: row.quote,
    rating: Number(row.rating) || 5,
    avatar: row.avatar || "",
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at
  };
}

function mapBlogPost(row) {
  return {
    id: row.id,
    category: row.category,
    date: row.date,
    readTime: row.read_time,
    title: row.title,
    excerpt: row.excerpt,
    image: row.image,
    body: row.body,
    sortOrder: Number(row.sort_order) || 0
  };
}

function mapUser(row) {
  return {
    id: String(row.id),
    name: row.name,
    phone: row.phone,
    email: row.email,
    address: row.address || "",
    pincode: row.pincode || "",
    avatar: row.avatar || "",
    role: row.role,
    provider: row.provider
  };
}

function mapInquiry(row) {
  return {
    id: String(row.id),
    name: row.name,
    phone: row.phone,
    topic: row.topic,
    message: row.message,
    createdAt: row.created_at
  };
}

function mapPromoOffer(row) {
  const scope =
    row.scope === "customer"
      ? "customer"
      : row.scope === "new_user"
      ? "new_user"
      : "threshold";
  const validUntil = row.valid_until ? new Date(row.valid_until).toISOString() : null;
  const isExpired = Boolean(validUntil && new Date(validUntil).getTime() < Date.now());
  return {
    id: String(row.id),
    code: String(row.code || "").toUpperCase(),
    title: row.title || "",
    discountPercent: Number(row.discount_percent) || 0,
    scope,
    customerId: row.customer_id !== null && row.customer_id !== undefined ? String(row.customer_id) : "",
    customerEmail: row.customer_email || "",
    customerName: row.customer_name || "",
    minProductsQty: Number(row.min_products_qty) || 0,
    minPurchaseAmount: Number(row.min_purchase_amount) || 0,
    validDays: row.valid_days !== null && row.valid_days !== undefined ? Number(row.valid_days) : null,
    validUntil,
    isExpired,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

module.exports = {
  clampOfferPercent,
  computeOfferPrice,
  mapBrand,
  mapCategory,
  mapProduct,
  mapProductAdmin,
  mapVariety,
  mapOrder,
  mapReview,
  mapBlogPost,
  mapUser,
  mapInquiry,
  mapPromoOffer
};
