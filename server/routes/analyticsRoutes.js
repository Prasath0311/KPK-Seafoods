const express = require("express");
const { requirePermission } = require("../middleware/auth");
const analytics = require("../services/analytics");

const router = express.Router();
const read = requirePermission("dashboard", "read");
const edit = requirePermission("settings", "edit");

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof analytics.RangeError) return res.status(400).json({ error: err.message });
    console.error("[analytics]", err.code || "", err.message);
    if (err && (err.code === "XX000" || /max clients reached|timeout expired/i.test(err.message || ""))) {
      return res.status(503).json({ error: "Database connection busy. Please click Refresh in a moment." });
    }
    res.status(500).json({ error: "Failed to load analytics" });
  }
};

router.get("/", read, wrap(async (req, res) => {
  res.json(await analytics.report({ preset: req.query.preset, from: req.query.from, to: req.query.to }));
}));

router.get("/spend", read, wrap(async (req, res) => {
  res.json({ channels: analytics.CHANNELS, entries: await analytics.listSpend({ from: req.query.from, to: req.query.to }) });
}));
router.post("/spend", edit, wrap(async (req, res) => res.status(201).json(await analytics.addSpend(req.body || {}))));
router.delete("/spend/:id", edit, wrap(async (req, res) => {
  if (!(await analytics.deleteSpend(req.params.id))) return res.status(404).json({ error: "Entry not found" });
  res.json({ ok: true });
}));

module.exports = router;
