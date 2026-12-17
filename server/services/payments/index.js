const mock = require("./mock");

// PAYMENT_PROVIDER=mock enables the sandbox gateway. It is refused in production so a live
// store can never mark orders "paid" without real money moving.
function getGateway() {
  const name = String(process.env.PAYMENT_PROVIDER || "").toLowerCase();
  if (name === "mock") {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL) return null;
    return mock;
  }
  // Add real providers here (e.g. razorpay) behind the same interface.
  return null;
}

const ONLINE_METHODS = ["UPI", "CARD", "NETBANKING"];

/** Map provider status -> our order.payment_status. paid is never downgraded by failure. */
function nextPaymentState(current, providerStatus) {
  if (providerStatus === "success") return current === "refunded" ? current : "paid";
  if (providerStatus === "refunded") return current === "paid" ? "refunded" : current;
  if (providerStatus === "failed") return current === "paid" || current === "refunded" ? current : "failed";
  return current;
}

module.exports = { getGateway, nextPaymentState, ONLINE_METHODS };
