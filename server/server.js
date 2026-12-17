const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const express = require("express");
const cors = require("cors");
const { connectDB, disconnectDB, getPool, initSchema } = require("./config/db");
const { seedIfEmpty } = require("./seed/seedRunner");
const { invalidateStorefrontCache } = require("./utils/storefrontCache");
const { uploadsDir } = require("./middleware/upload");

const storefrontRoutes = require("./routes/storefrontRoutes");
const authRoutes = require("./routes/authRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const productRoutes = require("./routes/productRoutes");
const orderRoutes = require("./routes/orderRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const blogRoutes = require("./routes/blogRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const inquiryRoutes = require("./routes/inquiryRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const mediaRoutes = require("./routes/mediaRoutes");
const chatRoutes = require("./routes/chatRoutes");
const adminUsersRoutes = require("./routes/adminUsersRoutes");
const cartRoutes = require("./routes/cartRoutes");
const wishlistRoutes = require("./routes/wishlistRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const commerceRoutes = require("./routes/commerceRoutes");
const offerRoutes = require("./routes/offerRoutes");
const aiRoutes = require("./routes/aiRoutes");
const intelRoutes = require("./routes/intelRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const commsRoutes = require("./routes/commsRoutes");

const app = express();

let readyPromise = null;
function ensureServerReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectDB();
      const p = getPool();
      const check = await p.query("SELECT EXISTS (SELECT 1 FROM products LIMIT 1) AS has_prod");
      const row = check.rows[0] || {};
      if (!row.has_prod) {
        await seedIfEmpty();
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

function gzipJsonMiddleware(req, res, next) {
  if (req.path.startsWith("/api/media")) return next();
  const accept = String(req.headers["accept-encoding"] || "");
  if (!accept.includes("gzip")) return next();

  const origSend = res.send.bind(res);
  res.send = (body) => {
    if (res.headersSent) return origSend(body);
    const buf =
      Buffer.isBuffer(body)
        ? body
        : typeof body === "string"
        ? Buffer.from(body, "utf8")
        : body && typeof body === "object"
        ? Buffer.from(JSON.stringify(body), "utf8")
        : null;

    if (!buf || buf.length < 1024) {
      return origSend(body);
    }

    if (!Buffer.isBuffer(body) && typeof body === "object" && !res.getHeader("Content-Type")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }

    zlib.gzip(buf, (err, compressed) => {
      if (err || !compressed) return origSend(body);
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.removeHeader("Content-Length");
      return origSend(compressed);
    });
    return res;
  };
  return next();
}

app.use(
  cors({
    origin: true,
    credentials: true
  })
);
app.use(gzipJsonMiddleware);
app.use("/api/payments/webhook", express.raw({ type: "*/*", limit: "100kb" }));
app.use("/api/comms/whatsapp/webhook", express.raw({ type: "*/*", limit: "200kb" }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

if (fs.existsSync(uploadsDir)) {
  app.use("/uploads", express.static(uploadsDir, { maxAge: "7d" }));
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "MarinaMarket-MERN-API" });
});

app.use("/api", async (req, res, next) => {
  if (req.path === "/health") return next();
  if (
    ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
    /^\/(products|categories|settings|reviews|blogs)/.test(req.path)
  ) {
    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        invalidateStorefrontCache();
      }
    });
  }
  try {
    await ensureServerReady();
    return next();
  } catch (err) {
    return next(err);
  }
});

app.use("/api/media", mediaRoutes);
app.use("/api/storefront", storefrontRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/inquiries", inquiryRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/admin/ai", aiRoutes);
app.use("/api/admin/intel", intelRoutes.adminRouter);
app.use("/api/admin/analytics", analyticsRoutes);
app.use("/api/intel", intelRoutes.publicRouter);
app.use("/api/admin/comms", commsRoutes.adminRouter);
app.use("/api/comms", commsRoutes.publicRouter);
app.use("/api/admin", adminUsersRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/offers", offerRoutes.publicRouter);
app.use("/api/admin/offers", offerRoutes.adminRouter);
app.use("/api", commerceRoutes);

const clientDistDir = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads")) {
      return next();
    }
    return res.sendFile(path.join(clientDistDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.json({
      ok: true,
      service: "MarinaMarket-MERN-API",
      health: "/api/health",
      storefront: "/api/storefront"
    });
  });
}

app.use((err, _req, res, _next) => {
  console.error("[API Error]", err);
  if (err && (err.code === "XX000" || /max clients reached|timeout expired/i.test(err.message || ""))) {
    return res.status(503).json({ error: "Database connection busy. Please retry in a moment." });
  }
  const status =
    err && (err.name === "MulterError" || /^Only (image|video)/.test(err.message || ""))
      ? 400
      : (err && err.status) || 500;
  res.status(status).json({ error: status >= 500 ? "Internal server error" : err.message });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDB();
  await seedIfEmpty();
  const server = app.listen(PORT, () => {
    console.log(`[Server] MarinaMarket MERN API running on http://localhost:${PORT}`);
  });

  if (process.env.BACKGROUND_JOBS !== "false") {
    const jobs = require("./services/jobs");
    const maint = setInterval(
      () => jobs.runMaintenance().catch((e) => console.error("[jobs] maintenance failed:", e.message)),
      10 * 60 * 1000
    );
    const tick = setInterval(
      () => jobs.runQueue().catch((e) => console.error("[jobs] queue failed:", e.message)),
      60 * 1000
    );
    maint.unref();
    tick.unref();
  }

  const gracefulShutdown = async () => {
    server.close(async () => {
      await disconnectDB().catch(() => { });
      process.exit(0);
    });
  };
  process.on("SIGINT", gracefulShutdown);
  process.on("SIGTERM", gracefulShutdown);

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("[Server] Failed to start:", err);
    process.exit(1);
  });
}

module.exports = app;
