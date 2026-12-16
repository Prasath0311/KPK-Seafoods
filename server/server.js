const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const express = require("express");
const cors = require("cors");
const { connectDB, disconnectDB, query } = require("./config/db");
const { seedIfEmpty } = require("./seed/seedRunner");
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

const app = express();

let readyPromise = null;
function ensureServerReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectDB();
      const check = await query(
        "SELECT (SELECT COUNT(*)::int FROM categories) AS cats, (SELECT COUNT(*)::int FROM products) AS prods"
      );
      const counts = check.rows[0] || {};
      if (!counts.cats && !counts.prods) {
        await seedIfEmpty();
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

app.use(
  cors({
    origin: true,
    credentials: true
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

if (fs.existsSync(uploadsDir)) {
  app.use("/uploads", express.static(uploadsDir));
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "MarinaMarket-MERN-API" });
});

app.use("/api", async (req, _res, next) => {
  if (req.path === "/health") return next();
  try {
    await ensureServerReady();
    return next();
  } catch (err) {
    if (req.path === "/storefront" || req.path.startsWith("/storefront/")) {
      return next();
    }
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
app.use("/api/admin", adminUsersRoutes);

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
  res.status(err.status || 500).json({ error: err.message || "Internal server error" });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDB();
  await seedIfEmpty();
  const server = app.listen(PORT, () => {
    console.log(`[Server] MarinaMarket MERN API running on http://localhost:${PORT}`);
  });

  const gracefulShutdown = async () => {
    server.close(async () => {
      await disconnectDB().catch(() => {});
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
