const { query } = require("../config/db");

/**
 * Queries PostgreSQL for the subset of product IDs that currently exist.
 * Shared across customer cart and wishlist persistence routes.
 */
async function fetchValidProductIdSet(ids) {
  if (!Array.isArray(ids) || !ids.length) return new Set();
  const found = await query("SELECT id FROM products WHERE id = ANY($1::text[])", [ids]);
  return new Set(found.rows.map((r) => r.id));
}

module.exports = { fetchValidProductIdSet };
