const express = require("express");
const { query } = require("../config/db");
const { mapProduct } = require("../models/mappers");
const { requirePermission, requireAnyPermission } = require("../middleware/auth");
const { collectProductUploadUrls, removeUploadsList } = require("../utils/uploadCleanup");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const { category, variety, search, sort } = req.query;
    const conditions = [];
    const params = [];

    if (category && category !== "all") {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }
    if (variety && variety !== "all") {
      params.push(variety);
      conditions.push(`variety = $${params.length}`);
    }
    if (search) {
      params.push(`%${String(search).trim()}%`);
      const idx = params.length;
      conditions.push(`(name ILIKE $${idx} OR local_name ILIKE $${idx} OR description ILIKE $${idx})`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    let orderClause = "ORDER BY most_sold DESC, sort_order ASC, created_at DESC";
    if (sort === "price-asc") orderClause = "ORDER BY price ASC";
    else if (sort === "price-desc") orderClause = "ORDER BY price DESC";
    else if (sort === "rating") orderClause = "ORDER BY rating DESC";

    const result = await query(`SELECT * FROM products ${whereClause} ${orderClause}`, params);
    res.json(result.rows.map(mapProduct));
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch products" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const result = await query("SELECT * FROM products WHERE id = $1 LIMIT 1", [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: "Product not found" });
    res.json(mapProduct(result.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch product" });
  }
});

router.post("/", requirePermission("products", "create"), async (req, res) => {
  try {
    const body = req.body || {};
    const rawName = String(body.name || "").trim();
    const rawLocal = String(body.localName || "").trim();
    const resolvedName = rawName || rawLocal;
    if (!resolvedName) {
      return res.status(400).json({ error: "Please fill Product Name or Local Name" });
    }
    const resolvedLocal = rawLocal || resolvedName;

    const baseSlug =
      (body.id && String(body.id).trim()) ||
      resolvedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") +
        "-" +
        Math.floor(Math.random() * 900 + 100);

    const images =
      Array.isArray(body.images) && body.images.length
        ? body.images.slice(0, 3)
        : [body.image || "/assets/images/fish-king.webp"];

    const cuts =
      Array.isArray(body.cuts) && body.cuts.length
        ? body.cuts
        : ["Cleaned & Ready", "Raw / Semi-Cleaned"];
    const cookingBest =
      Array.isArray(body.cookingBest) && body.cookingBest.length
        ? body.cookingBest
        : ["Tawa Fry", "Coastal Curry", "Grill"];
    const nutrition = body.nutrition || { protein: "20g", calories: "120 kcal", omega3: "1.1g" };

    const created = await query(
      `INSERT INTO products (
         id, name, local_name, category, variety, price, unit, rating, reviews,
         image, images, video, badge, most_sold, origin, net_weight, cuts,
         cooking_best, nutrition, shelf_life, prep_note, description, story, sort_order
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19::jsonb,$20,$21,$22,$23,-1)
       RETURNING *`,
      [
        baseSlug,
        resolvedName,
        resolvedLocal,
        body.category || "fresh-fish",
        body.variety || "sea-water",
        Math.max(1, Math.floor(Number(body.price) || 199)),
        body.unit || "kg",
        Math.min(5, Math.max(1, Number(body.rating) || 4.8)),
        body.reviews || "New",
        images[0],
        JSON.stringify(images),
        body.video || "",
        body.badge || "Fresh Catch",
        Boolean(body.mostSold),
        body.origin || "Chennai Coast Morning Catch",
        body.netWeight || "Gross 1000g • Cleaned on Ice",
        JSON.stringify(cuts),
        JSON.stringify(cookingBest),
        JSON.stringify(nutrition),
        body.shelfLife || "Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days",
        body.prepNote || "Rinsed in RO purified water and packed chilled on ice.",
        body.description || "",
        body.story || body.description || ""
      ]
    );

    res.status(201).json(mapProduct(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to create product", details: err.message });
  }
});

router.put("/:id", requirePermission("products", "edit"), async (req, res) => {
  try {
    const found = await query("SELECT * FROM products WHERE id = $1 LIMIT 1", [req.params.id]);
    if (!found.rows[0]) return res.status(404).json({ error: "Product not found" });
    const cur = found.rows[0];
    const body = req.body || {};

    let nextName = cur.name;
    let nextLocal = cur.local_name;
    if (body.name !== undefined || body.localName !== undefined) {
      const candidateName = body.name !== undefined ? String(body.name || "").trim() : String(cur.name || "").trim();
      const candidateLocal =
        body.localName !== undefined ? String(body.localName || "").trim() : String(cur.local_name || "").trim();
      const resolvedName = candidateName || candidateLocal;
      if (!resolvedName) {
        return res.status(400).json({ error: "Please fill Product Name or Local Name" });
      }
      nextName = resolvedName;
      nextLocal = candidateLocal || resolvedName;
    }

    const prevUploadUrls = collectProductUploadUrls(cur);

    const images = Array.isArray(body.images)
      ? body.images.slice(0, 3)
      : body.image !== undefined
      ? (body.image ? [body.image] : [])
      : cur.images;

    const primaryImage =
      body.image !== undefined
        ? String(body.image || "").trim()
        : Array.isArray(body.images)
        ? images[0] || ""
        : images[0] || cur.image;

    const updated = await query(
      `UPDATE products
       SET name=$1, local_name=$2, category=$3, variety=$4, price=$5, unit=$6,
           rating=$7, reviews=$8, image=$9, images=$10::jsonb, video=$11, badge=$12,
           most_sold=$13, origin=$14, net_weight=$15, cuts=$16::jsonb,
           description=$17, story=$18, updated_at=NOW()
       WHERE id=$19
       RETURNING *`,
      [
        nextName,
        nextLocal,
        body.category !== undefined ? body.category : cur.category,
        body.variety !== undefined ? body.variety : cur.variety,
        body.price !== undefined ? Math.max(1, Math.floor(Number(body.price) || cur.price)) : cur.price,
        body.unit !== undefined ? body.unit : cur.unit,
        body.rating !== undefined ? Math.min(5, Math.max(1, Number(body.rating) || 4.8)) : cur.rating,
        body.reviews !== undefined ? body.reviews : cur.reviews,
        primaryImage,
        JSON.stringify(images),
        body.video !== undefined ? body.video : cur.video,
        body.badge !== undefined ? body.badge : cur.badge,
        body.mostSold !== undefined ? Boolean(body.mostSold) : cur.most_sold,
        body.origin !== undefined ? body.origin : cur.origin,
        body.netWeight !== undefined ? body.netWeight : cur.net_weight,
        JSON.stringify(Array.isArray(body.cuts) ? body.cuts : cur.cuts),
        body.description !== undefined ? body.description : cur.description,
        body.story !== undefined ? body.story : cur.story,
        req.params.id
      ]
    );

    const nextUploadUrls = new Set(collectProductUploadUrls(updated.rows[0]));
    const removedUrls = prevUploadUrls.filter((u) => !nextUploadUrls.has(u));
    if (removedUrls.length) {
      await removeUploadsList(removedUrls);
    }

    res.json(mapProduct(updated.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to update product", details: err.message });
  }
});

router.patch(
  "/:id/bestseller",
  requireAnyPermission([["bestsellers", "edit"], ["products", "edit"]]),
  async (req, res) => {
  try {
    const updated = await query(
      `UPDATE products SET most_sold = NOT most_sold, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    if (!updated.rows[0]) return res.status(404).json({ error: "Product not found" });
    res.json(mapProduct(updated.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to toggle best seller" });
  }
});

router.delete("/:id", requirePermission("products", "delete"), async (req, res) => {
  try {
    const deleted = await query(
      "DELETE FROM products WHERE id = $1 RETURNING id, image, images, video",
      [req.params.id]
    );
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Product not found" });
    await removeUploadsList(collectProductUploadUrls(deleted.rows[0]));
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete product" });
  }
});

module.exports = router;
