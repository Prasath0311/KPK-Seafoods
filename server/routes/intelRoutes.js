const express = require("express");
const { rateLimit } = require("express-rate-limit");
const intel = require("../services/intel");
const { optionalAuth, requireCustomer, requirePermission } = require("../middleware/auth");

const limitsOff = () => process.env.DISABLE_RATE_LIMITS === "true" && process.env.NODE_ENV !== "production";
const mk = (limit, windowMs = 60 * 1000) =>
  rateLimit({ skip: limitsOff, windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests" } });
const trackLimiter = mk(90);
const readLimiter = mk(120);

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (err) {
    if (err && err.status) return res.status(err.status).json({ error: err.message });
    console.error("[intel]", err);
    res.status(500).json({ error: "Request failed" });
  }
};
const uid = (req) => (req.user && req.user.role === "customer" && Number.isInteger(Number(req.user.sub)) ? Number(req.user.sub) : null);

// ---------- public / customer ----------
const pub = express.Router();

pub.post("/consent", trackLimiter, optionalAuth, wrap(async (req, res) => {
  const { visitorId, analytics, marketing } = req.body || {};
  res.json(await intel.setConsent({ visitorId, analytics: analytics === true, marketing: marketing === true, userId: uid(req) }));
}));

pub.post("/events", trackLimiter, optionalAuth, wrap(async (req, res) => {
  const { visitorId, events } = req.body || {};
  if (!intel.validVisitor(visitorId)) return res.status(400).json({ error: "Invalid visitor id" });
  res.json(await intel.recordEvents({ visitorId, userId: uid(req), events }));
}));

pub.post("/cart/sync", trackLimiter, optionalAuth, wrap(async (req, res) => {
  const { visitorId, items } = req.body || {};
  res.json(await intel.syncCart({ visitorId, userId: uid(req), items }));
}));

pub.get("/cart/recover/:token", readLimiter, wrap(async (req, res) => {
  const result = await intel.recoverCart(req.params.token);
  if (!result) return res.status(404).json({ error: "This cart link is invalid or has expired" });
  res.json(result);
}));

pub.get("/recommendations", readLimiter, optionalAuth, wrap(async (req, res) => {
  const type = String(req.query.type || "popular");
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 6, 1), 12);
  const productId = String(req.query.productId || "").slice(0, 80);
  const visitorId = String(req.query.visitorId || "");
  const exclude = String(req.query.exclude || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);
  let items;
  switch (type) {
    case "popular": items = await intel.popular(limit, exclude); break;
    case "related": items = productId ? await intel.related(productId, limit) : []; break;
    case "together": items = productId ? await intel.boughtTogether(productId, limit) : []; break;
    case "recent": items = await intel.recentlyViewed(String(req.query.ids || "").split(","), limit); break;
    case "personal": items = await intel.personalized({ userId: uid(req), visitorId, limit, excludeIds: exclude }); break;
    default: return res.status(400).json({ error: "Unknown recommendation type" });
  }
  res.json({ type, items });
}));

pub.get("/my/reorder", requireCustomer, wrap(async (req, res) => {
  const userId = Number(req.user.sub);
  const [orders, due] = await Promise.all([
    intel.lastOrderReorder(userId),
    intel.reorderSignals({ userId, dueOnly: false, limit: 20 })
  ]);
  res.json({ orders, suggestions: due.filter((d) => d.state !== "lapsed") });
}));

// ---------- admin ----------
const admin = express.Router();
const readCustomers = requirePermission("customers", "read");
const editSettings = requirePermission("settings", "edit");

admin.get("/overview", readCustomers, wrap(async (req, res) => res.json(await intel.overview(req.query.days))));
admin.get("/segments", readCustomers, wrap(async (_req, res) => res.json(await intel.segmentCounts())));
admin.get("/segments/:key", readCustomers, wrap(async (req, res) => {
  const rows = await intel.segmentMembers(req.params.key, { category: req.query.category, limit: req.query.limit });
  if (!rows) return res.status(404).json({ error: "Unknown segment" });
  res.json({ members: rows });
}));
admin.get("/carts", readCustomers, wrap(async (req, res) => {
  const base = String(process.env.PUBLIC_URL || "").replace(/\/+$/, "") || `${req.protocol}://${req.get("host")}`;
  const rows = await intel.listCarts({ status: req.query.status, limit: req.query.limit });
  res.json({
    carts: rows.map(({ recovery_token, ...c }) => ({
      ...c, recoveryLink: recovery_token && c.status === "abandoned" ? `${base}/recover?t=${recovery_token}` : null
    }))
  });
}));
admin.get("/reorder-due", readCustomers, wrap(async (req, res) => {
  res.json({ due: await intel.reorderSignals({ limit: Number(req.query.limit) || 100 }) });
}));
admin.get("/settings", readCustomers, wrap(async (_req, res) => res.json({ settings: await intel.getSettings(), defaults: intel.DEFAULT_SETTINGS })));
admin.put("/settings", editSettings, wrap(async (req, res) => res.json({ settings: await intel.saveSettings(req.body || {}) })));
admin.post("/jobs/run", editSettings, wrap(async (_req, res) => res.json(await require("../services/jobs").runMaintenance())));

// External scheduler hook (e.g. Vercel Cron / host cron). Requires CRON_SECRET; disabled when unset.
pub.post("/jobs/sweep", wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const given = String(req.headers["x-cron-secret"] || "");
  if (!secret || secret.length < 16 || given.length !== secret.length ||
      !require("crypto").timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  res.json(await require("../services/jobs").runMaintenance());
}));

module.exports = { publicRouter: pub, adminRouter: admin };
