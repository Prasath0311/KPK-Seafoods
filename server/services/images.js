const sharp = require("sharp");

const ALLOWED = new Set(["jpeg", "png", "webp", "heif", "avif", "gif"]);

// Validates real image content (not just the client-declared MIME), strips metadata/EXIF GPS,
// auto-rotates, caps dimensions and re-encodes to WebP. SVG and other formats are rejected.
async function processUpload(buffer, { maxEdge = 1600, quality = 82 } = {}) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 80e6 }).metadata();
  } catch (_) {
    throw Object.assign(new Error("File is not a valid image"), { status: 400 });
  }
  if (!ALLOWED.has(meta.format)) {
    throw Object.assign(new Error("Unsupported image type. Use JPG, PNG or WebP."), { status: 400 });
  }
  const out = await sharp(buffer, { limitInputPixels: 80e6 })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
  return { buffer: out.data, mime: "image/webp", width: out.info.width, height: out.info.height };
}

module.exports = { processUpload };
