const express = require("express");
const { query } = require("../config/db");
const { requireCustomer } = require("../middleware/auth");
const { fetchValidProductIdSet } = require("../utils/productValidation");

const router = express.Router();

function sanitizeRawWishlistIds(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set();
  const ordered = [];
  for (const entry of rawItems) {
    const id = typeof entry === "string" || typeof entry === "number" ? String(entry).trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  return ordered;
}

async function filterValidWishlistIds(ids) {
  const cleaned = sanitizeRawWishlistIds(ids);
  if (!cleaned.length) return [];
  const validSet = await fetchValidProductIdSet(cleaned);
  return cleaned.filter((id) => validSet.has(id));
}

async function readUserWishlist(userId) {
  const res = await query("SELECT items FROM user_wishlists WHERE user_id = $1 LIMIT 1", [userId]);
  if (!res.rows[0]) return [];
  const raw = Array.isArray(res.rows[0].items) ? res.rows[0].items : [];
  const valid = await filterValidWishlistIds(raw);
  if (valid.length !== raw.length) {
    await query(
      `INSERT INTO user_wishlists (user_id, items, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
      [userId, JSON.stringify(valid)]
    );
  }
  return valid;
}

async function writeUserWishlist(userId, items) {
  const valid = await filterValidWishlistIds(items);
  await query(
    `INSERT INTO user_wishlists (user_id, items, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
    [userId, JSON.stringify(valid)]
  );
  return valid;
}

router.get("/", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.json({ items: [] });
    const items = await readUserWishlist(userId);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load saved favourites" });
  }
});

router.put("/", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(401).json({ error: "Invalid customer" });
    const rawItems = (req.body && req.body.items) || [];
    const items = await writeUserWishlist(userId, rawItems);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to update saved favourites" });
  }
});

router.post("/merge", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(401).json({ error: "Invalid customer" });
    const guestIds = sanitizeRawWishlistIds((req.body && req.body.items) || []);
    const existing = await readUserWishlist(userId);
    if (!guestIds.length) {
      return res.json({ items: existing });
    }
    const existingSet = new Set(existing);
    const mergedList = [...existing];
    for (const id of guestIds) {
      if (!existingSet.has(id)) {
        existingSet.add(id);
        mergedList.push(id);
      }
    }
    const items = await writeUserWishlist(userId, mergedList);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to merge favourites" });
  }
});

router.delete("/", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.json({ items: [] });
    await query(
      `INSERT INTO user_wishlists (user_id, items, updated_at)
       VALUES ($1, '[]'::jsonb, NOW())
       ON CONFLICT (user_id) DO UPDATE SET items = '[]'::jsonb, updated_at = NOW()`,
      [userId]
    );
    return res.json({ items: [] });
  } catch (err) {
    return res.status(500).json({ error: "Failed to clear favourites" });
  }
});

module.exports = router;
