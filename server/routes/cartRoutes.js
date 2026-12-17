const express = require("express");
const { query } = require("../config/db");
const { requireCustomer } = require("../middleware/auth");
const { fetchValidProductIdSet } = require("../utils/productValidation");

const router = express.Router();

function sanitizeRawItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const qtyById = new Map();
  for (const entry of rawItems) {
    if (!entry || !entry.id) continue;
    const id = String(entry.id).trim();
    if (!id) continue;
    const qty = Math.min(50, Math.max(1, Math.floor(Number(entry.qty) || 1)));
    qtyById.set(id, Math.min(50, (qtyById.get(id) || 0) + qty));
  }
  return Array.from(qtyById.entries()).map(([id, qty]) => ({ id, qty }));
}

async function filterValidProducts(items) {
  const cleaned = sanitizeRawItems(items);
  if (!cleaned.length) return [];
  const validSet = await fetchValidProductIdSet(cleaned.map((i) => i.id));
  return cleaned.filter((item) => validSet.has(item.id));
}

async function readUserCart(userId) {
  const res = await query("SELECT items FROM user_carts WHERE user_id = $1 LIMIT 1", [userId]);
  if (!res.rows[0]) return [];
  const raw = Array.isArray(res.rows[0].items) ? res.rows[0].items : [];
  const valid = await filterValidProducts(raw);
  if (valid.length !== raw.length) {
    await query(
      `INSERT INTO user_carts (user_id, items, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
      [userId, JSON.stringify(valid)]
    );
  }
  return valid;
}

async function writeUserCart(userId, items) {
  const valid = await filterValidProducts(items);
  await query(
    `INSERT INTO user_carts (user_id, items, updated_at)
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
    const items = await readUserCart(userId);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load saved cart" });
  }
});

router.put("/", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(401).json({ error: "Invalid customer" });
    const rawItems = (req.body && req.body.items) || [];
    const items = await writeUserCart(userId, rawItems);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to update saved cart" });
  }
});

router.post("/merge", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(401).json({ error: "Invalid customer" });
    const guestItems = sanitizeRawItems((req.body && req.body.items) || []);
    const existing = await readUserCart(userId);
    if (!guestItems.length) {
      return res.json({ items: existing });
    }
    const combined = new Map(existing.map((it) => [it.id, it.qty]));
    for (const g of guestItems) {
      combined.set(g.id, Math.min(50, (combined.get(g.id) || 0) + g.qty));
    }
    const mergedList = Array.from(combined.entries()).map(([id, qty]) => ({ id, qty }));
    const items = await writeUserCart(userId, mergedList);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: "Failed to merge cart" });
  }
});

router.delete("/", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.json({ items: [] });
    await query(
      `INSERT INTO user_carts (user_id, items, updated_at)
       VALUES ($1, '[]'::jsonb, NOW())
       ON CONFLICT (user_id) DO UPDATE SET items = '[]'::jsonb, updated_at = NOW()`,
      [userId]
    );
    return res.json({ items: [] });
  } catch (err) {
    return res.status(500).json({ error: "Failed to clear cart" });
  }
});

module.exports = router;
