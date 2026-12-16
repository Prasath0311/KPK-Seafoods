const express = require("express");
const { query } = require("../config/db");
const { mapBlogPost } = require("../models/mappers");
const { requirePermission } = require("../middleware/auth");

const router = express.Router();

router.get("/", async (_req, res) => {
  try {
    const result = await query("SELECT * FROM blog_posts ORDER BY sort_order ASC, created_at DESC");
    res.json(result.rows.map(mapBlogPost));
  } catch (err) {
    res.status(500).json({ error: "Failed to load blog posts" });
  }
});

router.post("/", requirePermission("blog", "create"), async (req, res) => {
  try {
    const { title, category, body, image } = req.body || {};
    if (!title || !body) {
      return res.status(400).json({ error: "Title and body are required" });
    }
    const cleanBody = String(body).trim();
    const id = `post-${Date.now()}`;
    const dateStr = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric"
    });
    const excerpt = cleanBody.slice(0, 110) + (cleanBody.length > 110 ? "..." : "");

    const created = await query(
      `INSERT INTO blog_posts (id, category, date, read_time, title, excerpt, image, body, sort_order)
       VALUES ($1,$2,$3,'3 min read',$4,$5,$6,$7,-1)
       RETURNING *`,
      [id, category || "Recipes", dateStr, String(title).trim(), excerpt, image || "/assets/images/hero-platter.webp", cleanBody]
    );

    res.status(201).json(mapBlogPost(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to publish blog article", details: err.message });
  }
});

router.delete("/:id", requirePermission("blog", "delete"), async (req, res) => {
  try {
    const deleted = await query("DELETE FROM blog_posts WHERE id = $1 RETURNING id", [req.params.id]);
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Blog post not found" });
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete blog post" });
  }
});

module.exports = router;
