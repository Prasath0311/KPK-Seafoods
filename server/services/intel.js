// Customer intelligence: consent-aware events, cart snapshots/abandonment, segments,
// recommendations and repeat-purchase analysis. All numbers come from the database;
// nothing here predicts beyond what the data supports (each result carries its `basis`).
const { query } = require("../config/db");
const { mapProduct } = require("../models/mappers");
const { attachAiFlags } = require("../models/aiFlags");

const VISITOR_RE = /^[A-Za-z0-9_-]{16,64}$/;
const EVENT_NAMES = new Set([
  "homepage_viewed", "product_viewed", "product_search", "product_added_to_cart",
  "product_removed_from_cart", "checkout_initiated", "purchase_completed", "product_purchased",
  "repeat_purchase", "recommendation_clicked", "notification_clicked"
]);
const DEFAULT_SETTINGS = {
  abandon_after_minutes: 60,     // cart idle this long => abandoned
  recovery_expiry_days: 7,       // recovery link validity
  inactive_days: 60,             // no order for this long => inactive customer
  high_value_percentile: 10,     // top N% of customers by spend (relative, not a fixed rupee value)
  event_retention_days: 365
};
const SETTING_LIMITS = {
  abandon_after_minutes: [5, 10080], recovery_expiry_days: [1, 60], inactive_days: [7, 730],
  high_value_percentile: [1, 50], event_retention_days: [30, 1095]
};

// customer identity: account id when known, else phone digits (guest checkout)
const CUSTOMER_KEY = "COALESCE('u' || o.user_id::text, 'p' || right(regexp_replace(o.phone, '\\D', '', 'g'), 10))";
const QTY = "GREATEST(COALESCE(NULLIF(regexp_replace(it->>'qty', '[^0-9.]', '', 'g'), '')::numeric, 1), 1)";
const AVAILABLE = "p.status = 'active' AND (p.stock_qty IS NULL OR p.stock_qty > 0)";

const validVisitor = (v) => typeof v === "string" && VISITOR_RE.test(v);

async function getSettings(exec = query) {
  const r = await exec("SELECT key, value FROM intel_settings");
  const out = { ...DEFAULT_SETTINGS };
  for (const row of r.rows) if (row.key in DEFAULT_SETTINGS && Number.isFinite(Number(row.value))) out[row.key] = Number(row.value);
  return out;
}

async function saveSettings(input) {
  const clean = {};
  for (const [k, [lo, hi]] of Object.entries(SETTING_LIMITS)) {
    if (input && input[k] === undefined) continue;
    const n = Math.floor(Number(input[k]));
    if (!Number.isFinite(n) || n < lo || n > hi) throw Object.assign(new Error(`${k} must be between ${lo} and ${hi}`), { status: 400 });
    clean[k] = n;
  }
  for (const [k, v] of Object.entries(clean)) {
    await query(
      `INSERT INTO intel_settings (key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`, [k, JSON.stringify(v)]);
  }
  return getSettings();
}

// ---------- consent ----------
async function setConsent({ visitorId, analytics, marketing, userId }) {
  if (!validVisitor(visitorId)) throw Object.assign(new Error("Invalid visitor id"), { status: 400 });
  const a = analytics === true, m = marketing === true && a;
  await query(
    `INSERT INTO visitors (visitor_id, user_id, consent_analytics, consent_marketing, consent_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (visitor_id) DO UPDATE SET
       consent_analytics = EXCLUDED.consent_analytics, consent_marketing = EXCLUDED.consent_marketing,
       consent_at = NOW(), last_seen = NOW(), user_id = COALESCE(EXCLUDED.user_id, visitors.user_id)`,
    [visitorId, userId || null, a, m]);
  if (!a) await eraseVisitorData(visitorId);   // withdrawal removes behavioural data
  return { analytics: a, marketing: m };
}

async function eraseVisitorData(visitorId) {
  await query("DELETE FROM events WHERE visitor_id = $1", [visitorId]);
  // keep carts that belong to a logged-in account; drop anonymous ones
  await query("DELETE FROM cart_snapshots WHERE visitor_id = $1 AND user_id IS NULL", [visitorId]);
}

async function visitorConsent(visitorId) {
  if (!validVisitor(visitorId)) return null;
  const r = await query("SELECT consent_analytics, consent_marketing, user_id FROM visitors WHERE visitor_id = $1", [visitorId]);
  return r.rows[0] || null;
}

// ---------- events ----------
async function recordEvents({ visitorId, userId, events }) {
  const consent = await visitorConsent(visitorId);
  if (!consent || !consent.consent_analytics) return { recorded: 0, reason: "no-consent" };
  const rows = [];
  for (const e of (Array.isArray(events) ? events : []).slice(0, 20)) {
    if (!e || !EVENT_NAMES.has(e.name)) continue;
    const props = e.props && typeof e.props === "object" && !Array.isArray(e.props) ? e.props : {};
    const json = JSON.stringify(props);
    rows.push([visitorId, userId || consent.user_id || null, e.name,
      e.productId ? String(e.productId).slice(0, 80) : null,
      e.category ? String(e.category).slice(0, 80) : null,
      json.length > 1000 ? "{}" : json]);
  }
  for (const r of rows) {
    await query("INSERT INTO events (visitor_id, user_id, name, product_id, category, props) VALUES ($1,$2,$3,$4,$5,$6::jsonb)", r);
  }
  await query("UPDATE visitors SET last_seen = NOW(), user_id = COALESCE($2, user_id) WHERE visitor_id = $1", [visitorId, userId || null]);
  return { recorded: rows.length };
}

// ---------- carts ----------
async function syncCart({ visitorId, userId, items }) {
  const consent = await visitorConsent(visitorId);
  const allowed = Boolean(userId) || (consent && consent.consent_analytics);
  if (!allowed) return { stored: false, reason: "no-consent" };
  const wanted = new Map();
  for (const it of (Array.isArray(items) ? items : []).slice(0, 30)) {
    const id = it && String(it.id || "").slice(0, 80);
    const qty = Math.floor(Number(it && it.qty));
    if (!id || !Number.isFinite(qty) || qty < 1 || qty > 50) continue;
    wanted.set(id, { id, qty: Math.min((wanted.get(id)?.qty || 0) + qty, 50), cut: it.cut ? String(it.cut).slice(0, 60) : undefined });
  }
  const ids = [...wanted.keys()];
  const where = userId ? "user_id = $1" : "visitor_id = $1 AND user_id IS NULL";
  const key = userId || visitorId;
  const live = "status IN ('active','abandoned')";
  if (!ids.length) {
    await query(`DELETE FROM cart_snapshots WHERE ${where} AND ${live}`, [key]);
    return { stored: true, items: 0 };
  }
  const pr = await query("SELECT id, price FROM products WHERE id = ANY($1::text[])", [ids]);
  const price = new Map(pr.rows.map((p) => [p.id, Number(p.price)]));
  const lines = ids.filter((id) => price.has(id)).map((id) => wanted.get(id));
  const total = lines.reduce((s, l) => s + price.get(l.id) * l.qty, 0);
  if (!lines.length) return { stored: false, reason: "unknown-products" };
  const upd = await query(
    `UPDATE cart_snapshots SET items = $2::jsonb, total = $3, status = 'active', updated_at = NOW(),
       visitor_id = COALESCE($4, visitor_id)
     WHERE id = (SELECT id FROM cart_snapshots WHERE ${where} AND ${live} ORDER BY updated_at DESC LIMIT 1)
     RETURNING id`, [key, JSON.stringify(lines), total, validVisitor(visitorId) ? visitorId : null]);
  if (!upd.rowCount) {
    await query("INSERT INTO cart_snapshots (visitor_id, user_id, items, total) VALUES ($1,$2,$3::jsonb,$4)",
      [validVisitor(visitorId) ? visitorId : null, userId || null, JSON.stringify(lines), total]);
  }
  return { stored: true, items: lines.length, total };
}

// Mark idle carts abandoned and issue a recovery token. Idempotent; safe to run often.
async function sweep() {
  const s = await getSettings();
  const ab = await query(
    `UPDATE cart_snapshots SET status = 'abandoned', abandoned_at = NOW(),
       recovery_token = COALESCE(recovery_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
       recovery_expires_at = NOW() + ($2 || ' days')::interval
     WHERE status = 'active' AND jsonb_array_length(items) > 0
       AND updated_at < NOW() - ($1 || ' minutes')::interval
     RETURNING id`, [String(s.abandon_after_minutes), String(s.recovery_expiry_days)]);
  const abandonedIds = ab.rows.map((r) => r.id);
  const purged = await query("DELETE FROM events WHERE created_at < NOW() - ($1 || ' days')::interval", [String(s.event_retention_days)]);
  return { abandoned: ab.rowCount, abandonedIds, eventsPurged: purged.rowCount };
}

async function recoverCart(token) {
  if (typeof token !== "string" || token.length < 16 || token.length > 80) return null;
  const r = await query(
    `SELECT * FROM cart_snapshots WHERE recovery_token = $1 AND status IN ('abandoned','recovered')
       AND recovery_expires_at > NOW()`, [token]);
  const cart = r.rows[0];
  if (!cart) return null;
  await query("UPDATE cart_snapshots SET recovery_clicked_at = COALESCE(recovery_clicked_at, NOW()) WHERE id = $1", [cart.id]);
  const saved = Array.isArray(cart.items) ? cart.items : [];
  const pr = await query(`SELECT p.id, p.name, p.price, p.stock_qty, p.status FROM products p WHERE p.id = ANY($1::text[])`, [saved.map((i) => i.id)]);
  const byId = new Map(pr.rows.map((p) => [p.id, p]));
  const items = [], dropped = [];
  for (const it of saved) {
    const p = byId.get(it.id);
    if (!p || p.status !== "active" || (p.stock_qty !== null && p.stock_qty <= 0)) { dropped.push({ id: it.id, name: p ? p.name : it.id }); continue; }
    const qty = p.stock_qty !== null ? Math.min(it.qty, p.stock_qty) : it.qty;
    items.push({ id: it.id, qty, cut: it.cut, name: p.name, price: Number(p.price), reduced: qty < it.qty });
  }
  return { items, dropped };
}

// Called after an order commits. Converts live carts; counts a recovery when the link was used.
async function onOrderPlaced({ order, visitorId, userId }) {
  const where = [], params = [];
  if (userId) { params.push(userId); where.push(`user_id = $${params.length}`); }
  if (validVisitor(visitorId)) { params.push(visitorId); where.push(`visitor_id = $${params.length}`); }
  if (where.length) {
    params.push(order.id);
    await query(
      `UPDATE cart_snapshots SET
         status = CASE WHEN recovery_clicked_at IS NOT NULL AND status IN ('abandoned','recovered') THEN 'recovered' ELSE 'converted' END,
         recovered_order_id = $${params.length}, updated_at = NOW()
       WHERE (${where.join(" OR ")}) AND status IN ('active','abandoned','recovered')`, params);
  }
  const consent = validVisitor(visitorId) ? await visitorConsent(visitorId) : null;
  if (consent && consent.consent_analytics) {
    const prior = userId ? (await query("SELECT COUNT(*)::int n FROM orders WHERE user_id = $1 AND id <> $2 AND status <> 'Cancelled'", [userId, order.id])).rows[0].n : 0;
    const evs = [{ name: "purchase_completed", props: { orderId: order.id, total: order.total } }];
    if (prior > 0) evs.push({ name: "repeat_purchase", props: { orderId: order.id } });
    for (const it of Array.isArray(order.items) ? order.items : []) evs.push({ name: "product_purchased", productId: it.id, props: { qty: it.qty } });
    await recordEvents({ visitorId, userId, events: evs.slice(0, 20) });
  }
}

// ---------- segments ----------
const CUSTOMERS_CTE = `
  cust AS (
    SELECT ${CUSTOMER_KEY} AS ckey,
           (array_agg(o.customer ORDER BY o.created_at DESC))[1] AS name,
           (array_agg(o.phone ORDER BY o.created_at DESC))[1] AS phone,
           MAX(o.user_id) AS user_id,
           COUNT(*)::int AS orders, COALESCE(SUM(o.total),0)::int AS spend,
           MAX(o.created_at) AS last_order, MIN(o.created_at) AS first_order
    FROM orders o WHERE o.status <> 'Cancelled' GROUP BY 1
  )`;

const SEGMENTS = [
  { key: "new_visitors", label: "New visitors", note: "Only visitors who accepted analytics are counted; no account, no purchase." },
  { key: "registered", label: "Registered customers", note: "Customer accounts." },
  { key: "first_time_buyers", label: "First-time buyers", note: "Exactly one non-cancelled order." },
  { key: "repeat_customers", label: "Repeat customers", note: "Two or more non-cancelled orders." },
  { key: "high_value", label: "High-value customers", note: "Top share of customers by lifetime spend (percentile in settings)." },
  { key: "inactive", label: "Inactive customers", note: "Has ordered, but not within the inactive-days setting." },
  { key: "abandoned_cart", label: "Abandoned cart customers", note: "Has a cart marked abandoned and not yet converted." }
];

function segmentSql(key, s, category) {
  switch (key) {
    case "new_visitors":
      return { sql: `SELECT v.visitor_id AS ckey, NULL::text AS name, NULL::text AS phone, NULL::int AS user_id, 0 AS orders, 0 AS spend, NULL::timestamptz AS last_order
        FROM visitors v WHERE v.user_id IS NULL AND v.consent_analytics
          AND NOT EXISTS (SELECT 1 FROM events e WHERE e.visitor_id = v.visitor_id AND e.name = 'purchase_completed')`, params: [] };
    case "registered":
      return { sql: `SELECT 'u' || u.id AS ckey, u.name, u.phone, u.id AS user_id, COALESCE(c.orders,0) AS orders, COALESCE(c.spend,0) AS spend, c.last_order
        FROM users u LEFT JOIN cust c ON c.ckey = 'u' || u.id WHERE u.role = 'customer'`, params: [] };
    case "first_time_buyers": return { sql: "SELECT * FROM cust WHERE orders = 1", params: [] };
    case "repeat_customers": return { sql: "SELECT * FROM cust WHERE orders >= 2", params: [] };
    case "high_value":
      return { sql: `SELECT * FROM cust WHERE spend >= (SELECT percentile_cont(1 - $1::numeric / 100) WITHIN GROUP (ORDER BY spend) FROM cust) AND (SELECT COUNT(*) FROM cust) >= 10`,
        params: [s.high_value_percentile] };
    case "inactive": return { sql: "SELECT * FROM cust WHERE last_order < NOW() - ($1 || ' days')::interval", params: [String(s.inactive_days)] };
    case "abandoned_cart":
      return { sql: `SELECT COALESCE('u' || cs.user_id::text, cs.visitor_id) AS ckey, u.name, u.phone, cs.user_id, 0 AS orders, 0 AS spend, NULL::timestamptz AS last_order
        FROM cart_snapshots cs LEFT JOIN users u ON u.id = cs.user_id WHERE cs.status = 'abandoned'`, params: [] };
    case "category":
      return { sql: `SELECT c.* FROM cust c WHERE c.ckey IN (
          SELECT ${CUSTOMER_KEY} FROM orders o, jsonb_array_elements(o.items) it
          JOIN products p ON p.id = it->>'id' WHERE o.status <> 'Cancelled' AND p.category = $1)`, params: [category] };
    default: return null;
  }
}

async function segmentCounts() {
  const s = await getSettings();
  const out = [];
  for (const seg of SEGMENTS) {
    const q = segmentSql(seg.key, s);
    const r = await query(`WITH ${CUSTOMERS_CTE} SELECT COUNT(*)::int n FROM (${q.sql}) x`, q.params);
    out.push({ ...seg, count: r.rows[0].n });
  }
  const cats = await query("SELECT id, name FROM categories ORDER BY sort_order");
  const catSegs = [];
  for (const c of cats.rows) {
    const q = segmentSql("category", s, c.id);
    const r = await query(`WITH ${CUSTOMERS_CTE} SELECT COUNT(*)::int n FROM (${q.sql}) x`, q.params);
    catSegs.push({ key: "category", category: c.id, label: `Bought ${c.name}`, count: r.rows[0].n, note: "Customers with at least one non-cancelled order containing this category." });
  }
  return { settings: s, segments: out, categorySegments: catSegs };
}

async function segmentMembers(key, { category, limit = 100, max = 500 } = {}) {
  const s = await getSettings();
  const q = segmentSql(key, s, category);
  if (!q) return null;
  const lim = Math.min(Math.max(Math.floor(Number(limit)) || 100, 1), max);
  const r = await query(`WITH ${CUSTOMERS_CTE} SELECT * FROM (${q.sql}) x ORDER BY last_order DESC NULLS LAST LIMIT ${lim}`, q.params);
  return r.rows;
}

// ---------- recommendations ----------
async function loadProducts(ids) {
  if (!ids.length) return [];
  const r = await query(`SELECT p.* FROM products p WHERE p.id = ANY($1::text[]) AND ${AVAILABLE}`, [ids]);
  const byId = new Map(r.rows.map((p) => [p.id, mapProduct(p)]));
  const list = ids.map((id) => byId.get(id)).filter(Boolean);
  await attachAiFlags(list);
  return list;
}
const pack = (products, basis, reasons = {}) => products.map((p) => ({ product: p, basis, reason: reasons[p.id] || null }));

async function popular(limit, excludeIds = []) {
  const r = await query(
    `SELECT it->>'id' AS pid, SUM(${QTY}) AS units
     FROM orders o, jsonb_array_elements(o.items) it JOIN products p ON p.id = it->>'id'
     WHERE o.status <> 'Cancelled' AND ${AVAILABLE} AND NOT (it->>'id' = ANY($2::text[]))
       AND o.created_at > NOW() - INTERVAL '90 days'
     GROUP BY 1 ORDER BY units DESC LIMIT $1`, [limit, excludeIds]);
  let list = await loadProducts(r.rows.map((x) => x.pid));
  let basis = "orders-90d";
  if (list.length < limit) { // fill with owner-curated best sellers, then catalogue order
    const have = new Set([...list.map((p) => p.id), ...excludeIds]);
    const f = await query(`SELECT p.id FROM products p WHERE ${AVAILABLE} AND NOT (p.id = ANY($1::text[])) ORDER BY p.most_sold DESC, p.sort_order ASC LIMIT $2`, [[...have], limit - list.length]);
    const extra = await loadProducts(f.rows.map((x) => x.id));
    if (!list.length) basis = "curated";
    list = [...list, ...extra];
  }
  return pack(list, basis);
}

async function related(productId, limit) {
  const base = await query("SELECT id, category FROM products WHERE id = $1", [productId]);
  if (!base.rowCount) return [];
  const r = await query(`SELECT p.id FROM products p WHERE ${AVAILABLE} AND p.id <> $1 AND p.category = $2 ORDER BY p.most_sold DESC, p.sort_order ASC LIMIT $3`, [productId, base.rows[0].category, limit]);
  return pack(await loadProducts(r.rows.map((x) => x.id)), "same-category");
}

async function boughtTogether(productId, limit) {
  const r = await query(
    `SELECT b->>'id' AS pid, COUNT(DISTINCT o.id)::int AS support
     FROM orders o, jsonb_array_elements(o.items) a, jsonb_array_elements(o.items) b
     WHERE o.status <> 'Cancelled' AND a->>'id' = $1 AND b->>'id' <> $1
     GROUP BY 1 HAVING COUNT(DISTINCT o.id) >= 2 ORDER BY support DESC LIMIT $2`, [productId, limit * 2]);
  const list = await loadProducts(r.rows.map((x) => x.pid));
  const sup = new Map(r.rows.map((x) => [x.pid, x.support]));
  const out = pack(list.slice(0, limit), "co-purchase", Object.fromEntries(list.map((p) => [p.id, `Ordered together ${sup.get(p.id)} times`])));
  if (out.length < limit) {
    const have = new Set(out.map((x) => x.product.id));
    const rel = (await related(productId, limit + have.size)).filter((x) => !have.has(x.product.id));
    out.push(...rel.slice(0, limit - out.length));
  }
  return out;
}

async function recentlyViewed(ids, limit) {
  const clean = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x).slice(0, 80)))].slice(0, limit);
  return pack(await loadProducts(clean), "recently-viewed");
}

async function personalized({ userId, visitorId, limit, excludeIds = [] }) {
  const consent = validVisitor(visitorId) ? await visitorConsent(visitorId) : null;
  const useEvents = Boolean(consent && consent.consent_analytics);
  const weights = new Map(); // category -> weight
  const bought = new Map();  // product -> weight
  const names = new Map();
  if (userId) {
    const r = await query(
      `SELECT it->>'id' AS pid, p.category, p.name, SUM(${QTY} * EXP(-EXTRACT(EPOCH FROM (NOW() - o.created_at)) / 86400 / 90)) AS w
       FROM orders o, jsonb_array_elements(o.items) it JOIN products p ON p.id = it->>'id'
       WHERE o.user_id = $1 AND o.status <> 'Cancelled' GROUP BY 1, 2, 3`, [userId]);
    for (const x of r.rows) {
      weights.set(x.category, (weights.get(x.category) || 0) + Number(x.w));
      bought.set(x.pid, Number(x.w)); names.set(x.pid, x.name);
    }
  }
  if (useEvents) {
    const r = await query(
      `SELECT p.category, SUM(CASE e.name WHEN 'product_added_to_cart' THEN 2 ELSE 1 END * EXP(-EXTRACT(EPOCH FROM (NOW() - e.created_at)) / 86400 / 30)) AS w
       FROM events e JOIN products p ON p.id = e.product_id
       WHERE e.visitor_id = $1 AND e.name IN ('product_viewed','product_added_to_cart') GROUP BY 1`, [visitorId]);
    for (const x of r.rows) weights.set(x.category, (weights.get(x.category) || 0) + Number(x.w));
  }
  if (!weights.size) return popular(limit, excludeIds);
  const cats = [...weights.keys()];
  const cand = await query(`SELECT p.id, p.category, p.name FROM products p WHERE ${AVAILABLE} AND p.category = ANY($1::text[]) AND NOT (p.id = ANY($2::text[]))`, [cats, excludeIds]);
  const scored = cand.rows.map((p) => ({ ...p, score: weights.get(p.category) + (bought.get(p.id) || 0) * 2 }))
    .sort((a, b) => b.score - a.score).slice(0, limit);
  const reasons = {};
  for (const c of scored) reasons[c.id] = bought.has(c.id) ? "You ordered this before" : "Based on what you buy and browse";
  let out = pack(await loadProducts(scored.map((c) => c.id)), "history", reasons);
  if (out.length < limit) {
    const have = new Set([...out.map((x) => x.product.id), ...excludeIds]);
    const more = (await popular(limit, [...have])).slice(0, limit - out.length);
    out = [...out, ...more];
  }
  return out;
}

// ---------- repeat purchase ----------
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Per customer+product purchase cadence. Requires >=2 distinct purchase days; confidence reflects sample size.
async function reorderSignals({ userId, phone, limit = 50, dueOnly = true } = {}) {
  const filter = userId ? "AND o.user_id = $1" : phone ? "AND regexp_replace(o.phone,'\\D','','g') = $1" : "";
  const params = userId ? [userId] : phone ? [String(phone).replace(/\D+/g, "")] : [];
  const r = await query(
    `SELECT ${CUSTOMER_KEY} AS ckey, (array_agg(o.customer ORDER BY o.created_at DESC))[1] AS name,
            (array_agg(o.phone ORDER BY o.created_at DESC))[1] AS phone,
            it->>'id' AS pid, array_agg(DISTINCT o.created_at::date ORDER BY o.created_at::date) AS days,
            (array_agg(${QTY} ORDER BY o.created_at DESC))[1] AS last_qty
     FROM orders o, jsonb_array_elements(o.items) it
     WHERE o.status <> 'Cancelled' ${filter}
     GROUP BY 1, 4 HAVING COUNT(DISTINCT o.created_at::date) >= 2`, params);
  const now = Date.now();
  const out = [];
  for (const row of r.rows) {
    const days = row.days.map((d) => new Date(d).getTime());
    const gaps = days.slice(1).map((d, i) => Math.round((d - days[i]) / 86400000)).filter((g) => g > 0);
    if (!gaps.length) continue;
    const interval = Math.max(1, Math.round(median(gaps)));
    const last = days[days.length - 1];
    const dueAt = last + interval * 86400000;
    const sinceLast = Math.round((now - last) / 86400000);
    const state = now >= dueAt - 86400000 ? (now > last + interval * 3 * 86400000 ? "lapsed" : "due") : "upcoming";
    if (dueOnly && state !== "due") continue;
    out.push({ customerKey: row.ckey, name: row.name, phone: row.phone, productId: row.pid, purchases: days.length,
      typicalIntervalDays: interval, daysSinceLast: sinceLast, dueAt: new Date(dueAt).toISOString(), state,
      confidence: days.length >= 4 ? "good" : days.length === 3 ? "fair" : "low", lastQty: Number(row.last_qty) });
  }
  out.sort((a, b) => b.daysSinceLast / b.typicalIntervalDays - a.daysSinceLast / a.typicalIntervalDays);
  const top = out.slice(0, Math.min(limit, 200));
  const pr = await query("SELECT id, name, status, stock_qty FROM products WHERE id = ANY($1::text[])", [[...new Set(top.map((x) => x.productId))]]);
  const byId = new Map(pr.rows.map((p) => [p.id, p]));
  return top.filter((x) => byId.has(x.productId)).map((x) => {
    const p = byId.get(x.productId);
    return { ...x, productName: p.name, available: p.status === "active" && (p.stock_qty === null || p.stock_qty > 0) };
  });
}

async function lastOrderReorder(userId) {
  const o = await query("SELECT id, items, created_at FROM orders WHERE user_id = $1 AND status <> 'Cancelled' ORDER BY created_at DESC LIMIT 3", [userId]);
  const ids = [...new Set(o.rows.flatMap((x) => (x.items || []).map((i) => i.id)))];
  const pr = await query("SELECT id, name, price, status, stock_qty FROM products WHERE id = ANY($1::text[])", [ids]);
  const byId = new Map(pr.rows.map((p) => [p.id, p]));
  return o.rows.map((ord) => ({
    orderId: ord.id, placedAt: ord.created_at,
    items: (ord.items || []).map((i) => {
      const p = byId.get(i.id);
      const available = Boolean(p) && p.status === "active" && (p.stock_qty === null || p.stock_qty >= (Number(i.qty) || 1));
      return { id: i.id, name: p ? p.name : i.name, qty: Number(i.qty) || 1, cut: i.cut, currentPrice: p ? Number(p.price) : null, available };
    })
  }));
}

// ---------- admin overview ----------
async function overview(days) {
  const d = String(Math.min(Math.max(Math.floor(Number(days)) || 30, 1), 365));
  const [visitors, ev, carts] = await Promise.all([
    query(`SELECT COUNT(*)::int total, COUNT(*) FILTER (WHERE consent_analytics)::int analytics, COUNT(*) FILTER (WHERE consent_marketing)::int marketing FROM visitors`),
    query(`SELECT name, COUNT(*)::int n FROM events WHERE created_at > NOW() - ($1 || ' days')::interval GROUP BY name ORDER BY n DESC`, [d]),
    query(`SELECT status, COUNT(*)::int n, COALESCE(SUM(total),0)::int value FROM cart_snapshots WHERE updated_at > NOW() - ($1 || ' days')::interval OR status = 'abandoned' GROUP BY status`, [d])
  ]);
  const c = Object.fromEntries(carts.rows.map((x) => [x.status, x]));
  const abandoned = (c.abandoned?.n || 0), recovered = (c.recovered?.n || 0);
  return {
    days: Number(d), visitors: visitors.rows[0], events: ev.rows,
    carts: { active: c.active?.n || 0, abandoned, recovered, converted: c.converted?.n || 0, abandonedValue: c.abandoned?.value || 0, recoveredValue: c.recovered?.value || 0 },
    recoveryRate: abandoned + recovered ? Math.round((recovered / (abandoned + recovered)) * 1000) / 10 : null,
    notes: ["Event counts include only visitors who accepted analytics.", "Recovery rate = recovered / (abandoned + recovered), measured from recovery-link use to order."]
  };
}

async function listCarts({ status, limit = 100 }) {
  const ok = ["active", "abandoned", "recovered", "converted"];
  const params = [];
  let where = "";
  if (ok.includes(status)) { params.push(status); where = "WHERE cs.status = $1"; }
  const r = await query(
    `SELECT cs.id, cs.status, cs.items, cs.total, cs.updated_at, cs.abandoned_at, cs.recovery_token, cs.recovery_expires_at,
            cs.recovery_clicked_at, cs.recovered_order_id, u.name, u.phone, u.email, v.consent_marketing
     FROM cart_snapshots cs LEFT JOIN users u ON u.id = cs.user_id LEFT JOIN visitors v ON v.visitor_id = cs.visitor_id
     ${where} ORDER BY cs.updated_at DESC LIMIT ${Math.min(Math.max(Math.floor(Number(limit)) || 100, 1), 300)}`, params);
  return r.rows;
}

module.exports = {
  CUSTOMER_KEY, VISITOR_RE, EVENT_NAMES, DEFAULT_SETTINGS, validVisitor, getSettings, saveSettings, setConsent, visitorConsent,
  recordEvents, syncCart, sweep, recoverCart, onOrderPlaced, segmentCounts, segmentMembers,
  popular, related, boughtTogether, recentlyViewed, personalized, reorderSignals, lastOrderReorder, overview, listCarts
};
