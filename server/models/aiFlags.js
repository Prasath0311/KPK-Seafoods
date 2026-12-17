const { query } = require("../config/db");

// Adds `aiImages`: the subset of each product's image URLs that are AI-generated (for storefront labelling).
async function attachAiFlags(products) {
  const list = Array.isArray(products) ? products : [products];
  const ids = new Set();
  for (const p of list) for (const u of p.images || []) {
    const m = String(u).match(/^\/api\/media\/(.+)$/);
    if (m) ids.add(m[1]);
  }
  let ai = new Set();
  if (ids.size) {
    const r = await query("SELECT id FROM media_files WHERE ai_generated AND id = ANY($1::text[])", [[...ids]]);
    ai = new Set(r.rows.map((x) => `/api/media/${x.id}`));
  }
  for (const p of list) p.aiImages = (p.images || []).filter((u) => ai.has(u));
  return products;
}
module.exports = { attachAiFlags };
