const { query } = require("../config/db");

const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function baseUrl(req) {
  const fixed = process.env.PUBLIC_URL && process.env.PUBLIC_URL.replace(/\/$/, "");
  if (fixed) return fixed;
  return `${req.protocol}://${req.get("host")}`;
}

function absolute(base, u) {
  if (!u) return "";
  return /^https?:\/\//.test(u) ? u : base + (u.startsWith("/") ? u : "/" + u);
}

// Replaces <title> and injects description/OG/canonical/JSON-LD for a product. No rating data is emitted:
// ratings in this catalogue are not derived from real reviews.
function productHead(row, base) {
  const title = row.seo_title || `${row.name} | KPK Sea Foods`;
  const desc = row.meta_description || row.short_description || String(row.description || "").slice(0, 160);
  const url = `${base}/product?id=${encodeURIComponent(row.id)}`;
  const img = absolute(base, row.image);
  const available = row.stock_qty === null || row.stock_qty > 0;
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: row.name, description: desc, image: img ? [img] : undefined, url,
    offers: { "@type": "Offer", priceCurrency: "INR", price: String(row.price), url, availability: available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" }
  };
  return {
    title,
    tags: `<meta name="description" content="${esc(desc)}" />
  <link rel="canonical" href="${esc(url)}" />
  <meta property="og:type" content="product" /><meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(desc)}" /><meta property="og:url" content="${esc(url)}" />
  ${img ? `<meta property="og:image" content="${esc(img)}" />` : ""}
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`
  };
}

async function renderProductPage(html, req) {
  const id = String(req.query.id || "");
  if (!id) return html;
  const row = (await query("SELECT * FROM products WHERE id = $1 AND status = 'active'", [id])).rows[0];
  if (!row) return html;
  const head = productHead(row, baseUrl(req));
  return html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(head.title)}</title>\n  ${head.tags}`);
}

async function sitemap(req) {
  const base = baseUrl(req);
  const pages = ["/", "/shop", "/categories", "/about", "/blog", "/contact"];
  const prods = (await query("SELECT id, updated_at FROM products WHERE status = 'active' ORDER BY updated_at DESC")).rows;
  const urls = [
    ...pages.map((p) => `<url><loc>${esc(base + p)}</loc></url>`),
    ...prods.map((p) => `<url><loc>${esc(base)}/product?id=${esc(encodeURIComponent(p.id))}</loc><lastmod>${new Date(p.updated_at).toISOString()}</lastmod></url>`)
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
}

function robots(req) {
  return `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /checkout\nDisallow: /login\nSitemap: ${baseUrl(req)}/sitemap.xml\n`;
}

module.exports = { renderProductPage, sitemap, robots };
