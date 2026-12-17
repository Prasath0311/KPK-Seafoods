const express = require("express");
const crypto = require("crypto");
const { rateLimit } = require("express-rate-limit");
const { query, withTransaction } = require("../config/db");
const { quoteCart, phoneDigits } = require("../services/pricing");
const { getGateway, ONLINE_METHODS } = require("../services/payments");
const { mapOrder } = require("../models/mappers");
const {
  optionalAuth,
  requireCustomer,
  requirePermission,
  requireAnyPermission
} = require("../middleware/auth");
const { doesOrderBelongToCustomer, getOrdersForCustomerRow } = require("../utils/customerOrders");
const { invalidateStorefrontCache } = require("../utils/storefrontCache");

const router = express.Router();

const limitsOff = () => process.env.DISABLE_RATE_LIMITS === "true" && process.env.NODE_ENV !== "production";
const orderLimiter = rateLimit({
  skip: limitsOff,
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many order attempts. Please try again shortly." }
});

const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateOrderId() {
  let out = "";
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return `KPK-${out}`;
}

router.get(
  "/",
  requireAnyPermission([["orders", "read"], ["dashboard", "read"], ["customers", "read"]]),
  async (_req, res) => {
  try {
    const result = await query("SELECT * FROM orders ORDER BY created_at DESC");
    res.json(result.rows.map(mapOrder));
  } catch (err) {
    res.status(500).json({ error: "Failed to load orders" });
  }
});

router.get("/my", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(404).json({ error: "User not found" });

    const uRes = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [userId]);
    const user = uRes.rows[0];
    if (!user) return res.status(404).json({ error: "User not found" });

    const rows = await getOrdersForCustomerRow(user);
    res.json(rows.map(mapOrder));
  } catch (err) {
    res.status(500).json({ error: "Failed to load your orders", details: err.message });
  }
});

router.get("/my/:orderId", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    const uRes = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [userId]);
    const user = uRes.rows[0];
    if (!user) return res.status(404).json({ error: "User not found" });

    const cleanId = String(req.params.orderId || "").trim().toUpperCase();
    const oRes = await query("SELECT * FROM orders WHERE id = $1 LIMIT 1", [cleanId]);
    const orderRow = oRes.rows[0];
    if (!orderRow) return res.status(404).json({ error: "Order ID not found" });

    if (!doesOrderBelongToCustomer(orderRow, user)) {
      return res.status(403).json({ error: "Access denied: this order belongs to another customer" });
    }
    res.json(mapOrder(orderRow));
  } catch (err) {
    res.status(500).json({ error: "Failed to load order details" });
  }
});

router.get("/track/:orderId", optionalAuth, async (req, res) => {
  try {
    const cleanId = String(req.params.orderId || "").trim().toUpperCase();
    const result = await query("SELECT * FROM orders WHERE id = $1 LIMIT 1", [cleanId]);
    const orderRow = result.rows[0];
    if (!orderRow) return res.status(404).json({ error: "Order ID not found" });

    if (req.user && req.user.role === "customer") {
      const uRes = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [
        Number(req.user.sub)
      ]);
      const customerRow = uRes.rows[0];
      if (!customerRow || !doesOrderBelongToCustomer(orderRow, customerRow)) {
        return res.status(403).json({ error: "Access denied: this order belongs to another customer" });
      }
    }
    res.json(mapOrder(orderRow));
  } catch (err) {
    res.status(500).json({ error: "Failed to look up order" });
  }
});

router.post("/", orderLimiter, requireCustomer, async (req, res) => {
  try {
    const { customer, phone, address, pincode, slot, items, method, promoCode, visitorId, notify, messageToken } =
      req.body || {};
    const cleanName = String(customer || "").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanAddress = String(address || "").trim();
    const cleanPin = String(pincode || "").trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: "Please enter your full name" });
    }
    if (phoneDigits(cleanPhone).length < 10 || phoneDigits(cleanPhone).length > 13) {
      return res.status(400).json({ error: "Please enter a valid 10-digit mobile number" });
    }
    if (cleanAddress.length < 8 || cleanAddress.length > 300) {
      return res.status(400).json({ error: "Please enter a complete delivery address" });
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      return res.status(400).json({ error: "Please enter a valid 6-digit pincode" });
    }

    const cleanMethod = String(method || "COD").toUpperCase();
    if (cleanMethod !== "COD" && !ONLINE_METHODS.includes(cleanMethod)) {
      return res.status(400).json({ error: "Unsupported payment method" });
    }
    if (ONLINE_METHODS.includes(cleanMethod) && !getGateway()) {
      return res.status(400).json({ error: "Online payment is not available yet. Please choose Cash on Delivery." });
    }

    const parsedUserId =
      req.user && req.user.role === "customer" && Number.isFinite(Number(req.user.sub))
        ? Number(req.user.sub)
        : null;
    const userEmail =
      req.user && req.user.role === "customer" && req.user.email
        ? String(req.user.email).toLowerCase()
        : "";
    const fullAddress = cleanAddress.includes(cleanPin) ? cleanAddress : `${cleanAddress} - ${cleanPin}`;

    const result = await withTransaction(async (c) => {
      const exec = (text, params) => c.query(text, params);
      const quote = await quoteCart(
        { items, pincode: cleanPin, promoCode, userId: parsedUserId, userEmail },
        { exec, lock: true }
      );
      if (!quote.ok) return { quote };

      for (const [pid, qty] of quote.lines.reduce((m, l) => m.set(l.id, (m.get(l.id) || 0) + l.qty), new Map())) {
        await c.query(
          "UPDATE products SET stock_qty = stock_qty - $1, updated_at = NOW() WHERE id = $2 AND stock_qty IS NOT NULL",
          [qty, pid]
        );
      }

      let created = null;
      for (let attempt = 0; attempt < 5 && !created; attempt++) {
        await c.query("SAVEPOINT order_ins");
        try {
          created = await c.query(
            `INSERT INTO orders (
               id, customer, phone, address, pincode, slot, promo_code,
               discount, delivery_fee, items, total, method, status,
               created_at_label, user_id, user_email, payment_status
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,'Pending',$13,$14,$15,$16)
             RETURNING *`,
            [
              generateOrderId(),
              cleanName,
              cleanPhone,
              fullAddress,
              cleanPin,
              String(slot || "Express 90-Min Chilled Delivery").slice(0, 100),
              quote.promoCode,
              quote.discount,
              quote.deliveryFee,
              JSON.stringify(quote.lines.map(({ lineTotal, ...l }) => l)),
              quote.total,
              cleanMethod,
              new Date().toISOString(),
              parsedUserId,
              userEmail,
              cleanMethod === "COD" ? "cod" : "unpaid"
            ]
          );
          await c.query("RELEASE SAVEPOINT order_ins");
        } catch (e) {
          await c.query("ROLLBACK TO SAVEPOINT order_ins");
          if (e.code !== "23505") throw e;
        }
      }
      if (!created) throw new Error("order id generation failed");
      await c.query(
        "INSERT INTO order_status_history (order_id, status, note, actor) VALUES ($1,'Pending','Order placed','customer')",
        [created.rows[0].id]
      );
      if (parsedUserId) {
        await c.query(
          `INSERT INTO user_carts (user_id, items, updated_at)
           VALUES ($1, '[]'::jsonb, NOW())
           ON CONFLICT (user_id) DO UPDATE SET items = '[]'::jsonb, updated_at = NOW()`,
          [parsedUserId]
        );
      }
      return { order: created.rows[0] };
    });

    if (result.quote) {
      const first = result.quote.errors[0];
      const status = ["UNAVAILABLE", "OUT_OF_STOCK"].includes(first.code) ? 409 : 400;
      return res.status(status).json({ error: first.message, code: first.code, errors: result.quote.errors });
    }

    invalidateStorefrontCache();
    require("../services/intel")
      .onOrderPlaced({ order: result.order, visitorId, userId: parsedUserId })
      .catch((e) => console.error("[intel] onOrderPlaced", e.message));
    const auto = require("../services/automation");
    auto
      .onOrderPlaced(result.order, notify && typeof notify === "object" ? notify : {})
      .catch((e) => console.error("[comms] onOrderPlaced", e.message));
    auto.recordConversion(messageToken, result.order.id).catch(() => {});

    return res.status(201).json(mapOrder(result.order));
  } catch (err) {
    return res.status(500).json({ error: "Failed to place order", details: err.message });
  }
});

router.patch("/:id/status", requirePermission("orders", "edit"), async (req, res) => {
  try {
    const { status, note } = req.body || {};
    const valid = ["Pending", "Packed on Ice", "Out for Delivery", "Delivered", "Cancelled"];
    if (!valid.includes(status)) {
      return res.status(400).json({ error: "Invalid order status" });
    }
    const out = await withTransaction(async (c) => {
      const cur = (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [req.params.id])).rows[0];
      if (!cur) return { code: 404 };
      if (cur.status === "Cancelled") return { code: 409, error: "Cancelled orders cannot be changed" };
      if (cur.status === status) return { order: cur, unchanged: true };
      if (status === "Cancelled") {
        if (cur.status === "Delivered") return { code: 409, error: "Delivered orders cannot be cancelled" };
        for (const it of Array.isArray(cur.items) ? cur.items : []) {
          await c.query("UPDATE products SET stock_qty = stock_qty + $1 WHERE id = $2 AND stock_qty IS NOT NULL", [
            Number(it.qty) || 0,
            it.id
          ]);
        }
      }
      const updated = (
        await c.query("UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *", [status, cur.id])
      ).rows[0];
      await c.query("INSERT INTO order_status_history (order_id, status, note, actor) VALUES ($1,$2,$3,$4)", [
        cur.id,
        status,
        String(note || "").slice(0, 200),
        String((req.adminContext && req.adminContext.email) || "admin")
      ]);
      return { order: updated };
    });

    if (out.code === 404) return res.status(404).json({ error: "Order not found" });
    if (out.code) return res.status(out.code).json({ error: out.error });
    if (status === "Cancelled" && !out.unchanged) invalidateStorefrontCache();
    if (!out.unchanged) {
      require("../services/automation")
        .onOrderStatus(out.order, status)
        .catch((e) => console.error("[comms] onOrderStatus", e.message));
    }
    return res.json(mapOrder(out.order));
  } catch (err) {
    return res.status(500).json({ error: "Failed to update order status" });
  }
});

router.get("/:id/history", requirePermission("orders", "read"), async (req, res) => {
  try {
    const r = await query("SELECT status, note, actor, created_at FROM order_status_history WHERE order_id = $1 ORDER BY id", [
      req.params.id
    ]);
    res.json(r.rows);
  } catch (_) {
    res.status(500).json({ error: "Failed to load history" });
  }
});

router.delete("/:id", requirePermission("orders", "delete"), async (req, res) => {
  try {
    const deleted = await query("DELETE FROM orders WHERE id = $1 RETURNING id", [req.params.id]);
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Order not found" });
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete order" });
  }
});

module.exports = router;
