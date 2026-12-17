const express = require("express");
const { query } = require("../config/db");
const { mapProduct, mapProductAdmin, clampOfferPercent } = require("../models/mappers");
const { attachAiFlags } = require("../models/aiFlags");
const { requirePermission, requireAnyPermission, hasAdminRead } = require("../middleware/auth");
const { collectProductUploadUrls, removeUploadsList } = require("../utils/uploadCleanup");

const router = express.Router();

const STATUSES = ["active", "draft", "archived"];
const MAX_IMAGES = 4;
const MAX_VIDEOS = 2;

function normalizeVideosInput(rawVideos, rawVideo) {
  const list = Array.isArray(rawVideos)
    ? rawVideos
    : rawVideo !== undefined && rawVideo !== null && String(rawVideo).trim()
    ? [rawVideo]
    : [];
  return list.map((v) => String(v || "").trim()).filter(Boolean);
}
const txt = (v, n) => String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
const list = (a, n, m) => (Array.isArray(a) ? a : []).map((x) => txt(x, m)).filter(Boolean).slice(0, n);

function parseSeo(b) {
  const o = {};
  if (b.shortDescription !== undefined) o.short_description = txt(b.shortDescription, 200);
  if (b.seoTitle !== undefined) o.seo_title = txt(b.seoTitle, 70);
  if (b.metaDescription !== undefined) o.meta_description = txt(b.metaDescription, 170);
  if (b.imageAlt !== undefined) o.image_alt = txt(b.imageAlt, 140);
  if (b.seoKeywords !== undefined) o.seo_keywords = JSON.stringify(list(b.seoKeywords, 12, 50));
  if (b.tags !== undefined) o.tags = JSON.stringify(list(b.tags, 12, 30));
  if (b.faqs !== undefined) {
    o.faqs = JSON.stringify(
      (Array.isArray(b.faqs) ? b.faqs : [])
        .map((f) => ({ question: txt(f && f.question, 160), answer: txt(f && f.answer, 400) }))
        .filter((f) => f.question && f.answer)
        .slice(0, 8)
    );
  }
  return o;
}

const SEO_JSON = new Set(["seo_keywords", "tags", "faqs"]);
async function applySeo(id, seo) {
  const keys = Object.keys(seo);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 1}${SEO_JSON.has(k) ? "::jsonb" : ""}`).join(", ");
  await query(`UPDATE products SET ${sets} WHERE id = $${keys.length + 1}`, [...keys.map((k) => seo[k]), id]);
}

function parseStatusStock(body) {
  const out = {};
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return { error: "Status must be active, draft or archived" };
    out.status = body.status;
  }
  if (body.stockQty !== undefined) {
    if (body.stockQty === null || body.stockQty === "") out.stockQty = null;
    else {
      const n = Number(body.stockQty);
      if (!Number.isInteger(n) || n < 0 || n > 100000) return { error: "Stock must be a whole number 0 or more" };
      out.stockQty = n;
    }
  }
  return out;
}

router.get("/", async (req, res) => {
  try {
    const { category, variety, search, sort } = req.query;
    const admin = req.query.admin === "1" && (await hasAdminRead(req, "products"));
    const conditions = admin ? [] : ["status = 'active'"];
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
    res.json(await attachAiFlags(result.rows.map(admin ? mapProductAdmin : mapProduct)));
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch products" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const admin = req.query.admin === "1" && (await hasAdminRead(req, "products"));
    const result = await query("SELECT * FROM products WHERE id = $1 LIMIT 1", [req.params.id]);
    const row = result.rows[0];
    if (!row || (!admin && row.status !== "active")) return res.status(404).json({ error: "Product not found" });
    res.json(await attachAiFlags((admin ? mapProductAdmin : mapProduct)(row)));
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
        ? body.images.slice(0, MAX_IMAGES)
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

    const ss = parseStatusStock(body);
    if (ss.error) return res.status(400).json({ error: ss.error });

    const videos = normalizeVideosInput(body.videos, body.video);
    if (videos.length > MAX_VIDEOS) {
      return res.status(400).json({ error: `Maximum ${MAX_VIDEOS} product videos allowed.` });
    }

    const offerPercent = clampOfferPercent(body.offerPercent);

    const created = await query(
      `INSERT INTO products (
         id, name, local_name, category, variety, price, offer_percent, unit, rating, reviews,
         image, images, video, videos, badge, most_sold, origin, net_weight, cuts,
         cooking_best, nutrition, shelf_life, prep_note, description, story, sort_order, status, stock_qty
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,$16,$17,$18,$19::jsonb,$20::jsonb,$21::jsonb,$22,$23,$24,$25,-1,$26,$27)
       RETURNING *`,
      [
        baseSlug,
        resolvedName,
        resolvedLocal,
        body.category || "fresh-fish",
        body.variety || "sea-water",
        Math.max(1, Math.floor(Number(body.price) || 199)),
        offerPercent,
        body.unit || "kg",
        Math.min(5, Math.max(1, Number(body.rating) || 4.8)),
        body.reviews || "New",
        images[0],
        JSON.stringify(images),
        videos[0] || "",
        JSON.stringify(videos),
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
        body.story || body.description || "",
        ss.status || "active",
        ss.stockQty === undefined ? null : ss.stockQty
      ]
    );

    const seo = parseSeo(body);
    await applySeo(created.rows[0].id, seo);
    const fresh = (await query("SELECT * FROM products WHERE id = $1", [created.rows[0].id])).rows[0];
    res.status(201).json(await attachAiFlags(mapProductAdmin(fresh)));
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

    const ss = parseStatusStock(body);
    if (ss.error) return res.status(400).json({ error: ss.error });

    const prevUploadUrls = collectProductUploadUrls(cur);

    const images = Array.isArray(body.images)
      ? body.images.slice(0, MAX_IMAGES)
      : body.image !== undefined
      ? (body.image ? [body.image] : [])
      : cur.images;

    const primaryImage =
      body.image !== undefined
        ? String(body.image || "").trim()
        : Array.isArray(body.images)
        ? images[0] || ""
        : images[0] || cur.image;

    let nextVideos = Array.isArray(cur.videos) && cur.videos.length ? cur.videos : cur.video ? [cur.video] : [];
    if (body.videos !== undefined) {
      nextVideos = normalizeVideosInput(body.videos);
      if (nextVideos.length > MAX_VIDEOS) {
        return res.status(400).json({ error: `Maximum ${MAX_VIDEOS} product videos allowed.` });
      }
    } else if (body.video !== undefined) {
      nextVideos = normalizeVideosInput(null, body.video).slice(0, MAX_VIDEOS);
    }

    const updated = await query(
      `UPDATE products
       SET name=$1, local_name=$2, category=$3, variety=$4, price=$5, offer_percent=$6, unit=$7,
           rating=$8, reviews=$9, image=$10, images=$11::jsonb, video=$12, videos=$13::jsonb, badge=$14,
           most_sold=$15, origin=$16, net_weight=$17, cuts=$18::jsonb,
           description=$19, story=$20, status=$21, stock_qty=$22, updated_at=NOW()
       WHERE id=$23
       RETURNING *`,
      [
        nextName,
        nextLocal,
        body.category !== undefined ? body.category : cur.category,
        body.variety !== undefined ? body.variety : cur.variety,
        body.price !== undefined ? Math.max(1, Math.floor(Number(body.price) || cur.price)) : cur.price,
        body.offerPercent !== undefined ? clampOfferPercent(body.offerPercent) : clampOfferPercent(cur.offer_percent),
        body.unit !== undefined ? body.unit : cur.unit,
        body.rating !== undefined ? Math.min(5, Math.max(1, Number(body.rating) || 4.8)) : cur.rating,
        body.reviews !== undefined ? body.reviews : cur.reviews,
        primaryImage,
        JSON.stringify(images),
        nextVideos[0] || "",
        JSON.stringify(nextVideos),
        body.badge !== undefined ? body.badge : cur.badge,
        body.mostSold !== undefined ? Boolean(body.mostSold) : cur.most_sold,
        body.origin !== undefined ? body.origin : cur.origin,
        body.netWeight !== undefined ? body.netWeight : cur.net_weight,
        JSON.stringify(Array.isArray(body.cuts) ? body.cuts : cur.cuts),
        body.description !== undefined ? body.description : cur.description,
        body.story !== undefined ? body.story : cur.story,
        ss.status !== undefined ? ss.status : cur.status,
        ss.stockQty !== undefined ? ss.stockQty : cur.stock_qty,
        req.params.id
      ]
    );

    const nextUploadUrls = new Set(collectProductUploadUrls(updated.rows[0]));
    const removedUrls = prevUploadUrls.filter((u) => !nextUploadUrls.has(u));
    if (removedUrls.length) {
      await removeUploadsList(removedUrls);
    }

    await applySeo(req.params.id, parseSeo(body));
    const fresh = (await query("SELECT * FROM products WHERE id = $1", [req.params.id])).rows[0];
    res.json(await attachAiFlags(mapProductAdmin(fresh)));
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
