// Event-driven communication engine. Every message is a row in message_jobs (queue + log).
// Safety rules enforced here, at enqueue time AND again at send time:
//   explicit per-channel/purpose opt-in, opt-out always wins, rule frequency caps, a weekly marketing cap,
//   quiet hours for marketing, dedupe keys, template approval, and cancellation when the reason is gone.
const crypto = require("crypto");
const { query } = require("../config/db");
const { getJwtSecret } = require("../middleware/auth");
const providers = require("./comms/providers");
const { render, toE164, unknownVars, ALLOWED_VARS } = require("./comms/template");
const intel = require("./intel");

const CHANNELS = ["whatsapp", "email", "push"];
const TRIGGERS = {
  order_placed: "Order placed", payment_confirmed: "Payment confirmed", order_packed: "Order being packed",
  order_out_for_delivery: "Out for delivery", order_delivered: "Order delivered",
  cart_abandoned: "Cart abandoned", reorder_due: "Repeat purchase due"
};
const STATUS_TRIGGER = { "Packed on Ice": "order_packed", "Out for Delivery": "order_out_for_delivery", Delivered: "order_delivered" };
const MAX_ATTEMPTS = 3;
const COMMS_DEFAULTS = { comms_marketing_cap_per_week: 3, comms_quiet_start_hour: 9, comms_quiet_end_hour: 21 };

const last10 = (p) => String(p || "").replace(/\D+/g, "").slice(-10);
const phoneKey = (p) => (last10(p).length === 10 ? "p" + last10(p) : null);
const newToken = () => crypto.randomBytes(18).toString("base64url");

function publicBase() {
  const raw = process.env.PUBLIC_URL || String(process.env.CLIENT_URL || "").split(",")[0] || "";
  return raw.trim().replace(/\/+$/, "");
}

async function commsSettings() {
  const r = await query("SELECT key, value FROM intel_settings WHERE key LIKE 'comms_%'");
  const out = { ...COMMS_DEFAULTS };
  for (const row of r.rows) if (row.key in COMMS_DEFAULTS && Number.isFinite(Number(row.value))) out[row.key] = Number(row.value);
  return out;
}
async function saveCommsSettings(input) {
  const limits = { comms_marketing_cap_per_week: [0, 50], comms_quiet_start_hour: [0, 23], comms_quiet_end_hour: [1, 24] };
  for (const [k, [lo, hi]] of Object.entries(limits)) {
    if (!input || input[k] === undefined) continue;
    const n = Math.floor(Number(input[k]));
    if (!Number.isFinite(n) || n < lo || n > hi) throw Object.assign(new Error(`${k} must be between ${lo} and ${hi}`), { status: 400 });
    await query(`INSERT INTO intel_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`, [k, JSON.stringify(n)]);
  }
  return commsSettings();
}

// ---------- contacts & consent ----------
function buildContact({ userId, phone, email, name, visitorId }) {
  const keys = [];
  if (userId) keys.push("u" + userId);
  const pk = phoneKey(phone);
  if (pk) keys.push(pk);
  if (visitorId) keys.push(visitorId);
  return { key: keys[0] || null, keys, userId: userId || null, phone: phone || "", email: email || "", name: name || "", visitorId: visitorId || null };
}

async function contactFromKey(ckey, hint = {}) {
  if (/^u\d+$/.test(ckey)) {
    const u = (await query("SELECT id, name, phone, email FROM users WHERE id = $1 AND role = 'customer'", [Number(ckey.slice(1))])).rows[0];
    if (u) return buildContact({ userId: u.id, phone: u.phone || hint.phone, email: u.email, name: u.name });
  }
  if (/^p\d{10}$/.test(ckey)) return buildContact({ phone: hint.phone || ckey.slice(1), name: hint.name });
  if (intel.validVisitor(ckey)) return buildContact({ visitorId: ckey, name: hint.name });
  return null;
}

async function consentState(keys, channel, purpose) {
  if (!keys.length) return "none";
  const r = await query("SELECT status FROM contact_consents WHERE contact_key = ANY($1::text[]) AND channel = $2 AND purpose = $3", [keys, channel, purpose]);
  if (r.rows.some((x) => x.status === "opted_out")) return "opted_out";
  return r.rows.some((x) => x.status === "opted_in") ? "opted_in" : "none";
}

async function recordConsent({ contactKey, channel, purpose, status, source, userId }) {
  if (!CHANNELS.includes(channel) || !["transactional", "marketing"].includes(purpose) || !["opted_in", "opted_out"].includes(status) || !contactKey) {
    throw Object.assign(new Error("Invalid consent"), { status: 400 });
  }
  await query(
    `INSERT INTO contact_consents (contact_key, channel, purpose, status, source, user_id) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (contact_key, channel, purpose) DO UPDATE SET status = EXCLUDED.status, source = EXCLUDED.source,
       user_id = COALESCE(EXCLUDED.user_id, contact_consents.user_id), updated_at = NOW()`,
    [contactKey, channel, purpose, status, String(source || "").slice(0, 60), userId || null]);
}

// Opting out of a channel's marketing also cancels queued marketing messages on it.
async function optOut(contactKeys, channel, { includeTransactional = false, source = "opt_out" } = {}) {
  for (const k of contactKeys) {
    await recordConsent({ contactKey: k, channel, purpose: "marketing", status: "opted_out", source });
    if (includeTransactional) await recordConsent({ contactKey: k, channel, purpose: "transactional", status: "opted_out", source });
  }
  await query(
    `UPDATE message_jobs SET status = 'cancelled', reason = 'opted_out'
     WHERE status = 'queued' AND channel = $2 AND (contact_key = ANY($1::text[]) OR vars->'_keys' ?| $1::text[])
       AND (purpose = 'marketing' OR $3)`, [contactKeys, channel, includeTransactional]);
}

function unsubscribeToken(key, channel) {
  const body = Buffer.from(JSON.stringify({ k: key, c: channel })).toString("base64url");
  return body + "." + crypto.createHmac("sha256", getJwtSecret()).update("unsub:" + body).digest("base64url");
}
function verifyUnsubscribe(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = crypto.createHmac("sha256", getJwtSecret()).update("unsub:" + body).digest("base64url");
  if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try { const v = JSON.parse(Buffer.from(body, "base64url").toString()); return CHANNELS.includes(v.c) && v.k ? v : null; } catch (_) { return null; }
}

// ---------- IST quiet hours ----------
const IST_MS = 5.5 * 3600 * 1000;
function nextAllowedTime(now, startHour, endHour) {
  const ist = new Date(now.getTime() + IST_MS);
  const h = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  if (h >= startHour && h < endHour) return null; // inside the allowed window
  const day = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  const startToday = day + startHour * 3600 * 1000;
  const next = h < startHour ? startToday : startToday + 24 * 3600 * 1000; // before opening: today; after closing: tomorrow
  return new Date(next - IST_MS);
}

// ---------- enqueue ----------
async function getTemplate(key, channel) {
  return (await query("SELECT * FROM message_templates WHERE key = $1 AND channel = $2 AND active", [key, channel])).rows[0] || null;
}

async function activePushTargets(contact) {
  const keys = [contact.userId, contact.visitorId].filter(Boolean);
  if (!keys.length) return [];
  const r = await query(
    `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE active AND (user_id = $1 OR visitor_id = $2)`,
    [contact.userId || null, contact.visitorId || null]);
  return r.rows;
}

/**
 * Decide whether a message may be queued; queue it unless dryRun. Returns { queued, reason }.
 * reason "eligible" (dry run) or one of: channel_unavailable, no_template, no_address, no_subscription,
 * no_consent, not_in_segment, frequency_cap, marketing_cap, duplicate.
 */
async function enqueue({ rule, campaign, channel, templateKey, contact, vars = {}, entityType = "", entityId = "", delayMinutes = 0, scheduledAt, dryRun = false, segmentCache }) {
  if (!contact || !contact.key) return { queued: false, reason: "no_address" };
  const ch = channel || rule.channel;
  const tpl = await getTemplate(templateKey || rule.template_key, ch);
  if (!tpl) return { queued: false, reason: "no_template" };
  if (providers.mode(ch) === "off") return { queued: false, reason: "channel_unavailable" };
  let to = "";
  if (ch === "whatsapp") { to = toE164(contact.phone) || ""; if (!to) return { queued: false, reason: "no_address" }; }
  if (ch === "email") { to = contact.email || ""; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { queued: false, reason: "no_address" }; }
  if (ch === "push" && !(await activePushTargets(contact)).length) return { queued: false, reason: "no_subscription" };
  if ((await consentState(contact.keys, ch, tpl.category)) !== "opted_in") return { queued: false, reason: "no_consent" };

  if (rule && rule.segment_key) {
    const cache = segmentCache || new Map();
    if (!cache.has(rule.segment_key)) {
      const rows = await intel.segmentMembers(rule.segment_key, { limit: 2000, max: 2000 });
      cache.set(rule.segment_key, new Set((rows || []).map((r) => r.ckey)));
    }
    if (!contact.keys.some((k) => cache.get(rule.segment_key).has(k))) return { queued: false, reason: "not_in_segment" };
  }
  const live = "status NOT IN ('cancelled','skipped','failed')";
  if (rule && rule.frequency_cap_days > 0) {
    const r = await query(`SELECT 1 FROM message_jobs WHERE rule_id = $1 AND contact_key = $2 AND ${live} AND created_at > NOW() - ($3 || ' days')::interval LIMIT 1`,
      [rule.id, contact.key, String(rule.frequency_cap_days)]);
    if (r.rowCount) return { queued: false, reason: "frequency_cap" };
  }
  if (tpl.category === "marketing") {
    const cap = (await commsSettings()).comms_marketing_cap_per_week;
    const r = await query(`SELECT COUNT(*)::int n FROM message_jobs WHERE contact_key = $1 AND purpose = 'marketing' AND ${live} AND created_at > NOW() - INTERVAL '7 days'`, [contact.key]);
    if (r.rows[0].n >= cap) return { queued: false, reason: "marketing_cap" };
  }
  const dedupe = `${campaign ? "c" + campaign.id : "r" + rule.id}:${entityType}:${entityId}:${ch}:${contact.key}`;
  if (dryRun) {
    const d = await query("SELECT 1 FROM message_jobs WHERE dedupe_key = $1", [dedupe]);
    return { queued: false, reason: d.rowCount ? "duplicate" : "eligible" };
  }
  const when = scheduledAt || new Date(Date.now() + Math.max(0, delayMinutes || (rule && rule.delay_minutes) || 0) * 60000);
  const ins = await query(
    `INSERT INTO message_jobs (rule_id, campaign_id, channel, purpose, contact_key, user_id, to_address, template_key, vars, dedupe_key, scheduled_at, track_token, entity_type, entity_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    [rule ? rule.id : null, campaign ? campaign.id : null, ch, tpl.category, contact.key, contact.userId, to, tpl.key,
      JSON.stringify({ ...vars, _keys: contact.keys, _visitor: contact.visitorId, _phone: contact.phone }), dedupe, when, newToken(), entityType, String(entityId)]);
  return ins.rowCount ? { queued: true, reason: "queued", id: ins.rows[0].id } : { queued: false, reason: "duplicate" };
}

async function fire(trigger, { contact, vars, entityType, entityId }) {
  const rules = (await query("SELECT * FROM automation_rules WHERE enabled AND trigger = $1 ORDER BY id", [trigger])).rows;
  const results = [];
  const segmentCache = new Map();
  for (const rule of rules) results.push({ rule: rule.id, ...(await enqueue({ rule, contact, vars, entityType, entityId, segmentCache })) });
  return results;
}

// ---------- sending ----------
function withToken(link, token) {
  if (!link) return link;
  try { const u = new URL(link); u.searchParams.set("mt", token); return u.toString(); } catch (_) { return link; }
}

async function deliver(job, tpl) {
  const vars = { ...job.vars };
  vars.link = withToken(vars.link, job.track_token);
  const m = providers.mode(job.channel);
  if (m === "off") throw new providers.SendError("Channel is not configured", { permanent: true });
  if (m === "sandbox") return { provider: "sandbox", ...providers.sendSandbox() };
  if (job.channel === "whatsapp") return { provider: "whatsapp", ...(await providers.sendWhatsApp({ to: job.to_address, template: tpl, vars })) };
  if (job.channel === "email") {
    const unsub = tpl.category === "marketing" && publicBase()
      ? `${publicBase()}/api/comms/unsubscribe?t=${encodeURIComponent(unsubscribeToken(job.contact_key, "email"))}` : undefined;
    return { provider: "email", ...(await providers.sendEmail({ to: job.to_address, template: tpl, vars, unsubscribeUrl: unsub })) };
  }
  const targets = await activePushTargets({ userId: job.user_id, visitorId: job.vars._visitor });
  if (!targets.length) throw new providers.SendError("No active push subscription", { permanent: true });
  let ok = null, lastErr = null;
  for (const t of targets) {
    try {
      ok = await providers.sendPush({ subscription: { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, template: tpl, vars, url: vars.link || publicBase() || "/" });
    } catch (e) {
      lastErr = e;
      if (e.permanent) await query("UPDATE push_subscriptions SET active = FALSE, last_error = $2 WHERE id = $1", [t.id, e.message.slice(0, 200)]);
    }
  }
  if (!ok) throw lastErr;
  return { provider: "push", ...ok };
}

async function shouldCancel(job) {
  if (job.entity_type === "cart") {
    const r = await query("SELECT status FROM cart_snapshots WHERE id = $1", [Number(job.entity_id)]);
    if (!r.rowCount || r.rows[0].status !== "abandoned") return "cart_no_longer_abandoned";
  }
  if (job.entity_type === "order") {
    const r = await query("SELECT status FROM orders WHERE id = $1", [job.entity_id]);
    if (r.rowCount && r.rows[0].status === "Cancelled") return "order_cancelled";
  }
  return null;
}

async function processQueue(limit = 50) {
  const claimed = (await query(
    `UPDATE message_jobs SET status = 'sending', attempts = attempts + 1, claimed_at = NOW()
     WHERE id IN (SELECT id FROM message_jobs WHERE status = 'queued' AND scheduled_at <= NOW() ORDER BY scheduled_at LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING *`, [Math.min(Math.max(limit, 1), 200)])).rows;
  const st = await commsSettings();
  const stats = { claimed: claimed.length, sent: 0, failed: 0, retried: 0, cancelled: 0, deferred: 0 };
  for (const job of claimed) {
    const done = (status, reason = "", extra = "") => query(`UPDATE message_jobs SET status = $2, reason = $3 ${extra} WHERE id = $1`, [job.id, status, reason]);
    try {
      const tpl = await getTemplate(job.template_key, job.channel);
      if (!tpl) { await done("cancelled", "template_missing"); stats.cancelled++; continue; }
      const isTest = job.entity_type === "test"; // admin test sends go to an address the admin typed
      const keys = [job.contact_key, ...((job.vars && job.vars._keys) || [])];
      if (!isTest && (await consentState(keys, job.channel, job.purpose)) !== "opted_in") { await done("cancelled", "consent_withdrawn"); stats.cancelled++; continue; }
      const why = isTest ? null : await shouldCancel(job);
      if (why) { await done("cancelled", why); stats.cancelled++; continue; }
      if (!isTest && job.purpose === "marketing" && job.channel !== "email") {
        const later = nextAllowedTime(new Date(), st.comms_quiet_start_hour, st.comms_quiet_end_hour);
        if (later) {
          await query("UPDATE message_jobs SET status = 'queued', attempts = attempts - 1, scheduled_at = $2, reason = 'quiet_hours' WHERE id = $1", [job.id, later]);
          stats.deferred++; continue;
        }
      }
      const out = await deliver(job, tpl);
      await query("UPDATE message_jobs SET status = 'sent', sent_at = NOW(), provider = $2, provider_message_id = $3, reason = '', last_error = '' WHERE id = $1", [job.id, out.provider, out.id]);
      stats.sent++;
    } catch (e) {
      const msg = String(e.message || e).slice(0, 300);
      if (e.permanent || job.attempts >= MAX_ATTEMPTS) {
        await query("UPDATE message_jobs SET status = 'failed', last_error = $2 WHERE id = $1", [job.id, msg]);
        stats.failed++;
      } else {
        await query("UPDATE message_jobs SET status = 'queued', last_error = $2, scheduled_at = NOW() + ($3 || ' minutes')::interval WHERE id = $1", [job.id, msg, String(5 * 2 ** job.attempts)]);
        stats.retried++;
      }
    }
  }
  // Recover jobs stuck mid-send (crash) so they are retried rather than lost.
  await query("UPDATE message_jobs SET status = 'queued' WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL '15 minutes' AND attempts < $1", [MAX_ATTEMPTS]);
  return stats;
}

// ---------- delivery status (provider webhooks) ----------
const RANK = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4 };
async function applyDeliveryStatus(providerMessageId, status, errorText = "") {
  const j = (await query("SELECT id, status FROM message_jobs WHERE provider_message_id = $1", [providerMessageId])).rows[0];
  if (!j) return false;
  if (status === "failed") {
    await query("UPDATE message_jobs SET status = 'failed', last_error = $2 WHERE id = $1 AND status IN ('sent','sending')", [j.id, String(errorText).slice(0, 300)]);
  } else if (RANK[status] !== undefined && RANK[status] > (RANK[j.status] ?? 99)) {
    const col = status === "delivered" ? "delivered_at" : status === "read" ? "read_at" : null;
    await query(`UPDATE message_jobs SET status = $2 ${col ? `, ${col} = COALESCE(${col}, NOW())` : ""}${status === "read" ? ", delivered_at = COALESCE(delivered_at, NOW())" : ""} WHERE id = $1`, [j.id, status]);
  }
  return true;
}

// ---------- triggers ----------
function orderVars(order) {
  const base = publicBase();
  return { customer_name: order.customer, order_id: order.id, total: order.total, link: base ? `${base}/login` : "" };
}
const orderContact = (o) => buildContact({ userId: o.user_id, phone: o.phone, email: o.user_email, name: o.customer });

async function onOrderPlaced(order, notify = {}) {
  const c = orderContact(order);
  // Consent captured at checkout: explicit, unticked-by-default boxes.
  if (c.key) {
    if (notify.whatsappOrderUpdates === true) await recordConsent({ contactKey: c.key, channel: "whatsapp", purpose: "transactional", status: "opted_in", source: "checkout", userId: c.userId });
    if (notify.whatsappOffers === true) await recordConsent({ contactKey: c.key, channel: "whatsapp", purpose: "marketing", status: "opted_in", source: "checkout", userId: c.userId });
  }
  await cancelCartReminders(c.keys);
  return fire("order_placed", { contact: c, vars: orderVars(order), entityType: "order", entityId: order.id });
}
async function onPaymentConfirmed(order) {
  return fire("payment_confirmed", { contact: orderContact(order), vars: orderVars(order), entityType: "order", entityId: order.id + ":paid" });
}
async function onOrderStatus(order, status) {
  const trigger = STATUS_TRIGGER[status];
  if (!trigger) return [];
  return fire(trigger, { contact: orderContact(order), vars: orderVars(order), entityType: "order", entityId: order.id });
}
async function cancelCartReminders(keys) {
  if (!keys.length) return;
  await query(`UPDATE message_jobs SET status = 'cancelled', reason = 'order_placed' WHERE status = 'queued' AND entity_type = 'cart' AND (contact_key = ANY($1::text[]))`, [keys]);
}

async function onCartsAbandoned(cartIds) {
  if (!cartIds.length) return 0;
  const carts = (await query(
    `SELECT cs.id, cs.items, cs.total, cs.recovery_token, cs.user_id, u.name, u.phone, u.email
     FROM cart_snapshots cs JOIN users u ON u.id = cs.user_id WHERE cs.id = ANY($1::bigint[]) AND cs.status = 'abandoned'`, [cartIds])).rows;
  let n = 0;
  const base = publicBase();
  for (const c of carts) {
    const contact = buildContact({ userId: c.user_id, phone: c.phone, email: c.email, name: c.name });
    const vars = { customer_name: c.name, item_count: (c.items || []).length, total: c.total, link: base && c.recovery_token ? `${base}/recover?t=${c.recovery_token}` : "" };
    const res = await fire("cart_abandoned", { contact, vars, entityType: "cart", entityId: String(c.id) });
    n += res.filter((r) => r.queued).length;
  }
  return n;
}

async function scanReorderDue() {
  const due = await intel.reorderSignals({ limit: 200, dueOnly: true });
  const base = publicBase();
  let n = 0;
  for (const d of due) {
    if (!d.available) continue;
    const contact = await contactFromKey(d.customerKey, { phone: d.phone, name: d.name });
    if (!contact) continue;
    const vars = { customer_name: d.name, product_name: d.productName, interval_days: d.typicalIntervalDays, link: base ? `${base}/product?id=${encodeURIComponent(d.productId)}` : "" };
    const res = await fire("reorder_due", { contact, vars, entityType: "reorder", entityId: `${d.productId}:${d.dueAt.slice(0, 10)}` });
    n += res.filter((r) => r.queued).length;
  }
  return n;
}

// ---------- attribution ----------
async function recordClick(token) {
  if (typeof token !== "string" || token.length < 10 || token.length > 60) return false;
  const r = await query("UPDATE message_jobs SET clicked_at = COALESCE(clicked_at, NOW()) WHERE track_token = $1 RETURNING id", [token]);
  return r.rowCount > 0;
}
async function recordConversion(token, orderId) {
  if (typeof token !== "string" || token.length < 10 || token.length > 60) return;
  await query(
    `UPDATE message_jobs SET converted_order_id = $2, clicked_at = COALESCE(clicked_at, NOW())
     WHERE track_token = $1 AND converted_order_id IS NULL AND sent_at > NOW() - INTERVAL '14 days'`, [token, orderId]);
}

async function queueTest({ channel, templateKey, to, vars = {} }) {
  if (!["whatsapp", "email"].includes(channel)) throw Object.assign(new Error("Test sends support WhatsApp and email"), { status: 400 });
  const tpl = await getTemplate(templateKey, channel);
  if (!tpl) throw Object.assign(new Error("Template not found for this channel"), { status: 400 });
  if (providers.mode(channel) === "off") throw Object.assign(new Error("Channel is not configured"), { status: 409 });
  const address = channel === "whatsapp" ? toE164(to) : String(to || "");
  if (!address || (channel === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address))) throw Object.assign(new Error("Invalid recipient"), { status: 400 });
  const token = newToken();
  const r = await query(
    `INSERT INTO message_jobs (channel, purpose, contact_key, to_address, template_key, vars, dedupe_key, track_token, entity_type, entity_id)
     VALUES ($1,'transactional','test',$2,$3,$4::jsonb,$5,$6,'test','admin') RETURNING id`,
    [channel, address, templateKey, JSON.stringify({ customer_name: "Test", order_id: "TEST-0001", total: 0, link: "", ...vars }), "test:" + token, token]);
  await processQueue(10);
  return (await query("SELECT id, status, reason, last_error, provider FROM message_jobs WHERE id = $1", [r.rows[0].id])).rows[0];
}

// ---------- campaigns ----------
async function campaignContacts(segmentKey, category) {
  const rows = await intel.segmentMembers(segmentKey, { category, limit: 2000, max: 2000 });
  if (!rows) return null;
  const out = [];
  for (const r of rows) {
    const c = await contactFromKey(r.ckey, { phone: r.phone, name: r.name });
    if (c) out.push(c);
  }
  return out;
}

async function runCampaign({ name, channel, templateKey, segmentKey, category, vars = {}, scheduledAt, createdBy, dryRun }) {
  const tpl = await getTemplate(templateKey, channel);
  if (!tpl) throw Object.assign(new Error("Template not found for this channel"), { status: 400 });
  const contacts = await campaignContacts(segmentKey, category);
  if (!contacts) throw Object.assign(new Error("Unknown segment"), { status: 400 });
  const counts = {};
  let camp = null;
  if (!dryRun) {
    camp = (await query("INSERT INTO campaigns (name, channel, template_key, segment_key, segment_category, scheduled_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [String(name).slice(0, 120), channel, templateKey, segmentKey, category || null, scheduledAt || new Date(), String(createdBy || "").slice(0, 120)])).rows[0];
  }
  let queued = 0;
  for (const c of contacts) {
    const res = await enqueue({ campaign: camp || { id: 0 }, channel, templateKey, contact: c, vars: { customer_name: c.name || "there", ...vars },
      entityType: "campaign", entityId: String(camp ? camp.id : 0), scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined, dryRun });
    counts[res.reason] = (counts[res.reason] || 0) + 1;
    if (res.queued) queued++;
  }
  if (camp) await query("UPDATE campaigns SET recipients = $2 WHERE id = $1", [camp.id, queued]);
  return { campaignId: camp ? camp.id : null, audience: contacts.length, queued, eligible: dryRun ? counts.eligible || 0 : queued, reasons: counts };
}

module.exports = {
  CHANNELS, TRIGGERS, ALLOWED_VARS, buildContact, contactFromKey, consentState, recordConsent, optOut,
  unsubscribeToken, verifyUnsubscribe, nextAllowedTime, enqueue, fire, processQueue, applyDeliveryStatus,
  onOrderPlaced, onPaymentConfirmed, onOrderStatus, onCartsAbandoned, scanReorderDue, recordClick, recordConversion,
  runCampaign, queueTest, commsSettings, saveCommsSettings, phoneKey, publicBase, unknownVars, render
};
