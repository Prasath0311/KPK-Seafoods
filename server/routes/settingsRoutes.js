const express = require("express");
const { query } = require("../config/db");
const { mapBrand } = require("../models/mappers");
const { requirePermission, requireAnyPermission } = require("../middleware/auth");
const { resetStorefrontToDefaults } = require("../seed/seedRunner");
const { DEFAULT_BRAND } = require("../seed/defaultData");

const router = express.Router();

router.get("/", async (_req, res) => {
  try {
    const result = await query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1");
    res.json(mapBrand(result.rows[0]) || DEFAULT_BRAND);
  } catch (err) {
    res.status(500).json({ error: "Failed to load settings" });
  }
});

router.put("/", requireAnyPermission([["settings", "edit"], ["ticker", "edit"]]), async (req, res) => {
  try {
    const { brand, tickerSlides } = req.body || {};
    const b = brand || req.body || {};
    const freeMin = Math.max(
      99,
      Math.floor(Number(String(b.freeDeliveryMin || 499).replace(/\D+/g, "")) || 499)
    );
    const slides =
      Array.isArray(tickerSlides) && tickerSlides.length
        ? tickerSlides.map((s) => String(s).trim()).filter(Boolean)
        : ["Free Home Delivery above ₹499", "Fresh & Hygienic Seafood"];

    const existing = await query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1");
    const cur = existing.rows[0] || DEFAULT_BRAND;
    const rawWa = b.whatsappNumber !== undefined ? String(b.whatsappNumber).replace(/\D+/g, "") : "";
    const nextWhatsapp = rawWa
      ? (rawWa.length === 10 ? `91${rawWa}` : rawWa)
      : (cur.whatsapp_number || DEFAULT_BRAND.whatsappNumber);

    const updated = await query(
      `INSERT INTO brand_settings (key, name, subname, tagline, logo, phone, email, address, whatsapp_number, free_delivery_min, ticker_slides)
       VALUES ('default', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT (key) DO UPDATE SET
         name = EXCLUDED.name,
         tagline = EXCLUDED.tagline,
         phone = EXCLUDED.phone,
         email = EXCLUDED.email,
         address = EXCLUDED.address,
         whatsapp_number = EXCLUDED.whatsapp_number,
         free_delivery_min = EXCLUDED.free_delivery_min,
         ticker_slides = EXCLUDED.ticker_slides,
         updated_at = NOW()
       RETURNING *`,
      [
        b.name !== undefined && String(b.name).trim() ? String(b.name).trim() : (cur.name || DEFAULT_BRAND.name),
        cur.subname || DEFAULT_BRAND.subname,
        b.tagline !== undefined ? String(b.tagline).trim() : cur.tagline,
        cur.logo || DEFAULT_BRAND.logo,
        b.phone !== undefined ? String(b.phone).trim() : cur.phone,
        b.email !== undefined ? String(b.email).trim() : cur.email,
        b.address !== undefined ? String(b.address).trim() : cur.address,
        nextWhatsapp,
        freeMin,
        JSON.stringify(slides)
      ]
    );

    res.json(mapBrand(updated.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to update settings", details: err.message });
  }
});

router.post("/reset", requirePermission("settings", "delete"), async (_req, res) => {
  try {
    await resetStorefrontToDefaults();
    res.json({ ok: true, message: "Storefront restored to clean demo defaults!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to reset storefront", details: err.message });
  }
});

module.exports = router;
