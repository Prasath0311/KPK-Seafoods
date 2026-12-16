const path = require("path");
const multer = require("multer");

const uploadsDir = path.join(__dirname, "..", "uploads");
const storage = multer.memoryStorage();

function buildMediaId(file) {
  const ext = path.extname((file && file.originalname) || "").toLowerCase() || ".bin";
  const base = path
    .basename((file && file.originalname) || "media", ext)
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "media";
  return `${Date.now()}-${Math.round(Math.random() * 1e6)}-${base}${ext}`;
}

const imageFilter = (_req, file, cb) => {
  if (file.mimetype && file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files are allowed"), false);
  }
};

const videoFilter = (_req, file, cb) => {
  if (file.mimetype && file.mimetype.startsWith("video/")) {
    cb(null, true);
  } else {
    cb(new Error("Only video files are allowed"), false);
  }
};

const uploadImage = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: 8 * 1024 * 1024 }
});

const uploadVideo = multer({
  storage,
  fileFilter: videoFilter,
  limits: { fileSize: 50 * 1024 * 1024 }
});

module.exports = {
  uploadsDir,
  buildMediaId,
  uploadImage,
  uploadVideo
};
