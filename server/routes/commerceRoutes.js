const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../config/db");
const { optionalAuth, requirePermission } = require("../middleware/auth");
const { quoteCart } = require("../services/pricing");

const router = express.Router();
const quoteLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

// Authoritative cart pricing + availability + delivery check. The UI must display these numbers.
router.post("/cart/quote", quoteLimiter, optionalAuth, async (req, res) => {
  try {
    const { items, pincode, promoCode } = req.body || {};
    const userId =
      req.user && req.user.role === "customer" && Number.isFinite(Number(req.user.sub))
        ? Number(req.user.sub)
        : null;
    const userEmail = req.user && req.user.email ? String(req.user.email).toLowerCase() : "";
    const q = await quoteCart({ items, pincode, promoCode, userId, userEmail });
    res.json(q);
  } catch (err) {
    console.error("[quote] failed", err);
    res.status(500).json({ error: "Could not price your cart" });
  }
});

router.get("/delivery/check", quoteLimiter, async (req, res) => {
  try {
    const pin = String(req.query.pincode || "").trim();
    if (!/^\d{6}$/.test(pin)) return res.status(400).json({ error: "Enter a valid 6-digit pincode" });
    const cfg = await query("SELECT COUNT(*)::int AS n FROM delivery_areas WHERE active");
    if (!cfg.rows[0].n) return res.json({ pincode: pin, deliverable: true, restricted: false });
    const a = (await query("SELECT * FROM delivery_areas WHERE pincode = $1 AND active", [pin])).rows[0];
    res.json({
      pincode: pin,
      restricted: true,
      deliverable: Boolean(a),
      areaName: a ? a.area_name : "",
      city: a ? a.city : "",
      minOrder: a ? a.min_order : null
    });
  } catch (_) {
    res.status(500).json({ error: "Could not check delivery" });
  }
});

const mapArea = (r) => ({
  pincode: r.pincode, areaName: r.area_name, city: r.city,
  deliveryFee: r.delivery_fee, minOrder: r.min_order, active: r.active
});

router.get("/delivery/areas", requirePermission("settings", "read"), async (_req, res) => {
  const r = await query("SELECT * FROM delivery_areas ORDER BY pincode");
  res.json(r.rows.map(mapArea));
});

router.put("/delivery/areas/:pincode", requirePermission("settings", "edit"), async (req, res) => {
  try {
    const pincode = String(req.params.pincode);
    if (!/^\d{6}$/.test(pincode)) return res.status(400).json({ error: "Pincode must be 6 digits" });
    const b = req.body || {};
    const intOrNull = (v) => (v === "" || v === null || v === undefined ? null : Math.max(0, Math.floor(Number(v))));
    const fee = intOrNull(b.deliveryFee);
    const min = intOrNull(b.minOrder);
    if ((fee !== null && !Number.isFinite(fee)) || (min !== null && !Number.isFinite(min))) {
      return res.status(400).json({ error: "Fee and minimum order must be numbers" });
    }
    const r = await query(
      `INSERT INTO delivery_areas (pincode, area_name, city, delivery_fee, min_order, active)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (pincode) DO UPDATE SET area_name = EXCLUDED.area_name, city = EXCLUDED.city,
         delivery_fee = EXCLUDED.delivery_fee, min_order = EXCLUDED.min_order, active = EXCLUDED.active
       RETURNING *`,
      [pincode, String(b.areaName || "").slice(0, 80), String(b.city || "").slice(0, 60), fee, min, b.active !== false]
    );
    res.json(mapArea(r.rows[0]));
  } catch (_) {
    res.status(500).json({ error: "Failed to save delivery area" });
  }
});

router.delete("/delivery/areas/:pincode", requirePermission("settings", "delete"), async (req, res) => {
  const r = await query("DELETE FROM delivery_areas WHERE pincode = $1 RETURNING pincode", [req.params.pincode]);
  if (!r.rows.length) return res.status(404).json({ error: "Area not found" });
  res.json({ ok: true });
});

module.exports = router;
