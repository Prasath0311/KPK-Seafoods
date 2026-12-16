const express = require("express");
const { query } = require("../config/db");
const { mapCategory } = require("../models/mappers");
const { requirePermission } = require("../middleware/auth");
const { removeUploadIfUnreferenced } = require("../utils/uploadCleanup");

const router = express.Router();

router.get("/", async (_req, res) => {
  try {
    const result = await query("SELECT * FROM categories ORDER BY sort_order ASC, created_at ASC");
    res.json(result.rows.map(mapCategory));
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

router.post("/", requirePermission("categories", "create"), async (req, res) => {
  try {
    const { id, name, image, count, description } = req.body || {};
    if (!name) return res.status(400).json({ error: "Category name is required" });

    let slug =
      (id && String(id).trim()) ||
      String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") ||
      `cat-${Date.now()}`;

    const existing = await query("SELECT id FROM categories WHERE id = $1 LIMIT 1", [slug]);
    if (existing.rows.length > 0) {
      slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;
    }

    const countRes = await query("SELECT COUNT(*)::int AS cnt FROM categories");
    const sortOrder = countRes.rows[0].cnt;

    const created = await query(
      `INSERT INTO categories (id, name, image, description, count, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING *`,
      [slug, String(name).trim(), image ? String(image).trim() : "", description || "", count || "Sea Water Fish", sortOrder]
    );
    res.status(201).json(mapCategory(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to create category", details: err.message });
  }
});

router.put("/:id", requirePermission("categories", "edit"), async (req, res) => {
  try {
    const existing = await query("SELECT * FROM categories WHERE id = $1 LIMIT 1", [req.params.id]);
    if (!existing.rows[0]) return res.status(404).json({ error: "Category not found" });
    const cur = existing.rows[0];
    const { name, image, count, description } = req.body || {};

    const updated = await query(
      `UPDATE categories
       SET name = $1, image = $2, count = $3, description = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [
        name !== undefined ? String(name).trim() : cur.name,
        image !== undefined ? image : cur.image,
        count !== undefined ? count : cur.count,
        description !== undefined ? description : cur.description,
        req.params.id
      ]
    );
    res.json(mapCategory(updated.rows[0]));
    if (cur.image && cur.image !== updated.rows[0].image) {
      await removeUploadIfUnreferenced(cur.image);
    }
  } catch (err) {
    res.status(500).json({ error: "Failed to update category", details: err.message });
  }
});

router.delete("/:id", requirePermission("categories", "delete"), async (req, res) => {
  try {
    const existing = await query(
      "SELECT id, name, image FROM categories WHERE id = $1 LIMIT 1",
      [req.params.id]
    );
    const cat = existing.rows[0];
    if (!cat) return res.status(404).json({ error: "Category not found" });

    const linkedRes = await query(
      "SELECT id, name, local_name, price, unit, image FROM products WHERE category = $1 ORDER BY sort_order ASC, created_at DESC",
      [req.params.id]
    );
    if (linkedRes.rows.length > 0) {
      const linkedProducts = linkedRes.rows.map((p) => ({
        id: p.id,
        name: p.name,
        localName: p.local_name || "",
        price: Number(p.price) || 0,
        unit: p.unit || "kg",
        image: p.image || ""
      }));
      return res.status(409).json({
        error: `Cannot delete "${cat.name}" because ${linkedProducts.length} product${
          linkedProducts.length === 1 ? "" : "s"
        } ${linkedProducts.length === 1 ? "is" : "are"} linked to it. Delete or reassign those products first.`,
        code: "CATEGORY_HAS_PRODUCTS",
        categoryId: cat.id,
        categoryName: cat.name,
        linkedProducts
      });
    }

    const deleted = await query("DELETE FROM categories WHERE id = $1 RETURNING id, image", [req.params.id]);
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Category not found" });
    if (deleted.rows[0].image) {
      await removeUploadIfUnreferenced(deleted.rows[0].image);
    }
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete category" });
  }
});

module.exports = router;
