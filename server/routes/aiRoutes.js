const fs = require("fs");
const path = require("path");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../config/db");
const { requireAnyPermission } = require("../middleware/auth");
const { getProvider } = require("../services/ai");
const content = require("../services/ai/productContent");
const { processUpload } = require("../services/images");
const { buildMediaId, uploadsDir } = require("../middleware/upload");

const router = express.Router();
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  skip: () => process.env.DISABLE_RATE_LIMITS === "true" && process.env.NODE_ENV !== "production",
  message: { error: "Too many AI requests. Please wait a few minutes." }
});
const canReadStatus = requireAnyPermission([["products", "read"], ["products", "create"], ["products", "edit"]]);
const canUse = requireAnyPermission([["products", "create"], ["products", "edit"]]);

router.get("/status", canReadStatus, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const p = getProvider();
  res.json({
    enabled: Boolean(p),
    provider: p ? p.name : "none",
    simulated: Boolean(p && p.simulated),
    images: Boolean(p && p.supportsImages()),
    imageModel: p && p.imageModel ? p.imageModel() : null,
    textModel: p && p.textModel ? p.textModel() : null
  });
});

router.post("/product-content", limiter, canUse, async (req, res) => {
  const provider = getProvider();
  if (!provider) return res.status(503).json({ error: "AI content generation is not configured" });
  const v = content.validateInput(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  try {
    const raw = await provider.generateJson({ system: content.SYSTEM, prompt: content.buildPrompt(v.input) });
    const out = content.normalize(raw);
    if (!out.title || !out.description) return res.status(502).json({ error: "AI returned an incomplete draft. Please try again." });
    const warnings = content.findRiskyClaims(out, v.input);
    const row = (
      await query(
        `INSERT INTO ai_generations (kind, product_id, admin_email, provider, model, input, output, warnings)
         VALUES ('content',$1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb) RETURNING id`,
        [String((req.body || {}).productId || "") || null, req.adminContext.email || "", provider.name, provider.textModel(),
         JSON.stringify(v.input), JSON.stringify(out), JSON.stringify(warnings)]
      )
    ).rows[0];
    res.status(201).json({ generationId: row.id, status: "draft", content: out, warnings, simulated: Boolean(provider.simulated) });
  } catch (err) {
    console.error("[ai] content failed", err.message);
    res.status(502).json({ error: "The AI service could not generate content right now. Please try again." });
  }
});

// Admin reviewed/edited the draft and approves it for use. Still not published: the admin must save the product.
router.post("/generations/:id/approve", canUse, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const g = (await query("SELECT * FROM ai_generations WHERE id = $1 AND kind = 'content'", [id])).rows[0];
    if (!g) return res.status(404).json({ error: "Draft not found" });
    const edited = content.normalize((req.body || {}).content);
    if (!edited.title || !edited.description) return res.status(400).json({ error: "Title and description are required" });
    const warnings = content.findRiskyClaims(edited, g.input);
    if (warnings.length && (req.body || {}).acknowledgeWarnings !== true) {
      return res.status(409).json({ error: "Resolve or acknowledge the flagged claims before approving", warnings });
    }
    await query("UPDATE ai_generations SET output = $1::jsonb, warnings = $2::jsonb, status = 'approved', approved_at = NOW() WHERE id = $3",
      [JSON.stringify(edited), JSON.stringify(warnings), id]);
    res.json({ ok: true, status: "approved", content: edited, warnings });
  } catch (_) {
    res.status(500).json({ error: "Could not approve draft" });
  }
});

// Presentation variants of the admin's REAL photo. Output is always labelled AI-generated.
const STYLES = [
  ["plain-light", "on a clean plain light-grey studio background with soft even lighting"],
  ["plain-white", "on a seamless plain white background with soft shadows"],
  ["slate", "on a plain dark slate surface with soft side lighting"],
  ["top-down", "photographed straight from above on a plain neutral background"],
  ["warm-neutral", "on a plain warm off-white background with natural window light"]
];
const IMAGE_RULES = `This is a product photograph of a real food item for an online seafood store. Re-present the EXACT SAME item.
Strict rules: keep the same species, shape, colour, texture, size, proportions, number of pieces and cut. Do NOT add, remove, replace, enlarge or beautify any fish or food. Do NOT add garnish, ice, water, lemon, herbs, props, people, text, logos or packaging. Do NOT make it look fresher, shinier or more colourful than the original. Change only the background, framing and lighting.`;

async function loadSourceImageForAi(rawUrl) {
  const cleanUrl = String(rawUrl || "").trim().split("?")[0];
  const mediaMatch = cleanUrl.match(/^\/api\/media\/([A-Za-z0-9._-]+)$/);
  if (mediaMatch) {
    const src = (
      await query("SELECT id, mime_type, data FROM media_files WHERE id = $1 LIMIT 1", [mediaMatch[1]])
    ).rows[0];
    if (!src || !/^image\//.test(src.mime_type) || !src.data) return null;
    return {
      sourceId: src.id,
      mime: src.mime_type,
      buffer: Buffer.isBuffer(src.data) ? src.data : Buffer.from(src.data)
    };
  }

  // Also support local storefront /assets/... images and legacy /uploads/... files cleanly
  const assetRoots = [
    { prefix: "/assets/", dir: path.resolve(__dirname, "..", "..", "client", "public", "assets") },
    { prefix: "/uploads/", dir: path.resolve(uploadsDir) }
  ];
  for (const root of assetRoots) {
    if (!cleanUrl.startsWith(root.prefix)) continue;
    const rel = cleanUrl.slice(root.prefix.length);
    const full = path.resolve(root.dir, rel);
    if (!full.startsWith(root.dir + path.sep) || !fs.existsSync(full)) continue;
    const ext = path.extname(full).toLowerCase();
    const mimeMap = {
      ".webp": "image/webp",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".avif": "image/avif"
    };
    const mime = mimeMap[ext];
    if (!mime) continue;
    return { sourceId: path.basename(full), mime, buffer: await fs.promises.readFile(full) };
  }
  return null;
}

const MIME_MAP = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/webp": "image/webp"
};

router.post("/product-images", limiter, canUse, async (req, res) => {
  const provider = getProvider();
  if (!provider || !provider.supportsImages()) {
    return res.status(503).json({
      error: "AI image generation is not configured on the server. Set GEMINI_API_KEY in .env."
    });
  }
  const url = String((req.body || {}).url || "");
  if (!url.trim()) return res.status(400).json({ error: "Select or upload a product photo first" });
  const requestedStyles = Array.isArray((req.body || {}).styles)
    ? (req.body || {}).styles.map(String)
    : null;
  const count = Math.min(5, Math.max(1, Math.floor(Number((req.body || {}).count) || 4)));

  try {
    const src = await loadSourceImageForAi(url);
    if (!src) {
      return res.status(400).json({ error: "Source product image not found. Please upload a photo first." });
    }

    // Ensure Gemini receives a standard PNG/JPEG/WebP image buffer
    let inputBuf = src.buffer;
    let inputMime = MIME_MAP[src.mime];
    if (!inputMime) {
      const normalized = await processUpload(src.buffer);
      inputBuf = normalized.buffer;
      inputMime = normalized.mime;
    }

    const filtered = requestedStyles && requestedStyles.length
      ? STYLES.filter(([key]) => requestedStyles.includes(key))
      : [];
    const picks = (filtered.length ? filtered : STYLES).slice(0, count);

    const results = [];
    const failures = [];
    const errorReasons = [];
    for (let i = 0; i < picks.length; i += 2) {
      await Promise.all(
        picks.slice(i, i + 2).map(async ([style, desc]) => {
          try {
            const gen = await provider.editImage({
              image: inputBuf,
              mime: inputMime,
              prompt: `${IMAGE_RULES}\nPresent it ${desc}. Output one photorealistic image.`
            });
            const proc = await processUpload(gen.buffer);
            const id = buildMediaId({ originalname: `ai-${style}.webp` });
            await query(
              "INSERT INTO media_files (id, filename, mime_type, size_bytes, data, ai_generated, source_id) VALUES ($1,$2,$3,$4,$5,TRUE,$6)",
              [id, `ai-${style}.webp`, proc.mime, proc.buffer.length, proc.buffer, src.sourceId]
            );
            results.push({ url: `/api/media/${id}`, style, aiGenerated: true });
          } catch (e) {
            console.error("[ai] image variant failed:", style, e.message);
            failures.push(style);
            if (e && e.message) errorReasons.push(e.message);
          }
        })
      );
    }

    if (!results.length) {
      const reason = errorReasons[0] || "";
      const friendly = /quota|limit|billing|429|resource_exhausted/i.test(reason)
        ? `Gemini image quota/billing limit reached: ${reason}`
        : reason
        ? `Gemini AI image generation failed: ${reason}`
        : "The AI service could not generate images right now. Please try again.";
      return res.status(502).json({ error: friendly, details: reason });
    }

    await query(
      `INSERT INTO ai_generations (kind, admin_email, provider, model, input, output) VALUES ('image',$1,$2,$3,$4::jsonb,$5::jsonb)`,
      [
        req.adminContext.email || "",
        provider.name,
        provider.imageModel(),
        JSON.stringify({ source: src.sourceId, count }),
        JSON.stringify({ results, failures })
      ]
    );
    res.status(201).json({ images: results, failed: failures, simulated: Boolean(provider.simulated) });
  } catch (err) {
    console.error("[ai] images failed", err.message);
    res.status(500).json({ error: err.message || "Could not generate images" });
  }
});

module.exports = router;
