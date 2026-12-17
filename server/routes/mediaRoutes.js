const express = require("express");
const { query } = require("../config/db");

const router = express.Router();

router.get("/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!id || id.includes("/") || id.includes("\\")) {
      return res.status(400).json({ error: "Invalid media identifier" });
    }

    const result = await query(
      "SELECT filename, mime_type, size_bytes, data, ai_generated FROM media_files WHERE id = $1 LIMIT 1",
      [id]
    );
    const file = result.rows[0];
    if (!file || !file.data) {
      return res.status(404).json({ error: "Media file not found" });
    }

    const buf = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const total = buf.length;
    const mimeType = file.mime_type || "application/octet-stream";

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (file.ai_generated) res.setHeader("X-AI-Generated", "true");

    const rangeHeader = req.headers.range;
    if (rangeHeader && typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
      const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, "").split("-");
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Number.parseInt(rawEnd, 10) : total - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= total ||
        start > end
      ) {
        res.setHeader("Content-Range", `bytes */${total}`);
        return res.status(416).end();
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
      res.setHeader("Content-Length", String(chunkSize));
      return res.end(buf.subarray(start, end + 1));
    }

    res.setHeader("Content-Length", String(total));
    return res.end(buf);
  } catch (err) {
    return res.status(500).json({ error: "Failed to stream media file" });
  }
});

module.exports = router;
