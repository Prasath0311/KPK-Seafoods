const { Pool } = require("pg");

let pool = null;

function normalizePoolConnectionString(rawUrl) {
  const raw = String(rawUrl || "").trim();
  if (!raw) return "";
  if (process.env.DATABASE_POOL_MODE === "session") return raw;
  try {
    const parsed = new URL(raw);
    // Supabase Session Pooler (:5432) caps at 15 total clients across all processes
    // and throws XX000 (EMAXCONNSESSION); Transaction Mode (:6543) supports high concurrency.
    if (parsed.hostname.endsWith(".pooler.supabase.com") && (parsed.port === "5432" || !parsed.port)) {
      parsed.port = "6543";
      return parsed.toString();
    }
  } catch (_) {}
  return raw;
}

function getPool() {
  if (!pool) {
    const connectionString = normalizePoolConnectionString(process.env.DATABASE_URL);
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured in .env");
    }
    let host = "";
    try {
      host = new URL(connectionString).hostname;
    } catch (_) { }
    const isLocal = host === "localhost" || host === "127.0.0.1" || host === "";
    const sslDisabled =
      process.env.DATABASE_SSL === "disable" || (isLocal && process.env.DATABASE_SSL !== "require");
    pool = new Pool({
      connectionString,
      ssl: sslDisabled ? false : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 3 : 5,
      idleTimeoutMillis: process.env.VERCEL ? 10000 : 15000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true
    });
  }
  return pool;
}

async function query(text, params) {
  return getPool().query(text, params);
}

async function initSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS brand_settings (
      key TEXT PRIMARY KEY DEFAULT 'default',
      name TEXT NOT NULL DEFAULT 'MarinaMarket',
      subname TEXT NOT NULL DEFAULT 'Fish Market',
      tagline TEXT NOT NULL DEFAULT 'Fresh. Healthy. Delicious.',
      logo TEXT NOT NULL DEFAULT '/assets/images/kpk-logo.webp',
      phone TEXT NOT NULL DEFAULT '+91 86086 08292',
      email TEXT NOT NULL DEFAULT 'support@MarinaMarket.in',
      address TEXT NOT NULL DEFAULT '89/20, Arunachallam St, Chintadripet, Chennai, Greater Chennai, Tamil Nadu 600002',
      whatsapp_number TEXT NOT NULL DEFAULT '918925189720',
      free_delivery_min INTEGER NOT NULL DEFAULT 499,
      ticker_slides JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT '/assets/images/fish-king.webp',
      description TEXT NOT NULL DEFAULT '',
      count TEXT NOT NULL DEFAULT '4 Varieties',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      local_name TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      variety TEXT NOT NULL DEFAULT 'sea-water',
      price INTEGER NOT NULL,
      unit TEXT NOT NULL DEFAULT 'kg',
      rating NUMERIC(3,1) NOT NULL DEFAULT 4.8,
      reviews TEXT NOT NULL DEFAULT 'New',
      image TEXT NOT NULL DEFAULT '/assets/images/fish-king.webp',
      images JSONB NOT NULL DEFAULT '[]'::jsonb,
      video TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT 'Fresh Catch',
      most_sold BOOLEAN NOT NULL DEFAULT FALSE,
      origin TEXT NOT NULL DEFAULT 'Chennai Coast Morning Catch',
      net_weight TEXT NOT NULL DEFAULT 'Gross 1000g • Cleaned on Ice',
      cuts JSONB NOT NULL DEFAULT '["Cleaned & Ready", "Raw / Semi-Cleaned"]'::jsonb,
      cooking_best JSONB NOT NULL DEFAULT '["Tawa Fry", "Coastal Curry", "Grill"]'::jsonb,
      nutrition JSONB NOT NULL DEFAULT '{"protein":"20g","calories":"120 kcal","omega3":"1.1g"}'::jsonb,
      shelf_life TEXT NOT NULL DEFAULT 'Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days',
      prep_note TEXT NOT NULL DEFAULT 'Rinsed in RO purified water and packed chilled on ice.',
      description TEXT NOT NULL DEFAULT '',
      story TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS varieties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT '/assets/images/fish-king.webp',
      subtitle TEXT NOT NULL DEFAULT '',
      link TEXT NOT NULL DEFAULT '/shop',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT UNIQUE,
      address TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer',
      provider TEXT NOT NULL DEFAULT 'local',
      permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      pincode TEXT NOT NULL DEFAULT '600002',
      slot TEXT NOT NULL DEFAULT 'Express 90-Min Chilled Delivery',
      promo_code TEXT NOT NULL DEFAULT '',
      discount INTEGER NOT NULL DEFAULT 0,
      delivery_fee INTEGER NOT NULL DEFAULT 0,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      total INTEGER NOT NULL DEFAULT 0,
      method TEXT NOT NULL DEFAULT 'UPI',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at_label TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_email TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      quote TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 5,
      avatar TEXT NOT NULL DEFAULT '',
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS blog_posts (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL DEFAULT 'Recipes',
      date TEXT NOT NULL DEFAULT '',
      read_time TEXT NOT NULL DEFAULT '3 min read',
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '/assets/images/hero-platter.webp',
      body TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS inquiries (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT 'Home Delivery Order',
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_carts (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_wishlists (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS email_otps (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email)) WHERE email IS NOT NULL AND email <> '';
    CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps (LOWER(email), purpose, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_products_sort ON products (sort_order ASC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products (category);
    CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories (sort_order ASC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user_email ON orders (LOWER(user_email));
    CREATE INDEX IF NOT EXISTS idx_reviews_sort ON reviews (is_default ASC, created_at DESC, id DESC);
  `);
}

async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => { });
    throw err;
  } finally {
    client.release();
  }
}

async function runMigrations() {
  await query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
  );
  const migrations = require("../migrations");
  for (const m of migrations) {
    await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(727001)");
      const done = await client.query("SELECT 1 FROM schema_migrations WHERE id = $1", [m.id]);
      if (done.rows.length) return;
      await client.query(m.sql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [m.id]);
      console.log(`[DB] Applied migration ${m.id}`);
    });
  }
}

async function connectDB() {
  const p = getPool();
  const migrations = require("../migrations");
  const latestMigrationId = migrations[migrations.length - 1]?.id || "";
  const check = await p.query(
    `SELECT
       to_regclass('public.user_wishlists') AS base_ready,
       to_regclass('public.schema_migrations') AS mig_table_ready,
       to_regclass('public.marketing_spend') AS analytics_ready`
  );
  const row = check.rows[0] || {};
  if (!row.base_ready) {
    await initSchema();
  }
  let migReady = Boolean(row.mig_table_ready && row.analytics_ready);
  if (migReady && latestMigrationId) {
    const mRes = await p.query("SELECT 1 FROM schema_migrations WHERE id = $1", [latestMigrationId]);
    migReady = mRes.rows.length > 0;
  }
  if (!migReady) {
    await runMigrations();
  }
  console.log("[Supabase PostgreSQL] Connected and schema verified.");
  return { mode: "supabase-postgres" };
}

async function disconnectDB() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  query,
  withTransaction,
  initSchema,
  runMigrations,
  connectDB,
  disconnectDB,
  normalizePoolConnectionString
};
