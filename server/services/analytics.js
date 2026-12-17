// Business analytics. Every number is computed from the database for an explicit date range
// (Asia/Kolkata calendar days). Each KPI carries a `basis` so the admin can tell facts from partial data:
//   actual        - counted directly from orders/messages, complete
//   tracked       - only visitors who accepted analytics / carts that were tracked, so it understates the whole site
//   historical    - an average of what already happened; not a forecast
//   needs-input   - cannot be computed until the owner provides data (e.g. marketing spend for CAC)
const { query } = require("../config/db");
const { CUSTOMER_KEY } = require("./intel");

const TZ = "Asia/Kolkata";
const MAX_DAYS = 366;
const ATTRIBUTION_DAYS = 7;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const pct = (num, den) => (den > 0 ? round1((num / den) * 100) : null);
const change = (cur, prev) => (cur === null || prev === null || prev === 0 ? null : round1(((cur - prev) / Math.abs(prev)) * 100));

class RangeError_ extends Error {}

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso, toIso) {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000) + 1;
}

const safeNumSql = (expr, fallback) => {
  const cleaned = `regexp_replace(COALESCE(${expr}, ''), '[^0-9.]', '', 'g')`;
  return `CASE WHEN ${cleaned} ~ '^([0-9]+(\\.[0-9]+)?|\\.[0-9]+)$' THEN (${cleaned})::numeric ELSE ${fallback} END`;
};

async function runLimited(tasks, limit = 2) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const idx = next++;
      results[idx] = await tasks[idx]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

async function resolveRange({ preset, from, to } = {}) {
  let today = null;
  let f, t, label;
  if (from || to) {
    if (!validDate(String(from || "")) || !validDate(String(to || ""))) throw new RangeError_("Dates must be YYYY-MM-DD");
    f = from;
    t = to;
    label = "Custom range";
  } else {
    if (preset && !["today", "7d", "30d"].includes(preset)) {
      throw new RangeError_("Unknown preset");
    }
    today = (await query(`SELECT (NOW() AT TIME ZONE '${TZ}')::date::text AS d`)).rows[0].d;
    if (preset === "today") { f = t = today; label = "Today"; }
    else if (preset === "7d") { t = today; f = addDaysIso(today, -6); label = "Last 7 days"; }
    else { t = today; f = addDaysIso(today, -29); label = "Last 30 days"; }
  }
  const days = diffDaysIso(f, t);
  if (days < 1) throw new RangeError_("'from' must not be after 'to'");
  if (days > MAX_DAYS) throw new RangeError_(`Range cannot exceed ${MAX_DAYS} days`);
  return { from: f, to: t, days, label, prevFrom: addDaysIso(f, -days), prevTo: addDaysIso(f, -1), today };
}

// Timestamp bounds for [fromDate, toDate] inclusive in IST.
const START = (p) => `(${p}::date)::timestamp AT TIME ZONE '${TZ}'`;
const END = (p) => `((${p}::date + 1)::timestamp AT TIME ZONE '${TZ}')`;

async function windowCore(from, to, prevFrom, prevTo) {
  const q = (sql, params) => query(sql, params).then((r) => r.rows);
  const [orders] = await q(
    `SELECT COUNT(*) FILTER (WHERE status <> 'Cancelled')::int AS orders,
            COALESCE(SUM(total) FILTER (WHERE status <> 'Cancelled'), 0)::bigint AS revenue,
            COALESCE(SUM(total) FILTER (WHERE status = 'Delivered'), 0)::bigint AS delivered_revenue,
            COUNT(*) FILTER (WHERE status = 'Cancelled')::int AS cancelled,
            COALESCE(SUM(total) FILTER (WHERE status = 'Cancelled'), 0)::bigint AS cancelled_value
     FROM orders o WHERE o.created_at >= ${START("$1")} AND o.created_at < ${END("$2")}`, [from, to]);

  const [cust] = await q(
    `WITH valid AS (SELECT ${CUSTOMER_KEY} AS ck, o.created_at, o.total FROM orders o WHERE o.status <> 'Cancelled'),
          firsts AS (SELECT ck, MIN(created_at) AS first_at FROM valid GROUP BY ck),
          inwin AS (SELECT ck, COUNT(*) AS n FROM valid WHERE created_at >= ${START("$1")} AND created_at < ${END("$2")} GROUP BY ck),
          prevwin AS (SELECT DISTINCT ck FROM valid WHERE created_at >= ${START("$3")} AND created_at < ${END("$4")})
     SELECT (SELECT COUNT(*) FROM inwin)::int AS customers,
            (SELECT COUNT(*) FROM inwin i JOIN firsts f USING (ck) WHERE f.first_at >= ${START("$1")})::int AS new_customers,
            (SELECT COUNT(*) FROM inwin i JOIN firsts f USING (ck) WHERE f.first_at < ${START("$1")} OR i.n >= 2)::int AS returning_customers,
            (SELECT COUNT(*) FROM prevwin)::int AS prev_customers,
            (SELECT COUNT(*) FROM prevwin p JOIN inwin i USING (ck))::int AS retained`, [from, to, prevFrom, prevTo]);

  const [clv] = await q(
    `WITH valid AS (SELECT ${CUSTOMER_KEY} AS ck, o.total FROM orders o WHERE o.status <> 'Cancelled' AND o.created_at < ${END("$1")}),
          per AS (SELECT ck, SUM(total) AS spend, COUNT(*) AS n FROM valid GROUP BY ck)
     SELECT COUNT(*)::int AS customers, COALESCE(AVG(spend), 0)::float AS avg_spend, COALESCE(AVG(n), 0)::float AS avg_orders FROM per`, [to]);

  const [spend] = await q(
    "SELECT COALESCE(SUM(amount_inr), 0)::bigint AS spend FROM marketing_spend WHERE spend_date BETWEEN $1::date AND $2::date", [from, to]);

  const [funnel] = await q(
    `SELECT COUNT(DISTINCT visitor_id)::int AS visitors,
            COUNT(DISTINCT visitor_id) FILTER (WHERE name = 'product_viewed')::int AS viewed,
            COUNT(DISTINCT visitor_id) FILTER (WHERE name = 'product_added_to_cart')::int AS carted,
            COUNT(DISTINCT visitor_id) FILTER (WHERE name = 'checkout_initiated')::int AS checkout,
            COUNT(DISTINCT visitor_id) FILTER (WHERE name = 'purchase_completed')::int AS purchasers
     FROM events WHERE visitor_id IS NOT NULL AND created_at >= ${START("$1")} AND created_at < ${END("$2")}`, [from, to]);

  const [carts] = await q(
    `SELECT COUNT(*) FILTER (WHERE status = 'abandoned')::int AS abandoned,
            COUNT(*) FILTER (WHERE status = 'recovered')::int AS recovered,
            COUNT(*) FILTER (WHERE status = 'converted')::int AS converted
     FROM cart_snapshots
     WHERE status IN ('abandoned','recovered','converted')
       AND COALESCE(abandoned_at, updated_at) >= ${START("$1")} AND COALESCE(abandoned_at, updated_at) < ${END("$2")}`, [from, to]);

  const revenue = Number(orders.revenue);
  const nOrders = orders.orders;
  const endedCarts = carts.abandoned + carts.recovered + carts.converted;
  const abandonedEver = carts.abandoned + carts.recovered;
  return {
    orders: nOrders, revenue, deliveredRevenue: Number(orders.delivered_revenue),
    cancelled: orders.cancelled, cancelledValue: Number(orders.cancelled_value),
    aov: nOrders ? round2(revenue / nOrders) : null,
    customers: cust.customers, newCustomers: cust.new_customers,
    revenuePerCustomer: cust.customers ? round2(revenue / cust.customers) : null,
    repeatRate: pct(cust.returning_customers, cust.customers), returningCustomers: cust.returning_customers,
    retentionRate: pct(cust.retained, cust.prev_customers), prevCustomers: cust.prev_customers, retained: cust.retained,
    clv: clv.customers ? round2(clv.avg_spend) : null, clvCustomers: clv.customers, avgOrdersPerCustomer: clv.customers ? round2(clv.avg_orders) : null,
    spend: Number(spend.spend),
    cac: Number(spend.spend) > 0 && cust.new_customers > 0 ? round2(Number(spend.spend) / cust.new_customers) : null,
    funnel: { visitors: funnel.visitors, viewed: funnel.viewed, carted: funnel.carted, checkout: funnel.checkout, purchasers: funnel.purchasers },
    conversionRate: pct(funnel.purchasers, funnel.visitors),
    carts: { abandoned: carts.abandoned, recovered: carts.recovered, converted: carts.converted, ended: endedCarts },
    abandonmentRate: pct(abandonedEver, endedCarts),
    recoveryRate: pct(carts.recovered, abandonedEver)
  };
}

async function series(from, to) {
  const rows = (await query(
    `SELECT d::date::text AS day,
            COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'Cancelled'), 0)::bigint AS revenue,
            COUNT(o.id) FILTER (WHERE o.status <> 'Cancelled')::int AS orders
     FROM generate_series($1::date, $2::date, '1 day') d
     LEFT JOIN orders o ON (o.created_at AT TIME ZONE '${TZ}')::date = d::date
     GROUP BY d ORDER BY d`, [from, to])).rows;
  return rows.map((r) => ({ day: r.day, revenue: Number(r.revenue), orders: r.orders }));
}

async function products(from, to) {
  const itemsLateral = `FROM orders o CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) it`;
  const qty = `GREATEST(${safeNumSql("it->>'qty'", 1)}, 1)`;
  const price = safeNumSql("it->>'price'", 0);
  const top = (await query(
    `SELECT it->>'id' AS id, (array_agg(it->>'name'))[1] AS name, SUM(${qty})::numeric AS units, SUM(${qty} * ${price})::numeric AS revenue
     ${itemsLateral}
     WHERE o.status <> 'Cancelled' AND o.created_at >= ${START("$1")} AND o.created_at < ${END("$2")}
     GROUP BY 1 ORDER BY revenue DESC, units DESC LIMIT 10`, [from, to])).rows;
  const cats = (await query(
    `SELECT COALESCE(p.category, '(removed products)') AS category, SUM(${qty})::numeric AS units, SUM(${qty} * ${price})::numeric AS revenue,
            COUNT(DISTINCT o.id)::int AS orders
     ${itemsLateral} LEFT JOIN products p ON p.id = it->>'id'
     WHERE o.status <> 'Cancelled' AND o.created_at >= ${START("$1")} AND o.created_at < ${END("$2")}
     GROUP BY 1 ORDER BY revenue DESC`, [from, to])).rows;
  return {
    topProducts: top.map((r) => ({ id: r.id, name: r.name, units: Number(r.units), revenue: Number(r.revenue) })),
    categories: cats.map((r) => ({ category: r.category, units: Number(r.units), revenue: Number(r.revenue), orders: r.orders }))
  };
}

// Clicks by a consenting visitor, matched to a later purchase by the same visitor within 7 days
// whose order contains the clicked product. Last-click attribution; counts one conversion per visitor+product.
async function attribution(from, to, { assistant }) {
  const qty = `GREATEST(${safeNumSql("it->>'qty'", 1)}, 1)`;
  const price = safeNumSql("it->>'price'", 0);
  const rows = (await query(
    `WITH clicks AS (
       SELECT DISTINCT ON (visitor_id, product_id) visitor_id, product_id, created_at, COALESCE(props->>'source', '') AS source
       FROM events
       WHERE name = 'recommendation_clicked' AND product_id IS NOT NULL AND visitor_id IS NOT NULL
         AND created_at >= ${START("$1")} AND created_at < ${END("$2")}
         AND ((COALESCE(props->>'source', '') = 'assistant') = $3)
         AND ($3 = FALSE OR props->>'action' = 'add_to_cart')
       ORDER BY visitor_id, product_id, created_at)
     SELECT c.source, (m.order_id IS NOT NULL) AS converted, COALESCE(m.line_value, 0)::numeric AS value
     FROM clicks c
     LEFT JOIN LATERAL (
       SELECT o.id AS order_id,
              (SELECT SUM(${qty} * ${price})
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) it
               WHERE it->>'id' = c.product_id) AS line_value
       FROM events e2 JOIN orders o ON o.id = e2.props->>'orderId'
       WHERE e2.visitor_id = c.visitor_id AND e2.name = 'purchase_completed'
         AND e2.created_at > c.created_at AND e2.created_at <= c.created_at + interval '${ATTRIBUTION_DAYS} days'
         AND o.status <> 'Cancelled' AND jsonb_typeof(o.items) = 'array'
         AND o.items @> jsonb_build_array(jsonb_build_object('id', c.product_id))
       ORDER BY e2.created_at LIMIT 1) m ON TRUE`, [from, to, Boolean(assistant)])).rows;
  const bySource = new Map();
  let converted = 0, value = 0;
  for (const r of rows) {
    const k = r.source || "unknown";
    const cur = bySource.get(k) || { source: k, clicks: 0, converted: 0, revenue: 0 };
    cur.clicks += 1;
    if (r.converted) { cur.converted += 1; cur.revenue += Number(r.value); converted += 1; value += Number(r.value); }
    bySource.set(k, cur);
  }
  return {
    clickers: rows.length, converted, conversionRate: pct(converted, rows.length), attributedRevenue: round2(value),
    bySource: [...bySource.values()].sort((a, b) => b.clicks - a.clicks).map((x) => ({ ...x, conversionRate: pct(x.converted, x.clicks), revenue: round2(x.revenue) }))
  };
}

async function channels(from, to) {
  const rows = (await query(
    `SELECT j.channel,
            COUNT(*)::int AS sent,
            COUNT(*) FILTER (WHERE j.delivered_at IS NOT NULL OR j.status IN ('delivered','read'))::int AS delivered,
            COUNT(*) FILTER (WHERE j.read_at IS NOT NULL OR j.status = 'read')::int AS read,
            COUNT(*) FILTER (WHERE j.clicked_at IS NOT NULL)::int AS clicked,
            COUNT(*) FILTER (WHERE j.converted_order_id IS NOT NULL)::int AS converted,
            COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'Cancelled'), 0)::bigint AS revenue
     FROM message_jobs j LEFT JOIN orders o ON o.id = j.converted_order_id
     WHERE j.purpose = 'marketing' AND j.sent_at >= ${START("$1")} AND j.sent_at < ${END("$2")} AND j.provider <> 'sandbox'
     GROUP BY j.channel`, [from, to])).rows;
  const sandbox = (await query(
    `SELECT COUNT(*)::int AS n FROM message_jobs WHERE provider = 'sandbox' AND sent_at >= ${START("$1")} AND sent_at < ${END("$2")}`, [from, to])).rows[0].n;
  const by = Object.fromEntries(rows.map((r) => [r.channel, r]));
  const shape = (ch) => {
    const r = by[ch] || { sent: 0, delivered: 0, read: 0, clicked: 0, converted: 0, revenue: 0 };
    return { channel: ch, sent: r.sent, delivered: r.delivered, read: r.read, clicked: r.clicked, converted: r.converted,
      revenue: Number(r.revenue), conversionRate: pct(r.converted, r.sent), clickRate: pct(r.clicked, r.sent) };
  };
  const ruleRows = (await query(
    `SELECT COALESCE(r.name, c.name, j.template_key) AS name, j.channel,
            COUNT(*)::int AS sent, COUNT(*) FILTER (WHERE j.clicked_at IS NOT NULL)::int AS clicked,
            COUNT(*) FILTER (WHERE j.converted_order_id IS NOT NULL)::int AS converted,
            COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'Cancelled'), 0)::bigint AS revenue
     FROM message_jobs j LEFT JOIN automation_rules r ON r.id = j.rule_id LEFT JOIN campaigns c ON c.id = j.campaign_id
     LEFT JOIN orders o ON o.id = j.converted_order_id
     WHERE j.purpose = 'marketing' AND j.sent_at >= ${START("$1")} AND j.sent_at < ${END("$2")} AND j.provider <> 'sandbox'
     GROUP BY 1, 2 ORDER BY revenue DESC, sent DESC LIMIT 10`, [from, to])).rows;
  return {
    whatsapp: shape("whatsapp"), push: shape("push"), email: shape("email"),
    topCampaigns: ruleRows.map((r) => ({ name: r.name, channel: r.channel, sent: r.sent, clicked: r.clicked, converted: r.converted,
      revenue: Number(r.revenue), conversionRate: pct(r.converted, r.sent) })),
    sandboxExcluded: sandbox
  };
}

async function assistantUsage(from, to) {
  const r = (await query(
    `SELECT COUNT(*)::int AS turns, COUNT(*) FILTER (WHERE mode = 'ai')::int AS ai_turns,
            COUNT(*) FILTER (WHERE guard_fallback)::int AS guard_fallbacks,
            COALESCE(ROUND(AVG(latency_ms))::int, NULL) AS avg_latency_ms
     FROM assistant_turns WHERE created_at >= ${START("$1")} AND created_at < ${END("$2")}`, [from, to])).rows[0];
  return { turns: r.turns, aiTurns: r.ai_turns, guardFallbacks: r.guard_fallbacks, avgLatencyMs: r.avg_latency_ms,
    guardFallbackRate: pct(r.guard_fallbacks, r.ai_turns + r.guard_fallbacks) };
}

function kpi(key, label, unit, value, prev, basis, note) {
  return { key, label, unit, value, previous: prev, changePct: unit === "percent" ? null : change(value, prev),
    changePoints: unit === "percent" && value !== null && prev !== null ? round1(value - prev) : null, basis, note };
}

async function report(rangeInput) {
  const r = await resolveRange(rangeInput);
  const [cur, prev, daily, prod, rec, ast, chan, usage] = await runLimited([
    () => windowCore(r.from, r.to, r.prevFrom, r.prevTo),
    () => windowCore(r.prevFrom, r.prevTo, addDaysIso(r.prevFrom, -r.days), addDaysIso(r.prevFrom, -1)),
    () => series(r.from, r.to),
    () => products(r.from, r.to),
    () => attribution(r.from, r.to, { assistant: false }),
    () => attribution(r.from, r.to, { assistant: true }),
    () => channels(r.from, r.to),
    () => assistantUsage(r.from, r.to)
  ], 2);
  const kpis = [
    kpi("revenue", "Total revenue", "inr", cur.revenue, prev.revenue, "actual", "Non-cancelled orders placed in the range. Not the same as money received: cash-on-delivery and unverified online payments are included."),
    kpi("orders", "Total orders", "count", cur.orders, prev.orders, "actual", "Non-cancelled orders placed in the range."),
    kpi("aov", "Average order value", "inr", cur.aov, prev.aov, "actual", "Revenue divided by orders."),
    kpi("conversion", "Conversion rate", "percent", cur.conversionRate, prev.conversionRate, "tracked",
      "Visitors who purchased divided by visitors seen, counting only visitors who accepted analytics. Understates the real visitor count."),
    kpi("abandonment", "Cart abandonment rate", "percent", cur.abandonmentRate, prev.abandonmentRate, "tracked",
      "Tracked carts that were abandoned (including later recovered) out of tracked carts that ended in the range. Only logged-in or consenting customers have tracked carts."),
    kpi("repeat", "Repeat purchase rate", "percent", cur.repeatRate, prev.repeatRate, "actual",
      "Customers who ordered in the range and had ordered before, or ordered twice or more in it, out of all customers who ordered in the range. Customers are matched by account or phone number."),
    kpi("retention", "Customer retention rate", "percent", cur.retentionRate, prev.retentionRate, "actual",
      "Customers who ordered in the previous period of the same length and ordered again in this range."),
    kpi("clv", "Customer lifetime value", "inr", cur.clv, prev.clv, "historical",
      "Average total spend per customer up to the end of the range. A historical average, not a forecast."),
    kpi("cac", "Customer acquisition cost", "inr", cur.cac, prev.cac, cur.cac === null ? "needs-input" : "actual",
      cur.cac === null ? "Needs marketing spend for this range (add it below) and at least one new customer."
        : "Marketing spend entered for the range divided by new customers. Blended across all channels."),
    kpi("rpc", "Revenue per customer", "inr", cur.revenuePerCustomer, prev.revenuePerCustomer, "actual", "Revenue divided by customers who ordered in the range."),
    kpi("customers", "Customers", "count", cur.customers, prev.customers, "actual", "Distinct customers who ordered in the range."),
    kpi("newCustomers", "New customers", "count", cur.newCustomers, null, "actual", "Customers whose first-ever order is in the range.")
  ];
  return {
    range: { from: r.from, to: r.to, days: r.days, label: r.label, previousFrom: r.prevFrom, previousTo: r.prevTo, timezone: TZ },
    generatedAt: new Date().toISOString(),
    kpis, series: daily, ...prod,
    orderBreakdown: { deliveredRevenue: cur.deliveredRevenue, cancelledOrders: cur.cancelled, cancelledValue: cur.cancelledValue },
    funnel: cur.funnel, carts: cur.carts,
    recommendations: { ...rec, basis: "tracked", windowDays: ATTRIBUTION_DAYS,
      note: `A recommendation click counts as converted when the same consenting visitor orders that product within ${ATTRIBUTION_DAYS} days. Last-click; not proof the click caused the order.` },
    assistant: { ...ast, ...usage, basis: "tracked",
      note: `An assistant-assisted purchase is an "Add" from the assistant followed by an order of that product by the same consenting visitor within ${ATTRIBUTION_DAYS} days. Chats without consent are not attributed.` },
    channels: { ...chan, basis: "actual",
      note: "Marketing messages sent through a live provider. Conversion is an order after a tracked link click within 14 days (last click). Sandbox messages are excluded." },
    spend: { total: cur.spend },
    notes: [
      "All dates use India Standard Time (Asia/Kolkata).",
      "Percent changes compare with the previous period of the same length; blank means there was nothing to compare.",
      "Figures marked 'tracked' cover only visitors who accepted analytics and are not site-wide totals."
    ]
  };
}

// ---------- marketing spend (input for CAC) ----------
const CHANNELS = ["meta_ads", "google_ads", "whatsapp", "influencer", "offline", "other"];

async function listSpend({ from, to } = {}) {
  const hasRange = from && to && validDate(from) && validDate(to);
  const r = await query(
    `SELECT id, spend_date::text AS date, channel, amount_inr, note FROM marketing_spend
     ${hasRange ? "WHERE spend_date BETWEEN $1::date AND $2::date" : ""} ORDER BY spend_date DESC, id DESC LIMIT 200`,
    hasRange ? [from, to] : []);
  return r.rows.map((x) => ({ id: x.id, date: x.date, channel: x.channel, amount: x.amount_inr, note: x.note }));
}

async function addSpend({ date, channel, amount, note }) {
  if (!validDate(String(date || ""))) throw new RangeError_("Date must be YYYY-MM-DD");
  const ch = String(channel || "").trim().toLowerCase();
  if (!CHANNELS.includes(ch)) throw new RangeError_(`Channel must be one of: ${CHANNELS.join(", ")}`);
  const amt = Number(amount);
  if (!Number.isInteger(amt) || amt < 1 || amt > 100000000) throw new RangeError_("Amount must be a whole number of rupees (1 to 100,000,000)");
  const future = (await query("SELECT ($1::date > (NOW() AT TIME ZONE 'Asia/Kolkata')::date) AS f", [date])).rows[0].f;
  if (future) throw new RangeError_("Spend date cannot be in the future");
  const r = await query("INSERT INTO marketing_spend (spend_date, channel, amount_inr, note) VALUES ($1,$2,$3,$4) RETURNING id", [date, ch, amt, String(note || "").slice(0, 200)]);
  return { id: r.rows[0].id };
}

async function deleteSpend(id) {
  const r = await query("DELETE FROM marketing_spend WHERE id = $1 RETURNING id", [Number(id) || 0]);
  return r.rowCount > 0;
}

module.exports = { report, resolveRange, listSpend, addSpend, deleteSpend, RangeError: RangeError_, CHANNELS, MAX_DAYS };
