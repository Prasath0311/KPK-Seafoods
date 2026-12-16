const express = require("express");
const { query } = require("../config/db");
const { mapReview } = require("../models/mappers");
const {
  optionalAuth,
  requirePermission,
  resolvePortalAdminContext
} = require("../middleware/auth");
const { hasModulePermission } = require("../utils/adminPermissions");

const router = express.Router();

router.get("/", async (_req, res) => {
  try {
    const result = await query("SELECT * FROM reviews ORDER BY is_default ASC, created_at DESC, id DESC");
    res.json(result.rows.map(mapReview));
  } catch (err) {
    res.status(500).json({ error: "Failed to load reviews" });
  }
});

router.post("/", optionalAuth, async (req, res) => {
  try {
    if (req.user && (req.user.role === "admin" || req.user.role === "staff")) {
      const ctx = await resolvePortalAdminContext(req.user);
      if (!ctx || !hasModulePermission(ctx, "reviews", "create")) {
        return res.status(403).json({
          error: "Permission denied: requires 'create' access for 'reviews'"
        });
      }
    }

    const { name, quote, rating } = req.body || {};
    const cleanName = String(name || "").trim();
    const cleanQuote = String(quote || "").trim();
    if (!cleanName || !cleanQuote) {
      return res.status(400).json({ error: "Name and review quote are required" });
    }

    const created = await query(
      `INSERT INTO reviews (name, quote, rating, avatar, is_default)
       VALUES ($1,$2,$3,'',FALSE)
       RETURNING *`,
      [cleanName.slice(0, 60), cleanQuote.slice(0, 300), Math.min(5, Math.max(1, Number(rating) || 5))]
    );

    res.status(201).json(mapReview(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to submit review", details: err.message });
  }
});

router.delete("/:id", requirePermission("reviews", "delete"), async (req, res) => {
  try {
    const revId = Number(req.params.id);
    if (!Number.isFinite(revId)) return res.status(404).json({ error: "Review not found" });
    const deleted = await query("DELETE FROM reviews WHERE id = $1 RETURNING id", [revId]);
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Review not found" });
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete review" });
  }
});

module.exports = router;
