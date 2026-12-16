const express = require("express");
const { query } = require("../config/db");
const { mapInquiry } = require("../models/mappers");
const { requirePermission, requireAnyPermission } = require("../middleware/auth");

const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const { name, phone, topic, message } = req.body || {};
    if (!name || !phone || !message) {
      return res.status(400).json({ error: "Name, phone, and message are required" });
    }
    const created = await query(
      `INSERT INTO inquiries (name, phone, topic, message) VALUES ($1,$2,$3,$4) RETURNING *`,
      [String(name).trim(), String(phone).trim(), topic || "Home Delivery Order", String(message).trim()]
    );
    res.status(201).json(mapInquiry(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to submit inquiry" });
  }
});

router.get("/", requireAnyPermission([["inquiries", "read"], ["dashboard", "read"]]), async (_req, res) => {
  try {
    const result = await query("SELECT * FROM inquiries ORDER BY created_at DESC");
    res.json(result.rows.map(mapInquiry));
  } catch (err) {
    res.status(500).json({ error: "Failed to load inquiries" });
  }
});

router.delete("/:id", requirePermission("inquiries", "delete"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: "Inquiry not found" });
    const deleted = await query("DELETE FROM inquiries WHERE id = $1 RETURNING id", [id]);
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Inquiry not found" });
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete inquiry" });
  }
});

module.exports = router;
