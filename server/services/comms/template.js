// Template rendering and phone normalisation shared by all channels.
const VAR_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;
const ALLOWED_VARS = new Set([
  "customer_name", "order_id", "total", "link", "item_count", "product_name", "interval_days", "message", "subject", "status"
]);

const clean = (v) => String(v === undefined || v === null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

function render(text, vars = {}) {
  return String(text || "").replace(VAR_RE, (_m, k) => clean(vars[k]));
}

// Variable names in order of first appearance (WhatsApp positional parameters follow this order).
function variableOrder(text) {
  const seen = [];
  for (const m of String(text || "").matchAll(VAR_RE)) if (!seen.includes(m[1])) seen.push(m[1]);
  return seen;
}

function unknownVars(text) {
  return variableOrder(text).filter((v) => !ALLOWED_VARS.has(v));
}

function toE164(phone) {
  let d = String(phone || "").replace(/\D+/g, "").replace(/^0+/, "");
  const cc = String(process.env.DEFAULT_COUNTRY_CODE || "91").replace(/\D+/g, "");
  if (d.length === 10) d = cc + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

module.exports = { render, variableOrder, unknownVars, toE164, escapeHtml, ALLOWED_VARS, clean };
