// Single source of truth for cart pricing, product offers, customer promo eligibility, and delivery rules.
// Used by POST /api/cart/quote, GET /api/offers/my, and POST /api/orders so pricing never disagrees.
const { query: defaultQuery } = require("../config/db");
const { clampOfferPercent, computeOfferPrice } = require("../models/mappers");

const MAX_LINES = 30;
const MAX_QTY = 50;
const STANDARD_FEE = 40;

const phoneDigits = (p) => String(p || "").replace(/\D+/g, "");

function fail(code, message, extra = {}) {
  return { code, message, ...extra };
}

function getEffectiveUnitPrice(basePrice, offerPercent) {
  return computeOfferPrice(basePrice, offerPercent);
}

async function getCustomerPurchaseStats(
  { userId = null, userEmail = "", currentQty = 0, currentSubtotal = 0 },
  exec = defaultQuery
) {
  const parsedId = userId !== null && userId !== undefined && Number.isFinite(Number(userId)) ? Number(userId) : null;
  const cleanEmail = String(userEmail || "").trim().toLowerCase();

  let pastOrdersCount = 0;
  let pastProductsQty = 0;
  let pastPurchaseAmount = 0;

  if (parsedId || cleanEmail) {
    const res = await exec(
      `SELECT items, total
       FROM orders
       WHERE COALESCE(status, '') NOT IN ('Cancelled', 'Rejected')
         AND (
           ($1::int IS NOT NULL AND user_id = $1::int)
           OR ($2::text <> '' AND LOWER(user_email) = $2::text)
         )`,
      [parsedId, cleanEmail]
    );
    for (const row of res.rows) {
      pastOrdersCount += 1;
      pastPurchaseAmount += Number(row.total) || 0;
      const orderItems = Array.isArray(row.items) ? row.items : [];
      for (const it of orderItems) {
        pastProductsQty += Math.max(0, Math.floor(Number(it && it.qty) || 0));
      }
    }
  }

  return {
    userId: parsedId,
    userEmail: cleanEmail,
    pastOrdersCount,
    pastProductsQty,
    pastPurchaseAmount,
    totalProductsQty: pastProductsQty + Math.max(0, Math.floor(Number(currentQty) || 0)),
    totalPurchaseAmount: pastPurchaseAmount + Math.max(0, Math.floor(Number(currentSubtotal) || 0))
  };
}

function matchesCustomerOffer(offer, stats) {
  const targetId = offer.customer_id !== null && offer.customer_id !== undefined ? Number(offer.customer_id) : null;
  const targetEmail = String(offer.customer_email || "").trim().toLowerCase();
  if (!stats.userId && !stats.userEmail) return false;
  if (targetId && stats.userId && targetId === stats.userId) return true;
  if (targetEmail && stats.userEmail && targetEmail === stats.userEmail) return true;
  return false;
}

function evaluateThresholdOffer(offer, stats) {
  const minQty = Math.max(0, Number(offer.min_products_qty) || 0);
  const minAmt = Math.max(0, Number(offer.min_purchase_amount) || 0);
  if (minQty === 0 && minAmt === 0) {
    return { eligible: true, neededQty: 0, neededAmount: 0, minProductsQty: 0, minPurchaseAmount: 0, hint: "" };
  }
  const qtyOk = minQty > 0 && stats.totalProductsQty >= minQty;
  const amtOk = minAmt > 0 && stats.totalPurchaseAmount >= minAmt;
  const eligible = qtyOk || amtOk;
  const neededQty = minQty > 0 ? Math.max(0, minQty - stats.totalProductsQty) : 0;
  const neededAmount = minAmt > 0 ? Math.max(0, minAmt - stats.totalPurchaseAmount) : 0;

  let hint = "";
  if (!eligible) {
    const parts = [];
    if (neededQty > 0) parts.push(`${neededQty} more item${neededQty > 1 ? "s" : ""}`);
    if (neededAmount > 0) parts.push(`₹${neededAmount} more`);
    hint = `Buy ${parts.join(" or ")} to unlock a ${offer.discount_percent}% OFF offer code!`;
  }
  return { eligible, neededQty, neededAmount, minProductsQty: minQty, minPurchaseAmount: minAmt, hint };
}

function isOfferValidNow(offer, nowMs = Date.now()) {
  if (!offer || offer.active === false) return false;
  if (!offer.valid_until) return true; // valid anytime
  const exp = new Date(offer.valid_until).getTime();
  return Number.isFinite(exp) && exp >= nowMs;
}

function isNewUserStats(stats) {
  return !stats || Number(stats.pastOrdersCount || 0) === 0;
}

async function listCustomerOfferStatus(
  { userId = null, userEmail = "", currentQty = 0, currentSubtotal = 0 },
  exec = defaultQuery
) {
  const stats = await getCustomerPurchaseStats({ userId, userEmail, currentQty, currentSubtotal }, exec);
  const rows = (
    await exec(
      "SELECT * FROM promo_offers WHERE active = TRUE ORDER BY (scope = 'customer') DESC, (scope = 'new_user') DESC, discount_percent DESC, created_at DESC"
    )
  ).rows;

  const nowMs = Date.now();
  const eligibleOffers = [];
  const lockedOffers = [];

  for (const r of rows) {
    if (!isOfferValidNow(r, nowMs)) continue;

    if (r.scope === "new_user") {
      if (isNewUserStats(stats)) {
        eligibleOffers.push({
          id: String(r.id),
          code: String(r.code || "").toUpperCase(),
          title: r.title || `New User Welcome ${r.discount_percent}% OFF`,
          discountPercent: Number(r.discount_percent) || 0,
          scope: "new_user",
          validUntil: r.valid_until ? new Date(r.valid_until).toISOString() : null,
          validDays: r.valid_days !== null && r.valid_days !== undefined ? Number(r.valid_days) : null
        });
      }
      continue;
    }

    if (r.scope === "customer") {
      if (matchesCustomerOffer(r, stats)) {
        eligibleOffers.push({
          id: String(r.id),
          code: String(r.code || "").toUpperCase(),
          title: r.title || `Exclusive ${r.discount_percent}% OFF`,
          discountPercent: Number(r.discount_percent) || 0,
          scope: "customer",
          validUntil: r.valid_until ? new Date(r.valid_until).toISOString() : null
        });
      }
      continue;
    }

    const th = evaluateThresholdOffer(r, stats);
    if (th.eligible) {
      eligibleOffers.push({
        id: String(r.id),
        code: String(r.code || "").toUpperCase(),
        title:
          r.title ||
          (th.minProductsQty > 0 || th.minPurchaseAmount > 0
            ? `Unlocked ${r.discount_percent}% OFF Reward`
            : `${r.discount_percent}% OFF Offer`),
        discountPercent: Number(r.discount_percent) || 0,
        scope: "threshold",
        minProductsQty: th.minProductsQty,
        minPurchaseAmount: th.minPurchaseAmount,
        validUntil: r.valid_until ? new Date(r.valid_until).toISOString() : null
      });
    } else {
      // Secret code is NOT exposed in locked hints — only show how many more items/amount unlock an offer code.
      lockedOffers.push({
        id: String(r.id),
        title: r.title || `${r.discount_percent}% OFF Milestone Offer`,
        discountPercent: Number(r.discount_percent) || 0,
        minProductsQty: th.minProductsQty,
        minPurchaseAmount: th.minPurchaseAmount,
        neededQty: th.neededQty,
        neededAmount: th.neededAmount,
        hint: th.hint
      });
    }
  }

  return { stats, eligibleOffers, lockedOffers, rawRows: rows };
}

async function getPublicNewUserOffers(exec = defaultQuery) {
  const rows = (
    await exec(
      `SELECT *
       FROM promo_offers
       WHERE scope = 'new_user'
         AND active = TRUE
         AND (valid_until IS NULL OR valid_until >= NOW())
       ORDER BY discount_percent DESC, created_at DESC`
    )
  ).rows;
  return rows.map((r) => ({
    id: String(r.id),
    code: String(r.code || "").toUpperCase(),
    title: r.title || `New User Welcome ${r.discount_percent}% OFF`,
    discountPercent: Number(r.discount_percent) || 0,
    scope: "new_user",
    validUntil: r.valid_until ? new Date(r.valid_until).toISOString() : null,
    validDays: r.valid_days !== null && r.valid_days !== undefined ? Number(r.valid_days) : null
  }));
}

/**
 * @param {{items:any[], pincode?:string, promoCode?:string, userId?:number|string|null, userEmail?:string}} input
 * @param {{exec?:Function, lock?:boolean}} opts exec(text, params) runs queries (a transaction client when lock=true)
 */
async function quoteCart(input, opts = {}) {
  const exec = opts.exec || defaultQuery;
  const errors = [];
  const { items, pincode, promoCode, userId = null, userEmail = "" } = input || {};

  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) {
    return { ok: false, errors: [fail("CART_INVALID", "Your cart is empty or too large")] };
  }

  const merged = new Map();
  for (const item of items) {
    const id = String((item && item.id) || "");
    const qty = Math.floor(Number(item && item.qty));
    if (!id || !Number.isFinite(qty) || qty < 1 || qty > MAX_QTY) {
      return { ok: false, errors: [fail("QTY_INVALID", "Invalid item quantity in cart")] };
    }
    const key = `${id}::${(item && item.cut) || ""}`;
    const prev = merged.get(key);
    merged.set(key, { id, qty: (prev ? prev.qty : 0) + qty, cut: item.cut });
  }

  const ids = [...new Set([...merged.values()].map((l) => l.id))];
  const rows = (
    await exec(`SELECT * FROM products WHERE id = ANY($1::text[]) ${opts.lock ? "ORDER BY id FOR UPDATE" : ""}`, [ids])
  ).rows;
  const prodMap = new Map(rows.map((p) => [p.id, p]));

  const demand = new Map();
  for (const l of merged.values()) demand.set(l.id, (demand.get(l.id) || 0) + l.qty);

  const lines = [];
  let subtotal = 0;
  let productSavings = 0;
  let totalCartQty = 0;

  for (const l of merged.values()) {
    const p = prodMap.get(l.id);
    if (!p || p.status !== "active") {
      errors.push(fail("UNAVAILABLE", "An item in your cart is no longer available", { productId: l.id }));
      continue;
    }
    if (p.stock_qty !== null && p.stock_qty !== undefined && demand.get(l.id) > p.stock_qty) {
      errors.push(
        fail("OUT_OF_STOCK", p.stock_qty > 0 ? `Only ${p.stock_qty} left of ${p.name}` : `${p.name} is sold out`, {
          productId: l.id,
          available: p.stock_qty
        })
      );
      continue;
    }
    const cuts = Array.isArray(p.cuts) && p.cuts.length ? p.cuts : ["Cleaned & Ready"];
    const cut = l.cut ? String(l.cut) : cuts[0];
    if (!cuts.includes(cut)) {
      errors.push(fail("CUT_INVALID", `Selected cut is not available for ${p.name}`, { productId: l.id }));
      continue;
    }

    const basePrice = Number(p.price);
    const offerPercent = clampOfferPercent(p.offer_percent);
    const effectivePrice = getEffectiveUnitPrice(basePrice, offerPercent);
    const lineTotal = effectivePrice * l.qty;
    subtotal += lineTotal;
    productSavings += Math.max(0, basePrice - effectivePrice) * l.qty;
    totalCartQty += l.qty;

    lines.push({
      id: p.id,
      name: p.name,
      qty: l.qty,
      price: effectivePrice,
      originalPrice: basePrice,
      offerPercent,
      unit: p.unit,
      cut,
      lineTotal
    });
  }

  const offerState = await listCustomerOfferStatus(
    { userId, userEmail, currentQty: totalCartQty, currentSubtotal: subtotal },
    exec
  );

  const code = String(promoCode || "").trim().toUpperCase();
  let appliedPromo = null;

  if (code) {
    const matched = offerState.rawRows.find((r) => String(r.code || "").toUpperCase() === code);
    if (!matched) {
      const hasLocked = offerState.lockedOffers.length > 0;
      errors.push(
        fail(
          "PROMO_INVALID",
          hasLocked ? `Invalid promo code. ${offerState.lockedOffers[0].hint}` : "Promo code is not valid",
          { promoCode: code }
        )
      );
    } else if (!isOfferValidNow(matched)) {
      errors.push(fail("PROMO_INVALID", "This offer code has expired.", { promoCode: code, reason: "expired" }));
    } else if (matched.scope === "new_user") {
      if (!isNewUserStats(offerState.stats)) {
        errors.push(
          fail(
            "PROMO_INVALID",
            "This offer code is exclusive to new users on their first order.",
            { promoCode: code, reason: "new_user_only" }
          )
        );
      } else {
        appliedPromo = matched;
      }
    } else if (matched.scope === "customer") {
      if (!matchesCustomerOffer(matched, offerState.stats)) {
        errors.push(
          fail(
            "PROMO_INVALID",
            "This offer code is exclusive to selected customers — buy more items to unlock offer codes!",
            { promoCode: code, reason: "customer_exclusive" }
          )
        );
      } else {
        appliedPromo = matched;
      }
    } else {
      const th = evaluateThresholdOffer(matched, offerState.stats);
      if (!th.eligible) {
        errors.push(
          fail("PROMO_INVALID", th.hint || "Buy more items to unlock this offer code!", {
            promoCode: code,
            reason: "threshold_not_met",
            neededQty: th.neededQty,
            neededAmount: th.neededAmount
          })
        );
      } else {
        appliedPromo = matched;
      }
    }
  }

  const discountPercent = appliedPromo ? Number(appliedPromo.discount_percent) || 0 : 0;
  const discount = appliedPromo ? Math.round((subtotal * discountPercent) / 100) : 0;
  const afterDisc = subtotal - discount;

  const brand = (await exec("SELECT free_delivery_min FROM brand_settings WHERE key='default' LIMIT 1")).rows[0];
  const freeMin = Number((brand && brand.free_delivery_min) || 499);

  let deliveryFee = afterDisc >= freeMin ? 0 : STANDARD_FEE;
  let deliverable = true;
  let area = null;
  const cleanPin = String(pincode || "").trim();
  if (cleanPin) {
    const activeCount = (await exec("SELECT COUNT(*)::int AS n FROM delivery_areas WHERE active")).rows[0].n;
    if (activeCount > 0) {
      const row = (await exec("SELECT * FROM delivery_areas WHERE pincode = $1 AND active", [cleanPin])).rows[0];
      if (!row) {
        deliverable = false;
        errors.push(fail("PINCODE_OUT_OF_AREA", `Delivery is not yet available for pincode ${cleanPin}`, { pincode: cleanPin }));
      } else {
        area = { pincode: row.pincode, areaName: row.area_name, city: row.city, minOrder: row.min_order };
        if (row.min_order && subtotal < row.min_order) {
          errors.push(
            fail("MIN_ORDER", `Minimum order for ${row.area_name || cleanPin} is ₹${row.min_order}`, { minOrder: row.min_order })
          );
        }
        if (afterDisc < freeMin && row.delivery_fee !== null && row.delivery_fee !== undefined) {
          deliveryFee = Number(row.delivery_fee);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    lines,
    subtotal,
    productSavings,
    discount,
    discountPercent,
    promoCode: appliedPromo ? code : "",
    deliveryFee,
    total: afterDisc + deliveryFee,
    freeDeliveryMin: freeMin,
    deliverable,
    area,
    eligibleOffers: offerState.eligibleOffers,
    lockedOffers: offerState.lockedOffers,
    customerStats: offerState.stats
  };
}

module.exports = {
  STANDARD_FEE,
  phoneDigits,
  quoteCart,
  getEffectiveUnitPrice,
  getCustomerPurchaseStats,
  listCustomerOfferStatus,
  getPublicNewUserOffers,
  isOfferValidNow
};
