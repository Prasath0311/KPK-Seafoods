const express = require("express");
const { query } = require("../config/db");
const { mapOrder } = require("../models/mappers");
const {
  optionalAuth,
  requireCustomer,
  requirePermission,
  requireAnyPermission
} = require("../middleware/auth");
const { doesOrderBelongToCustomer, getOrdersForCustomerRow } = require("../utils/customerOrders");

const router = express.Router();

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

router.post("/", optionalAuth, async (req, res) => {
  try {
    const { customer, phone, address, pincode, slot, items, method, promoCode } = req.body || {};
    if (!customer || !phone || !address || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: "Customer details and cart items are required" });
    }

    const itemIds = items.map((i) => String(i.id));
    const dbProds = await query("SELECT * FROM products WHERE id = ANY($1::text[])", [itemIds]);
    const prodMap = new Map(dbProds.rows.map((p) => [p.id, p]));

    let subtotal = 0;
    const verifiedItems = [];

    for (const item of items) {
      const prod = prodMap.get(item.id);
      if (!prod) continue;
      const qty = Math.max(1, Math.floor(Number(item.qty) || 1));
      const price = Number(prod.price);
      subtotal += price * qty;
      const cuts = Array.isArray(prod.cuts) ? prod.cuts : ["Cleaned & Ready"];
      verifiedItems.push({
        id: prod.id,
        name: prod.name,
        qty,
        price,
        cut: item.cut || cuts[0] || "Cleaned & Ready"
      });
    }

    if (!verifiedItems.length) {
      return res.status(400).json({ error: "No valid products in order" });
    }

    const cleanCode = String(promoCode || "").trim().toUpperCase();
    const discountRate = cleanCode === "FRESH10" ? 0.1 : 0;
    const discount = Math.round(subtotal * discountRate);
    const afterDisc = subtotal - discount;

    const brandRes = await query("SELECT free_delivery_min FROM brand_settings WHERE key = 'default' LIMIT 1");
    const freeMin = Number((brandRes.rows[0] && brandRes.rows[0].free_delivery_min) || 499);
    const deliveryFee = afterDisc >= freeMin ? 0 : 40;
    const total = afterDisc + deliveryFee;

    const orderId = "KPK-" + Math.floor(100000 + Math.random() * 900000);
    const fullAddress =
      pincode && !String(address).includes(pincode) ? `${address} - ${pincode}` : address;

    const parsedUserId =
      req.user && req.user.role === "customer" && Number.isFinite(Number(req.user.sub))
        ? Number(req.user.sub)
        : null;
    const userEmail =
      req.user && req.user.role === "customer" && req.user.email
        ? String(req.user.email).toLowerCase()
        : "";

    const created = await query(
      `INSERT INTO orders (
         id, customer, phone, address, pincode, slot, promo_code,
         discount, delivery_fee, items, total, method, status,
         created_at_label, user_id, user_email
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,'Pending',$13,$14,$15)
       RETURNING *`,
      [
        orderId,
        String(customer).trim(),
        String(phone).trim(),
        String(fullAddress).trim(),
        String(pincode || "600002").trim(),
        slot || "Express 90-Min Chilled Delivery",
        discount > 0 ? cleanCode : "",
        discount,
        deliveryFee,
        JSON.stringify(verifiedItems),
        total,
        String(method || "UPI").toUpperCase(),
        new Date().toLocaleString(),
        parsedUserId,
        userEmail
      ]
    );

    res.status(201).json(mapOrder(created.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to place order", details: err.message });
  }
});

router.patch("/:id/status", requirePermission("orders", "edit"), async (req, res) => {
  try {
    const { status } = req.body || {};
    const valid = ["Pending", "Packed on Ice", "Out for Delivery", "Delivered"];
    if (!valid.includes(status)) {
      return res.status(400).json({ error: "Invalid order status" });
    }
    const updated = await query(
      `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (!updated.rows[0]) return res.status(404).json({ error: "Order not found" });
    res.json(mapOrder(updated.rows[0]));
  } catch (err) {
    res.status(500).json({ error: "Failed to update order status" });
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
