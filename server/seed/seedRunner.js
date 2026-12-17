const bcrypt = require("bcryptjs");
const { query } = require("../config/db");
const {
  DEFAULT_BRAND,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  DEFAULT_TESTIMONIALS,
  DEFAULT_VARIETIES,
  DEFAULT_BLOG_POSTS,
  SEED_ORDERS
} = require("./defaultData");

async function insertDefaultStorefrontData() {
  await query(
    `INSERT INTO brand_settings (key, name, subname, tagline, logo, phone, email, address, whatsapp_number, free_delivery_min, ticker_slides)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
     ON CONFLICT (key) DO NOTHING`,
    [
      DEFAULT_BRAND.key,
      DEFAULT_BRAND.name,
      DEFAULT_BRAND.subname,
      DEFAULT_BRAND.tagline,
      DEFAULT_BRAND.logo,
      DEFAULT_BRAND.phone,
      DEFAULT_BRAND.email,
      DEFAULT_BRAND.address,
      DEFAULT_BRAND.whatsappNumber,
      DEFAULT_BRAND.freeDeliveryMin,
      JSON.stringify(DEFAULT_BRAND.tickerSlides)
    ]
  );

  for (const c of DEFAULT_CATEGORIES) {
    await query(
      `INSERT INTO categories (id, name, image, description, count, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.name, c.image, c.description, c.count, c.sortOrder || 0]
    );
  }

  for (const p of DEFAULT_PRODUCTS) {
    await query(
      `INSERT INTO products (
         id, name, local_name, category, variety, price, unit, rating, reviews,
         image, images, video, badge, most_sold, origin, net_weight, cuts,
         cooking_best, nutrition, shelf_life, prep_note, description, story, sort_order
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19::jsonb,$20,$21,$22,$23,$24)
       ON CONFLICT (id) DO NOTHING`,
      [
        p.id,
        p.name,
        p.localName,
        p.category,
        p.variety,
        p.price,
        p.unit,
        p.rating,
        p.reviews,
        p.image,
        JSON.stringify(p.images || [p.image]),
        p.video || "",
        p.badge,
        Boolean(p.mostSold),
        p.origin,
        p.netWeight,
        JSON.stringify(p.cuts || ["Cleaned & Ready", "Raw / Semi-Cleaned"]),
        JSON.stringify(p.cookingBest || []),
        JSON.stringify(p.nutrition || {}),
        p.shelfLife,
        p.prepNote,
        p.description,
        p.story,
        p.sortOrder || 0
      ]
    );
  }

  for (const v of DEFAULT_VARIETIES) {
    await query(
      `INSERT INTO varieties (id, name, image, subtitle, link, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [v.id, v.name, v.image, v.subtitle, v.link, v.sortOrder || 0]
    );
  }

  const revCountRes = await query("SELECT COUNT(*)::int AS cnt FROM reviews");
  if (revCountRes.rows[0].cnt === 0) {
    for (const r of DEFAULT_TESTIMONIALS) {
      await query(
        `INSERT INTO reviews (name, quote, rating, avatar, is_default)
         VALUES ($1,$2,$3,$4,$5)`,
        [r.name, r.quote, r.rating, r.avatar || "", Boolean(r.isDefault)]
      );
    }
  }

  for (const b of DEFAULT_BLOG_POSTS) {
    await query(
      `INSERT INTO blog_posts (id, category, date, read_time, title, excerpt, image, body, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO NOTHING`,
      [b.id, b.category, b.date, b.readTime, b.title, b.excerpt, b.image, b.body, b.sortOrder || 0]
    );
  }

  const ordCountRes = await query("SELECT COUNT(*)::int AS cnt FROM orders");
  if (ordCountRes.rows[0].cnt === 0) {
    const dayMs = 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    for (let idx = 0; idx < SEED_ORDERS.length; idx++) {
      const o = SEED_ORDERS[idx];
      const ts = idx >= 2 ? new Date(nowMs - dayMs) : new Date(nowMs - idx * 45 * 60 * 1000);
      await query(
        `INSERT INTO orders (id, customer, phone, address, pincode, items, total, method, status, created_at_label, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          o.id,
          o.customer,
          o.phone,
          o.address,
          o.pincode || "600002",
          JSON.stringify(o.items || []),
          o.total,
          o.method || "UPI",
          o.status || "Pending",
          ts.toISOString(),
          ts
        ]
      );
    }
  }
}

async function seedIfEmpty() {
  const counts = await query(`
    SELECT
      (SELECT COUNT(*)::int FROM brand_settings) AS brands,
      (SELECT COUNT(*)::int FROM categories) AS categories,
      (SELECT COUNT(*)::int FROM products) AS products,
      (SELECT COUNT(*)::int FROM varieties) AS varieties,
      (SELECT COUNT(*)::int FROM reviews) AS reviews,
      (SELECT COUNT(*)::int FROM blog_posts) AS blogs,
      (SELECT COUNT(*)::int FROM orders) AS orders
  `);
  const c = counts.rows[0];
  if (!c.brands || !c.categories || !c.products || !c.varieties || !c.reviews || !c.blogs || !c.orders) {
    await insertDefaultStorefrontData();
  }

  const adminEmail = (process.env.ADMIN_EMAIL || "admin@kpkseafoods.in").toLowerCase();
  const existingAdmin = await query("SELECT id FROM users WHERE email = $1", [adminEmail]);
  if (existingAdmin.rows.length === 0) {
    const passHash = await bcrypt.hash("kpkadmin", 10);
    await query(
      `INSERT INTO users (name, email, phone, pincode, password_hash, role, provider, is_super_admin)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE)`,
      ["Store Administrator", adminEmail, "+91 86086 08292", "600002", passHash, "admin", "local"]
    );
  } else {
    await query("UPDATE users SET is_super_admin = TRUE WHERE role = 'admin' AND is_super_admin = FALSE");
  }

  const demoMemberEmail = "priya.sundar@gmail.com";
  const existingDemo = await query("SELECT id FROM users WHERE email = $1", [demoMemberEmail]);
  if (existingDemo.rows.length === 0) {
    const memberHash = await bcrypt.hash("marina123", 10);
    await query(
      `INSERT INTO users (name, email, phone, pincode, password_hash, role, provider)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      ["Priya Sundar", demoMemberEmail, "+91 86086 08292", "600002", memberHash, "customer", "local"]
    );
  }
}

async function resetStorefrontToDefaults() {
  await query(
    "TRUNCATE TABLE brand_settings, categories, products, varieties, reviews, blog_posts, orders, media_files RESTART IDENTITY"
  );
  await insertDefaultStorefrontData();
}

module.exports = { seedIfEmpty, resetStorefrontToDefaults };
