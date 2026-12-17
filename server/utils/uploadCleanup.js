const fs = require("fs");
const path = require("path");
const { query } = require("../config/db");
const { uploadsDir } = require("../middleware/upload");

function isLocalUploadUrl(url) {
  if (typeof url !== "string") return false;
  const clean = url.trim();
  return clean.startsWith("/api/media/") || clean.startsWith("/uploads/");
}

function extractMediaId(url) {
  if (!isLocalUploadUrl(url)) return null;
  const clean = url.trim().split("?")[0];
  if (clean.startsWith("/api/media/")) {
    const id = clean.slice("/api/media/".length);
    return id && !id.includes("/") && !id.includes("..") ? id : null;
  }
  const filename = path.basename(clean);
  return filename && filename !== "." && filename !== ".." ? filename : null;
}

function resolveLegacyDiskPath(url) {
  if (typeof url !== "string" || !url.trim().startsWith("/uploads/")) return null;
  const filename = path.basename(url.trim().split("?")[0]);
  if (!filename || filename === "." || filename === "..") return null;
  const baseDir = path.resolve(uploadsDir);
  const targetPath = path.resolve(baseDir, filename);
  if (!targetPath.startsWith(baseDir + path.sep)) return null;
  return targetPath;
}

function collectProductUploadUrls(row) {
  if (!row) return [];
  const raw = [
    row.image,
    ...(Array.isArray(row.images) ? row.images : []),
    row.video,
    ...(Array.isArray(row.videos) ? row.videos : [])
  ];
  return Array.from(new Set(raw.filter(isLocalUploadUrl)));
}

async function countUploadReferences(url) {
  const cleanUrl = String(url || "").trim();
  if (!isLocalUploadUrl(cleanUrl)) return 1;
  const res = await query(
    `SELECT (
       (SELECT COUNT(*)::int FROM categories WHERE image = $1) +
       (SELECT COUNT(*)::int FROM products WHERE image = $1 OR video = $1 OR (images ? $1) OR (videos ? $1)) +
       (SELECT COUNT(*)::int FROM brand_settings WHERE logo = $1) +
       (SELECT COUNT(*)::int FROM blog_posts WHERE image = $1) +
       (SELECT COUNT(*)::int FROM reviews WHERE avatar = $1)
     ) AS ref_count`,
    [cleanUrl]
  );
  return Number(res.rows[0] && res.rows[0].ref_count) || 0;
}

async function removeUploadIfUnreferenced(url) {
  const cleanUrl = typeof url === "string" ? url.trim() : "";
  const mediaId = extractMediaId(cleanUrl);
  if (!mediaId) return false;
  try {
    const refs = await countUploadReferences(cleanUrl);
    if (refs > 0) return false;

    const deleted = await query("DELETE FROM media_files WHERE id = $1 RETURNING id", [mediaId]);
    let removed = deleted.rowCount > 0;

    // Also remove any legacy disk file if an old /uploads/ asset was stored on disk
    const legacyPath = resolveLegacyDiskPath(cleanUrl);
    if (legacyPath && fs.existsSync(legacyPath)) {
      await fs.promises.unlink(legacyPath).catch(() => {});
      removed = true;
    }

    return removed;
  } catch (err) {
    console.warn("[UploadCleanup] Failed removing", cleanUrl, err.message);
    return false;
  }
}

async function removeUploadsList(urls) {
  const unique = Array.from(new Set((urls || []).filter(isLocalUploadUrl)));
  const results = await Promise.all(unique.map((u) => removeUploadIfUnreferenced(u)));
  return results.filter(Boolean).length;
}

module.exports = {
  isLocalUploadUrl,
  extractMediaId,
  collectProductUploadUrls,
  removeUploadIfUnreferenced,
  removeUploadsList
};
