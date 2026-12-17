// Deterministic, read-only tools the shopping assistant may use. Every fact the assistant states
// (price, availability, delivery, order status) must come from here, never from the language model.
const { query } = require("../../config/db");
const { mapBrand, mapOrder, clampOfferPercent, computeOfferPrice } = require("../../models/mappers");
const { DEFAULT_BRAND } = require("../../seed/defaultData");
const { quoteCart, STANDARD_FEE, phoneDigits } = require("../pricing");
const intel = require("../intel");

const AVAILABLE = "status = 'active' AND (stock_qty IS NULL OR stock_qty > 0)";

// Common alternative names for the same species/product (naming only, no claims).
const SYNONYMS = {
  prawn: ["prawn", "prawns", "shrimp", "eral", "iral"],
  seer: ["seer", "vanjaram", "king", "kingfish"],
  crab: ["crab", "crabs", "nandu"],
  squid: ["squid", "kanava", "calamari"],
  sardine: ["sardine", "mathi", "oil sardine"],
  mackerel: ["mackerel", "ayala", "kanangathi"],
  pomfret: ["pomfret", "vavval"],
  salmon: ["salmon"]
};
const STOP = new Set(["the", "and", "for", "with", "what", "which", "can", "have", "any", "fish", "seafood", "some", "need",
  "want", "buy", "order", "get", "show", "give", "me", "my", "you", "your", "please", "tell", "about", "available", "today",
  "best", "good", "suitable", "something", "options", "option", "price", "cost", "how", "much", "are", "there", "is", "do", "does"]);

const clampInt = (v, lo, hi, d) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

function factOf(row) {
  const cuts = Array.isArray(row.cuts) && row.cuts.length ? row.cuts : ["Cleaned & Ready"];
  const basePrice = Number(row.price);
  const offerPercent = clampOfferPercent(row.offer_percent);
  const effectivePrice = computeOfferPrice(basePrice, offerPercent);
  return {
    id: row.id,
    name: row.name,
    localName: row.local_name || "",
    category: row.category || "",
    variety: row.variety || "",
    price: effectivePrice,
    originalPrice: basePrice,
    offerPercent,
    unit: row.unit || "kg",
    cuts,
    rating: Number(row.rating) || null,
    reviews: Number(row.reviews) || 0,
    lowStock: row.stock_qty !== null && row.stock_qty !== undefined && row.stock_qty > 0 && row.stock_qty <= 5,
    // Only owner-entered values; defaults are never presented as facts.
    cookingBest: Array.isArray(row.cooking_best) ? row.cooking_best.slice(0, 4) : [],
    netWeight: row.net_weight || "",
    mostSold: Boolean(row.most_sold)
  };
}

async function allAvailable() {
  const r = await query(`SELECT * FROM products WHERE ${AVAILABLE} ORDER BY most_sold DESC, sort_order ASC LIMIT 400`);
  return r.rows;
}

function tokensOf(text) {
  const t = String(text || "").toLowerCase().replace(/[^a-z0-9\u0b80-\u0bff\s]/g, " ").split(/\s+/).filter(Boolean);
  const out = new Set();
  for (const w of t) {
    if (STOP.has(w) || w.length < 3) continue;
    out.add(w);
    for (const group of Object.values(SYNONYMS)) if (group.includes(w)) group.forEach((g) => out.add(g));
  }
  return [...out];
}

function scoreRow(row, tokens) {
  const hay = {
    name: String(row.name || "").toLowerCase(),
    local: String(row.local_name || "").toLowerCase(),
    variety: String(row.variety || "").toLowerCase(),
    category: String(row.category || "").toLowerCase(),
    tags: (Array.isArray(row.tags) ? row.tags : []).join(" ").toLowerCase()
  };
  let s = 0;
  for (const t of tokens) {
    if (hay.name.includes(t) || hay.local.includes(t)) s += 5;
    if (hay.variety.includes(t)) s += 3;
    if (hay.category.includes(t)) s += 3;
    if (hay.tags.includes(t)) s += 1;
  }
  return s;
}

async function searchProducts(args = {}) {
  const limit = clampInt(args.limit, 1, 8, 5);
  const rows = await allAvailable();
  let pool = rows;
  const cat = String(args.category || "").trim().toLowerCase();
  if (cat) {
    const inCat = rows.filter((r) => String(r.category || "").toLowerCase().includes(cat));
    if (inCat.length) pool = inCat;
  }
  const maxPrice = Number(args.maxPrice);
  if (Number.isFinite(maxPrice) && maxPrice > 0) pool = pool.filter((r) => Number(r.price) <= maxPrice);
  const tokens = tokensOf(args.query);
  let ranked;
  let matched = true;
  if (tokens.length) {
    const scored = pool.map((r) => ({ r, s: scoreRow(r, tokens) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    ranked = scored.map((x) => x.r);
    if (!ranked.length) matched = false;
  } else {
    ranked = pool;
  }
  return {
    tool: "search_products",
    matched,
    categoryFilter: cat || null,
    products: ranked.slice(0, limit).map(factOf)
  };
}

async function listCategories() {
  const r = await query(`SELECT category, COUNT(*)::int AS n, MIN(price)::numeric AS from_price FROM products WHERE ${AVAILABLE} GROUP BY category ORDER BY n DESC`);
  return { tool: "list_categories", categories: r.rows.map((x) => ({ category: x.category, productCount: x.n, fromPrice: Number(x.from_price) })) };
}

async function popularNow(args = {}) {
  const items = await intel.popular(clampInt(args.limit, 1, 8, 5));
  const ids = items.map((i) => i.product.id);
  const rows = ids.length ? (await query("SELECT * FROM products WHERE id = ANY($1::text[])", [ids])).rows : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { tool: "popular_now", products: ids.map((id) => byId.get(id)).filter(Boolean).map(factOf) };
}

async function forYou(args = {}, ctx = {}) {
  if (!ctx.userId && !ctx.visitorId) return { tool: "for_you", products: [], note: "no-profile" };
  const items = await intel.personalized({ userId: ctx.userId, visitorId: ctx.visitorId, limit: clampInt(args.limit, 1, 6, 4) });
  const ids = items.map((i) => i.product.id);
  const rows = ids.length ? (await query("SELECT * FROM products WHERE id = ANY($1::text[])", [ids])).rows : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { tool: "for_you", products: ids.map((id) => byId.get(id)).filter(Boolean).map(factOf), basis: items[0] ? items[0].basis : null };
}

async function compareProducts(args = {}) {
  const names = (Array.isArray(args.names) ? args.names : []).map((n) => String(n).slice(0, 60)).slice(0, 3);
  const found = [];
  for (const n of names) {
    const r = await searchProducts({ query: n, limit: 1 });
    if (r.products[0] && !found.some((f) => f.id === r.products[0].id)) found.push(r.products[0]);
  }
  return { tool: "compare_products", products: found, requested: names.length };
}

async function deliveryCheck(args = {}) {
  const brandRow = (await query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1")).rows[0];
  const brand = mapBrand(brandRow) || DEFAULT_BRAND;
  const base = { tool: "delivery_check", freeDeliveryMin: Number(brand.freeDeliveryMin || 499), standardFee: STANDARD_FEE };
  const cfg = (await query("SELECT COUNT(*)::int AS n FROM delivery_areas WHERE active")).rows[0].n;
  if (!cfg) return { ...base, configured: false };
  const pin = String(args.pincode || "").trim();
  if (/^\d{6}$/.test(pin)) {
    const a = (await query("SELECT * FROM delivery_areas WHERE pincode = $1 AND active", [pin])).rows[0];
    return a
      ? { ...base, configured: true, serviceable: true, pincode: pin, area: a.area_name, city: a.city, fee: a.delivery_fee, minOrder: a.min_order }
      : { ...base, configured: true, serviceable: false, pincode: pin };
  }
  const place = String(args.place || "").trim().slice(0, 40);
  if (place.length >= 3) {
    const r = await query(
      "SELECT * FROM delivery_areas WHERE active AND (area_name ILIKE $1 OR city ILIKE $1) ORDER BY pincode LIMIT 6", [`%${place}%`]);
    return r.rows.length
      ? { ...base, configured: true, serviceable: true, place, areas: r.rows.map((a) => ({ pincode: a.pincode, area: a.area_name, city: a.city, fee: a.delivery_fee, minOrder: a.min_order })) }
      : { ...base, configured: true, serviceable: false, place };
  }
  return { ...base, configured: true, needsLocation: true };
}

// Plans only from real prices; quantities are whole units of each product's own unit.
async function budgetPlan(args = {}) {
  const budget = clampInt(args.budget, 100, 200000, 0);
  if (!budget) return { tool: "budget_plan", needsBudget: true };
  const rows = await allAvailable();
  const perCat = new Map();
  for (const r of rows) if (!perCat.has(r.category)) perCat.set(r.category, r);
  const picks = [...perCat.values()].filter((r) => computeOfferPrice(r.price, r.offer_percent) <= budget).slice(0, 3);
  const shares = picks.length === 1 ? [1] : picks.length === 2 ? [0.6, 0.4] : [0.5, 0.3, 0.2];
  const lines = [];
  let total = 0;
  picks.forEach((r, i) => {
    const price = computeOfferPrice(r.price, r.offer_percent);
    const qty = Math.max(1, Math.floor((budget * shares[i]) / price));
    if (total + price * qty <= budget) {
      lines.push({ ...factOf(r), qty, lineTotal: price * qty });
      total += price * qty;
    }
  });
  return {
    tool: "budget_plan",
    budget,
    guests: args.guests ? clampInt(args.guests, 1, 1000, null) : null,
    occasion: args.occasion ? String(args.occasion).slice(0, 40) : null,
    lines,
    total,
    note: "Quantities are a rough starting point; confirm portions with the team for large events."
  };
}

async function orderStatus(args = {}, ctx = {}) {
  const id = String(args.orderId || "").trim().toUpperCase();
  if (!/^KPK-[A-Z0-9]{6,}$/.test(id)) return { tool: "order_status", needsOrderId: true };
  const row = (await query("SELECT * FROM orders WHERE id = $1 LIMIT 1", [id])).rows[0];
  const denied = { tool: "order_status", found: false };
  if (!row) return denied;
  let allowed = false;
  if (ctx.userId) {
    const u = (await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [ctx.userId])).rows[0];
    if (u) {
      const up = phoneDigits(u.phone).slice(-10);
      allowed = (row.user_id && Number(row.user_id) === Number(ctx.userId)) || (up.length === 10 && up === phoneDigits(row.phone).slice(-10));
    }
  }
  if (!allowed) {
    const given = phoneDigits(args.phone).slice(-10);
    allowed = given.length === 10 && given === phoneDigits(row.phone).slice(-10);
  }
  if (!allowed) return args.phone || ctx.userId ? denied : { tool: "order_status", needsPhone: true, orderId: id };
  const o = mapOrder(row);
  // Minimal, non-identifying fields only.
  return { tool: "order_status", found: true, orderId: o.id, status: o.status, paymentStatus: row.payment_status || null,
    slot: o.slot || null, itemCount: o.items.length, total: o.total };
}

async function storeInfo() {
  const brand = mapBrand((await query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1")).rows[0]) || DEFAULT_BRAND;
  return { tool: "store_info", phone: brand.phone || "", email: brand.email || "", address: brand.address || "",
    freeDeliveryMin: Number(brand.freeDeliveryMin || 499), standardFee: STANDARD_FEE };
}

async function cartQuote(args = {}) {
  const items = Array.isArray(args.cart) ? args.cart : [];
  if (!items.length) return { tool: "cart_quote", empty: true };
  const q = await quoteCart({ items, pincode: args.pincode });
  return {
    tool: "cart_quote", ok: q.ok, lines: (q.lines || []).map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, lineTotal: l.lineTotal })),
    subtotal: q.subtotal || 0, deliveryFee: q.deliveryFee || 0, total: q.total || 0, freeDeliveryMin: q.freeDeliveryMin || null,
    amountToFreeDelivery: q.freeDeliveryMin && q.subtotal < q.freeDeliveryMin ? q.freeDeliveryMin - q.subtotal : 0,
    problems: (q.errors || []).map((e) => e.message)
  };
}

const TOOLS = {
  search_products: searchProducts,
  list_categories: listCategories,
  popular_now: popularNow,
  for_you: forYou,
  compare_products: compareProducts,
  delivery_check: deliveryCheck,
  budget_plan: budgetPlan,
  order_status: orderStatus,
  store_info: storeInfo,
  cart_quote: cartQuote
};

async function run(name, args, ctx) {
  const fn = TOOLS[name];
  if (!fn) return null;
  try { return await fn(args || {}, ctx || {}); } catch (_) { return { tool: name, error: true }; }
}

module.exports = { TOOLS, run, factOf, tokensOf };
