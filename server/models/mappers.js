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
    whatsappNumber: row.whatsapp_number,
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

function mapProduct(row) {
  return {
    id: row.id,
    name: row.name,
    localName: row.local_name,
    category: row.category,
    variety: row.variety,
    price: Number(row.price),
    unit: row.unit,
    rating: Number(row.rating),
    reviews: row.reviews,
    image: row.image,
    images: Array.isArray(row.images) ? row.images : [row.image],
    video: row.video || "",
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
    sortOrder: Number(row.sort_order) || 0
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

module.exports = {
  mapBrand,
  mapCategory,
  mapProduct,
  mapVariety,
  mapOrder,
  mapReview,
  mapBlogPost,
  mapUser,
  mapInquiry
};
