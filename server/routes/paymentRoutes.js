const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { query, withTransaction } = require("../config/db");
const { optionalAuth, requirePermission } = require("../middleware/auth");
const { getGateway, nextPaymentState, ONLINE_METHODS } = require("../services/payments");
const { phoneDigits } = require("../services/pricing");

const router = express.Router();
const limiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.get("/config", (_req, res) => {
  const gw = getGateway();
  res.json({ provider: gw ? gw.name : "none", sandbox: Boolean(gw && gw.sandbox), onlineEnabled: Boolean(gw) });
});

async function canAccessOrder(req, order) {
  if (req.user && req.user.role === "customer" && order.user_id && Number(req.user.sub) === Number(order.user_id)) return true;
  const given = phoneDigits((req.body || {}).phone).slice(-10);
  return given.length === 10 && given === phoneDigits(order.phone).slice(-10);
}

// Applies a provider status to payment + order, idempotently, inside a transaction.
async function reconcile(paymentId, providerStatus, providerAmount) {
  let paidOrder = null;
  const result = await withTransaction(async (c) => {
    const pay = (await c.query("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [paymentId])).rows[0];
    if (!pay) return null;
    if (providerStatus === "success" && providerAmount !== undefined && Number(providerAmount) !== Number(pay.amount)) {
      throw Object.assign(new Error("Payment amount mismatch"), { status: 409 });
    }
    const order = (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [pay.order_id])).rows[0];
    const nextState = nextPaymentState(order.payment_status, providerStatus);
    await c.query("UPDATE payments SET provider_status = $1, status = $2, updated_at = NOW() WHERE id = $3", [
      providerStatus, nextState, pay.id
    ]);
    if (nextState !== order.payment_status) {
      await c.query("UPDATE orders SET payment_status = $1, updated_at = NOW() WHERE id = $2", [nextState, order.id]);
      await c.query("INSERT INTO order_status_history (order_id, status, note, actor) VALUES ($1,$2,$3,'payment')", [
        order.id, order.status, `Payment ${nextState}`
      ]);
    }
    if (nextState === "paid" && order.payment_status !== "paid") paidOrder = order;
    return { orderId: order.id, paymentStatus: nextState };
  });
  if (paidOrder) require("../services/automation").onPaymentConfirmed(paidOrder).catch((e) => console.error("[comms] onPaymentConfirmed", e.message));
  return result;
}

router.post("/initiate", limiter, optionalAuth, async (req, res) => {
  try {
    const gw = getGateway();
    if (!gw) return res.status(503).json({ error: "Online payments are not available right now" });
    const orderId = String((req.body || {}).orderId || "").trim().toUpperCase();
    const order = (await query("SELECT * FROM orders WHERE id = $1", [orderId])).rows[0];
    if (!order || !(await canAccessOrder(req, order))) return res.status(404).json({ error: "Order not found" });
    if (!ONLINE_METHODS.includes(order.method)) return res.status(400).json({ error: "This order is not an online-payment order" });
    if (order.payment_status === "paid") return res.status(409).json({ error: "Order is already paid" });
    if (order.status === "Cancelled") return res.status(409).json({ error: "Order is cancelled" });

    const created = await gw.createPayment({ order: { id: order.id, total: Number(order.total) } });
    const row = (
      await query(
        `INSERT INTO payments (order_id, provider, provider_ref, amount) VALUES ($1,$2,$3,$4) RETURNING id`,
        [order.id, gw.name, created.providerRef, Number(order.total)]
      )
    ).rows[0];
    res.status(201).json({ paymentId: row.id, provider: gw.name, sandbox: Boolean(gw.sandbox), amount: Number(order.total), clientPayload: created.clientPayload || {} });
  } catch (err) {
    console.error("[payments] initiate failed", err);
    res.status(500).json({ error: "Could not start payment" });
  }
});

// Never trusts the browser: asks the gateway for the real status.
router.post("/:id/verify", limiter, optionalAuth, async (req, res) => {
  try {
    const gw = getGateway();
    if (!gw) return res.status(503).json({ error: "Online payments are not available right now" });
    const pay = (await query("SELECT * FROM payments WHERE id = $1", [Number(req.params.id)])).rows[0];
    const order = pay && (await query("SELECT * FROM orders WHERE id = $1", [pay.order_id])).rows[0];
    if (!pay || !order || !(await canAccessOrder(req, order))) return res.status(404).json({ error: "Payment not found" });
    const remote = await gw.fetchStatus(pay.provider_ref);
    if (!remote) return res.status(502).json({ error: "Payment status unavailable" });
    const out = await reconcile(pay.id, remote.status, remote.amount);
    res.json(out);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : "Could not verify payment" });
  }
});

// Sandbox only: simulate the customer completing/failing payment at the provider.
router.post("/mock/:id/simulate", limiter, optionalAuth, async (req, res) => {
  const gw = getGateway();
  if (!gw || !gw.simulate) return res.status(404).json({ error: "Not found" });
  const pay = (await query("SELECT * FROM payments WHERE id = $1", [Number(req.params.id)])).rows[0];
  const order = pay && (await query("SELECT * FROM orders WHERE id = $1", [pay.order_id])).rows[0];
  if (!pay || !order || !(await canAccessOrder(req, order))) return res.status(404).json({ error: "Payment not found" });
  await gw.simulate(pay.provider_ref, (req.body || {}).outcome === "success" ? "success" : "failed");
  res.json({ ok: true });
});

// Provider -> us. Body must be the raw bytes so the signature can be checked.
router.post("/webhook", express.raw({ type: "*/*", limit: "100kb" }), async (req, res) => {
  try {
    const gw = getGateway();
    if (!gw) return res.status(503).json({ error: "Payments not configured" });
    const evt = gw.parseWebhook(req.body, req.headers["x-signature"]);
    const pay = (await query("SELECT * FROM payments WHERE provider = $1 AND provider_ref = $2", [gw.name, evt.providerRef])).rows[0];
    if (!pay) return res.status(404).json({ error: "Unknown payment" });
    // Re-fetch from the provider rather than trusting the webhook body's claim.
    const remote = await gw.fetchStatus(pay.provider_ref);
    await reconcile(pay.id, remote ? remote.status : evt.status, remote ? remote.amount : undefined);
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.status ? err.message : "Bad webhook" });
  }
});

router.post("/:id/refund", requirePermission("orders", "edit"), async (req, res) => {
  try {
    const gw = getGateway();
    if (!gw) return res.status(503).json({ error: "Payments not configured" });
    const pay = (await query("SELECT * FROM payments WHERE id = $1", [Number(req.params.id)])).rows[0];
    if (!pay || pay.status !== "paid") return res.status(409).json({ error: "Only paid payments can be refunded" });
    await gw.refund(pay.provider_ref);
    const remote = await gw.fetchStatus(pay.provider_ref);
    res.json(await reconcile(pay.id, remote ? remote.status : "refunded"));
  } catch (err) {
    res.status(500).json({ error: "Refund failed" });
  }
});

module.exports = router;
