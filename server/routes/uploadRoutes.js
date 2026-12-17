const express = require("express");
const { query } = require("../config/db");
const { requireAnyPermission } = require("../middleware/auth");
const { buildMediaId, uploadImage, uploadVideo } = require("../middleware/upload");
const { removeUploadIfUnreferenced, isLocalUploadUrl } = require("../utils/uploadCleanup");
const { processUpload } = require("../services/images");

const router = express.Router();

const uploadWritePerm = requireAnyPermission([
  ["products", "create"],
  ["products", "edit"],
  ["categories", "create"],
  ["categories", "edit"],
  ["settings", "edit"]
]);

async function storeMediaInDatabase(file) {
  let id = buildMediaId(file);
  let filename = String(file.originalname || id).slice(0, 200);
  let mimeType = file.mimetype || "application/octet-stream";
  let buffer = file.buffer;
  if (/^image\//.test(mimeType)) {
    const img = await processUpload(buffer);
    buffer = img.buffer;
    mimeType = img.mime;
    id = id.replace(/\.[^.]+$/, "") + ".webp";
    filename = filename.replace(/\.[^.]+$/, "") + ".webp";
  }

  await query(
    `INSERT INTO media_files (id, filename, mime_type, size_bytes, data)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, filename, mimeType, buffer.length, buffer]
  );

  return `/api/media/${id}`;
}

router.post("/image", uploadWritePerm, uploadImage.single("file"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: "No image uploaded" });
    }
    const url = await storeMediaInDatabase(req.file);
    return res.status(201).json({ url, storage: "postgres-bytea" });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err.status ? err.message : "Failed to save uploaded image to database",
      details: err.status ? undefined : err.message
    });
  }
});

router.post("/images", uploadWritePerm, uploadImage.array("files", 4), async (req, res) => {
  try {
    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: "No images uploaded" });
    }
    const urls = await Promise.all(req.files.map((file) => storeMediaInDatabase(file)));
    return res.status(201).json({ urls, storage: "postgres-bytea" });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err.status ? err.message : "Failed to save uploaded images to database",
      details: err.status ? undefined : err.message
    });
  }
});

router.post("/video", uploadWritePerm, uploadVideo.single("file"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: "No video uploaded" });
    }
    const url = await storeMediaInDatabase(req.file);
    return res.status(201).json({ url, storage: "postgres-bytea" });
  } catch (err) {
    return res.status(500).json({ error: "Failed to save uploaded video to database", details: err.message });
  }
});

router.post("/videos", uploadWritePerm, uploadVideo.array("files", 2), async (req, res) => {
  try {
    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: "No videos uploaded" });
    }
    const urls = await Promise.all(req.files.map((file) => storeMediaInDatabase(file)));
    return res.status(201).json({ urls, storage: "postgres-bytea" });
  } catch (err) {
    return res.status(500).json({ error: "Failed to save uploaded videos to database", details: err.message });
  }
});

router.delete(
  "/",
  requireAnyPermission([
    ["products", "edit"],
    ["products", "delete"],
    ["categories", "edit"],
    ["categories", "delete"]
  ]),
  async (req, res) => {
    try {
      const rawUrl = (req.body && req.body.url) || req.query.url || "";
      const url = String(rawUrl).trim();
      if (!isLocalUploadUrl(url)) {
        return res.json({ ok: true, removed: false });
      }
      const removed = await removeUploadIfUnreferenced(url);
      return res.json({ ok: true, removed, url });
    } catch (err) {
      return res.status(500).json({ error: "Failed to remove stored media" });
    }
  }
);

module.exports = router;
