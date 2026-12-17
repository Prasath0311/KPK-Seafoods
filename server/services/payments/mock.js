// Sandbox gateway. It simulates the provider side only: state lives in payments.provider_status.
// Real gateways implement the same interface: createPayment, fetchStatus, parseWebhook, refund.
const crypto = require("crypto");
const { query } = require("../../config/db");

module.exports = {
  name: "mock",
  sandbox: true,
  async createPayment({ order }) {
    return { providerRef: `mock_${crypto.randomBytes(9).toString("hex")}`, amount: order.total, clientPayload: { sandbox: true } };
  },
  // Server-to-server status lookup (a real gateway calls its API here).
  async fetchStatus(providerRef) {
    const r = await query("SELECT provider_status, amount FROM payments WHERE provider = 'mock' AND provider_ref = $1", [providerRef]);
    if (!r.rows[0]) return null;
    return { status: r.rows[0].provider_status, amount: r.rows[0].amount };
  },
  // Test/sandbox only: simulate the customer finishing on the provider's page.
  async simulate(providerRef, outcome) {
    const status = outcome === "success" ? "success" : "failed";
    await query("UPDATE payments SET provider_status = $1 WHERE provider = 'mock' AND provider_ref = $2", [status, providerRef]);
  },
  parseWebhook(rawBody, signature) {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) throw Object.assign(new Error("Webhook secret not configured"), { status: 503 });
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature || ""));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw Object.assign(new Error("Invalid webhook signature"), { status: 401 });
    }
    const evt = JSON.parse(rawBody.toString("utf8"));
    return { providerRef: String(evt.providerRef || ""), status: String(evt.status || "") };
  },
  async refund(providerRef) {
    await query("UPDATE payments SET provider_status = 'refunded' WHERE provider = 'mock' AND provider_ref = $1", [providerRef]);
    return { status: "refunded" };
  }
};
