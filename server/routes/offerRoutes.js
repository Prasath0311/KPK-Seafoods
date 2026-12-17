const express = require("express");
const { query } = require("../config/db");
const { optionalAuth, requireCustomer, requireAnyPermission } = require("../middleware/auth");
const { mapPromoOffer } = require("../models/mappers");
const {
  listCustomerOfferStatus,
  getPublicNewUserOffers,
  getCustomerPurchaseStats
} = require("../services/pricing");
const { invalidateStorefrontCache } = require("../utils/storefrontCache");

const publicRouter = express.Router();
const adminRouter = express.Router();

const readAccess = requireAnyPermission([
  ["customers", "read"],
  ["settings", "read"],
  ["products", "read"]
]);
const writeAccess = requireAnyPermission([
  ["customers", "edit"],
  ["customers", "create"],
  ["settings", "edit"]
]);
const deleteAccess = requireAnyPermission([
  ["customers", "delete"],
  ["customers", "edit"],
  ["settings", "edit"]
]);

function normalizePromoCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function parseOfferValidity(body) {
  if (body.validAnytime === true) {
    return { validDays: null, validUntil: null };
  }

  const rawUntil = body.validUntil !== undefined && body.validUntil !== null ? String(body.validUntil).trim() : "";
  const rawDays = body.validDays !== undefined && body.validDays !== null && body.validDays !== "" ? Number(body.validDays) : null;

  if (rawUntil) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(rawUntil) ? new Date(`${rawUntil}T23:59:59.999`) : new Date(rawUntil);
    if (Number.isNaN(d.getTime())) {
      return { error: "Please enter a valid expiry date" };
    }
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    if (d.getTime() < startToday.getTime()) {
      return { error: "Offer expiry date must be today or in the future" };
    }
    const computedDays =
      Number.isFinite(rawDays) && rawDays > 0
        ? Math.min(3650, Math.floor(rawDays))
        : Math.max(1, Math.ceil((d.getTime() - Date.now()) / 86400000));
    return { validDays: computedDays, validUntil: d.toISOString() };
  }

  if (rawDays !== null) {
    const days = Math.floor(rawDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      return { error: "Valid days must be between 1 and 3650 (or choose Valid Anytime)" };
    }
    const end = new Date();
    end.setDate(end.getDate() + days);
    end.setHours(23, 59, 59, 999);
    return { validDays: days, validUntil: end.toISOString() };
  }

  return { validDays: null, validUntil: null };
}

function validatePromoPayload(body) {
  const code = normalizePromoCode(body.code);
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
    return { error: "Offer code must be 3–24 letters, digits, '-' or '_'" };
  }
  const discountPercent = Math.floor(Number(body.discountPercent));
  if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 90) {
    return { error: "Offer percentage must be between 1 and 90" };
  }
  const scope =
    body.scope === "customer" ? "customer" : body.scope === "new_user" ? "new_user" : "threshold";
  const title = String(body.title || "").trim().slice(0, 120);
  const active = body.active !== undefined ? Boolean(body.active) : true;

  const validity = parseOfferValidity(body);
  if (validity.error) return { error: validity.error };

  if (scope === "customer") {
    const customerId = body.customerId ? Number(body.customerId) : null;
    const customerEmail = String(body.customerEmail || "").trim().toLowerCase();
    if (!customerId && !customerEmail) {
      return { error: "Please select a customer for this personal offer code" };
    }
    return {
      code,
      title: title || `Exclusive ${discountPercent}% OFF`,
      discountPercent,
      scope: "customer",
      customerId: Number.isFinite(customerId) ? customerId : null,
      customerEmail,
      minProductsQty: 0,
      minPurchaseAmount: 0,
      validDays: validity.validDays,
      validUntil: validity.validUntil,
      active
    };
  }

  if (scope === "new_user") {
    return {
      code,
      title: title || `New User Welcome ${discountPercent}% OFF`,
      discountPercent,
      scope: "new_user",
      customerId: null,
      customerEmail: "",
      minProductsQty: 0,
      minPurchaseAmount: 0,
      validDays: validity.validDays,
      validUntil: validity.validUntil,
      active
    };
  }

  const minProductsQty = Math.max(0, Math.floor(Number(body.minProductsQty) || 0));
  const minPurchaseAmount = Math.max(0, Math.floor(Number(body.minPurchaseAmount) || 0));
  if (minProductsQty > 100000 || minPurchaseAmount > 10000000) {
    return { error: "Purchase threshold values are out of range" };
  }

  return {
    code,
    title:
      title ||
      (minProductsQty > 0 || minPurchaseAmount > 0
        ? `Milestone ${discountPercent}% OFF`
        : `${discountPercent}% OFF Offer`),
    discountPercent,
    scope: "threshold",
    customerId: null,
    customerEmail: "",
    minProductsQty,
    minPurchaseAmount,
    validDays: validity.validDays,
    validUntil: validity.validUntil,
    active
  };
}

async function resolveTargetCustomer(parsed) {
  if (parsed.scope !== "customer") {
    return { customerId: null, customerEmail: "", customerName: "" };
  }
  let res;
  if (parsed.customerId) {
    res = await query(
      "SELECT id, name, email FROM users WHERE id = $1 AND role = 'customer' LIMIT 1",
      [parsed.customerId]
    );
  } else {
    res = await query(
      "SELECT id, name, email FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1",
      [parsed.customerEmail]
    );
  }
  const u = res.rows[0];
  if (!u) return null;
  return {
    customerId: u.id,
    customerEmail: String(u.email || "").toLowerCase(),
    customerName: u.name || ""
  };
}

// Public storefront endpoint: only active up-to-date or anytime New User offers (hidden for returning buyers).
publicRouter.get("/new-user", optionalAuth, async (req, res) => {
  try {
    let eligible = true;
    if (req.user && req.user.role === "customer") {
      const stats = await getCustomerPurchaseStats({
        userId: req.user.sub,
        userEmail: req.user.email
      });
      eligible = Number(stats.pastOrdersCount || 0) === 0;
    }
    const offers = eligible ? await getPublicNewUserOffers(query) : [];
    res.json({ eligible, offers });
  } catch (err) {
    res.status(500).json({ error: "Failed to load new user offers" });
  }
});

// Customer: fetch ONLY unlocked personal/milestone/new-user offer codes + redacted progress hints
publicRouter.get("/my", requireCustomer, async (req, res) => {
  try {
    const status = await listCustomerOfferStatus({
      userId: req.user.sub,
      userEmail: req.user.email
    });
    res.json({
      stats: status.stats,
      eligibleOffers: status.eligibleOffers,
      lockedOffers: status.lockedOffers
    });
  } catch (err) {
    console.error("[offers/my] failed", err);
    res.status(500).json({ error: "Failed to load your offers" });
  }
});

// Admin: list all promo offer rules
adminRouter.get("/", readAccess, async (_req, res) => {
  try {
    const result = await query(
      "SELECT * FROM promo_offers ORDER BY (scope = 'new_user') DESC, (scope = 'customer') DESC, created_at DESC, id DESC"
    );
    res.json(result.rows.map(mapPromoOffer));
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch offer rules" });
  }
});

// Admin: create customer-specific, new-user, or threshold offer code
adminRouter.post("/", writeAccess, async (req, res) => {
  try {
    const parsed = validatePromoPayload(req.body || {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const cust = await resolveTargetCustomer(parsed);
    if (cust === null) {
      return res.status(400).json({ error: "Selected customer account was not found" });
    }

    const inserted = await query(
      `INSERT INTO promo_offers (
         code, title, discount_percent, scope, customer_id, customer_email, customer_name,
         min_products_qty, min_purchase_amount, valid_days, valid_until, active
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        parsed.code,
        parsed.title,
        parsed.discountPercent,
        parsed.scope,
        cust.customerId,
        cust.customerEmail,
        cust.customerName,
        parsed.minProductsQty,
        parsed.minPurchaseAmount,
        parsed.validDays,
        parsed.validUntil,
        parsed.active
      ]
    );
    invalidateStorefrontCache();
    return res.status(201).json(mapPromoOffer(inserted.rows[0]));
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An offer with this code already exists" });
    }
    return res.status(500).json({ error: "Failed to create offer code" });
  }
});

// Admin: update offer rule or toggle active
adminRouter.put("/:id", writeAccess, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: "Offer not found" });

    const existing = await query("SELECT * FROM promo_offers WHERE id = $1 LIMIT 1", [id]);
    const cur = existing.rows[0];
    if (!cur) return res.status(404).json({ error: "Offer not found" });

    const body = req.body || {};
    const merged = {
      code: body.code !== undefined ? body.code : cur.code,
      title: body.title !== undefined ? body.title : cur.title,
      discountPercent: body.discountPercent !== undefined ? body.discountPercent : cur.discount_percent,
      scope: body.scope !== undefined ? body.scope : cur.scope,
      customerId: body.customerId !== undefined ? body.customerId : cur.customer_id,
      customerEmail: body.customerEmail !== undefined ? body.customerEmail : cur.customer_email,
      minProductsQty: body.minProductsQty !== undefined ? body.minProductsQty : cur.min_products_qty,
      minPurchaseAmount: body.minPurchaseAmount !== undefined ? body.minPurchaseAmount : cur.min_purchase_amount,
      validAnytime: body.validAnytime,
      validDays: body.validDays !== undefined ? body.validDays : cur.valid_days,
      validUntil: body.validUntil !== undefined ? body.validUntil : cur.valid_until,
      active: body.active !== undefined ? body.active : cur.active
    };

    const parsed = validatePromoPayload(merged);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const cust = await resolveTargetCustomer(parsed);
    if (cust === null) {
      return res.status(400).json({ error: "Selected customer account was not found" });
    }

    const updated = await query(
      `UPDATE promo_offers
       SET code=$1, title=$2, discount_percent=$3, scope=$4,
           customer_id=$5, customer_email=$6, customer_name=$7,
           min_products_qty=$8, min_purchase_amount=$9,
           valid_days=$10, valid_until=$11, active=$12, updated_at=NOW()
       WHERE id=$13
       RETURNING *`,
      [
        parsed.code,
        parsed.title,
        parsed.discountPercent,
        parsed.scope,
        cust.customerId,
        cust.customerEmail,
        cust.customerName,
        parsed.minProductsQty,
        parsed.minPurchaseAmount,
        parsed.validDays,
        parsed.validUntil,
        parsed.active,
        id
      ]
    );
    invalidateStorefrontCache();
    return res.json(mapPromoOffer(updated.rows[0]));
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An offer with this code already exists" });
    }
    return res.status(500).json({ error: "Failed to update offer" });
  }
});

adminRouter.delete("/:id", deleteAccess, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: "Offer not found" });
    const del = await query("DELETE FROM promo_offers WHERE id = $1 RETURNING id", [id]);
    if (!del.rows.length) return res.status(404).json({ error: "Offer not found" });
    invalidateStorefrontCache();
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return res.status(500).json({ error: "Failed to delete offer" });
  }
});

module.exports = { publicRouter, adminRouter };
