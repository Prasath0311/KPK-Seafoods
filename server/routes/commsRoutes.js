const express = require("express");
const crypto = require("crypto");
const { rateLimit } = require("express-rate-limit");
const { query } = require("../config/db");
const auto = require("../services/automation");
const providers = require("../services/comms/providers");
const { unknownVars } = require("../services/comms/template");
const intel = require("../services/intel");
const { optionalAuth, requireCustomer, requirePermission } = require("../middleware/auth");

const limitsOff = () => process.env.DISABLE_RATE_LIMITS === "true" && process.env.NODE_ENV !== "production";
const mk = (limit, windowMs = 60 * 1000) => rateLimit({ skip: limitsOff, windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests" } });
const lim = mk(30);
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err && err.status) return res.status(err.status).json({ error: err.message });
    console.error("[comms]", err);
    res.status(500).json({ error: "Request failed" });
  }
};
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const customerId = (req) => (req.user && req.user.role === "customer" ? Number(req.user.sub) : null);

// ================= public =================
const pub = express.Router();

pub.get("/push/config", lim, wrap(async (_req, res) => {
  const m = providers.mode("push");
  res.json({ enabled: m === "live", mode: m, publicKey: m === "live" ? process.env.VAPID_PUBLIC_KEY : null });
}));

pub.post("/push/subscribe", lim, optionalAuth, wrap(async (req, res) => {
  const { subscription, visitorId } = req.body || {};
  const ep = subscription && subscription.endpoint, k = subscription && subscription.keys;
  if (typeof ep !== "string" || !/^https:\/\//.test(ep) || ep.length > 600 || !k || typeof k.p256dh !== "string" || typeof k.auth !== "string" || k.p256dh.length > 200 || k.auth.length > 100) {
    throw bad("Invalid subscription");
  }
  const userId = customerId(req);
  const vid = intel.validVisitor(visitorId) ? visitorId : null;
  await query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, visitor_id, active) VALUES ($1,$2,$3,$4,$5,TRUE)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, active = TRUE, last_error = '',
       user_id = COALESCE(EXCLUDED.user_id, push_subscriptions.user_id), visitor_id = COALESCE(EXCLUDED.visitor_id, push_subscriptions.visitor_id)`,
    [ep, k.p256dh, k.auth, userId, vid]);
  // Granting browser permission is the explicit opt-in.
  const keys = [userId && "u" + userId, vid, "e" + crypto.createHash("sha1").update(ep).digest("hex").slice(0, 16)].filter(Boolean);
  for (const key of keys) for (const purpose of ["transactional", "marketing"]) {
    await auto.recordConsent({ contactKey: key, channel: "push", purpose, status: "opted_in", source: "browser_permission", userId });
  }
  res.json({ ok: true });
}));

pub.post("/push/unsubscribe", lim, optionalAuth, wrap(async (req, res) => {
  const ep = String((req.body || {}).endpoint || "");
  const r = await query("UPDATE push_subscriptions SET active = FALSE WHERE endpoint = $1 RETURNING user_id, visitor_id", [ep]);
  if (r.rowCount) {
    const row = r.rows[0];
    const keys = [row.user_id && "u" + row.user_id, row.visitor_id, "e" + crypto.createHash("sha1").update(ep).digest("hex").slice(0, 16)].filter(Boolean);
    await auto.optOut(keys, "push", { includeTransactional: true, source: "user_unsubscribe" });
  }
  res.json({ ok: true });
}));

pub.post("/click", lim, wrap(async (req, res) => res.json({ ok: await auto.recordClick((req.body || {}).token) })));

const PREF_FIELDS = {
  whatsappOrderUpdates: ["whatsapp", "transactional"], whatsappOffers: ["whatsapp", "marketing"],
  emailOrderUpdates: ["email", "transactional"], emailOffers: ["email", "marketing"]
};
pub.get("/preferences", lim, requireCustomer, wrap(async (req, res) => {
  const id = customerId(req);
  const u = (await query("SELECT phone, email FROM users WHERE id = $1", [id])).rows[0] || {};
  const keys = auto.buildContact({ userId: id, phone: u.phone }).keys;
  const prefs = {};
  for (const [name, [ch, pu]] of Object.entries(PREF_FIELDS)) prefs[name] = (await auto.consentState(keys, ch, pu)) === "opted_in";
  const push = await query("SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND active LIMIT 1", [id]);
  res.json({ ...prefs, push: push.rowCount > 0, hasPhone: Boolean(u.phone), hasEmail: Boolean(u.email) });
}));

pub.put("/preferences", lim, requireCustomer, wrap(async (req, res) => {
  const id = customerId(req);
  const u = (await query("SELECT phone FROM users WHERE id = $1", [id])).rows[0] || {};
  const keys = auto.buildContact({ userId: id, phone: u.phone }).keys;
  const body = req.body || {};
  for (const [name, [ch, pu]] of Object.entries(PREF_FIELDS)) {
    if (typeof body[name] !== "boolean") continue;
    if (body[name]) {
      await auto.recordConsent({ contactKey: keys[0], channel: ch, purpose: pu, status: "opted_in", source: "profile", userId: id });
      // A fresh opt-in must also lift an older opt-out recorded under the phone-number key.
      for (const k of keys.slice(1)) await auto.recordConsent({ contactKey: k, channel: ch, purpose: pu, status: "opted_in", source: "profile", userId: id });
    } else {
      for (const k of keys) await auto.recordConsent({ contactKey: k, channel: ch, purpose: pu, status: "opted_out", source: "profile", userId: id });
      await query("UPDATE message_jobs SET status = 'cancelled', reason = 'opted_out' WHERE status = 'queued' AND channel = $1 AND purpose = $2 AND contact_key = ANY($3::text[])", [ch, pu, keys]);
    }
  }
  res.json({ ok: true });
}));

pub.get("/unsubscribe", lim, wrap(async (req, res) => {
  const v = auto.verifyUnsubscribe(req.query.t);
  res.type("html");
  if (!v) return res.status(400).send("<p>This unsubscribe link is invalid.</p>");
  await auto.optOut([v.k], v.c, { source: "unsubscribe_link" });
  res.send("<!doctype html><meta name=viewport content='width=device-width'><body style='font-family:sans-serif;padding:24px'><h2>You are unsubscribed</h2><p>You will no longer receive marketing messages on this channel. Order updates are unaffected.</p></body>");
}));

// ---- WhatsApp Cloud API webhook: delivery statuses and STOP keywords ----
pub.get("/whatsapp/webhook", (req, res) => {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === token) return res.status(200).send(String(req.query["hub.challenge"] || ""));
  res.sendStatus(403);
});
pub.post("/whatsapp/webhook", wrap(async (req, res) => {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return res.status(503).json({ error: "Webhook not configured" });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  const given = String(req.headers["x-hub-signature-256"] || "").replace(/^sha256=/, "");
  const want = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  if (given.length !== want.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want))) return res.status(401).json({ error: "Bad signature" });
  let body;
  try { body = JSON.parse(raw.toString("utf8")); } catch (_) { return res.status(400).json({ error: "Bad payload" }); }
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {};
    for (const st of v.statuses || []) {
      if (["sent", "delivered", "read", "failed"].includes(st.status)) {
        await auto.applyDeliveryStatus(st.id, st.status, st.errors && st.errors[0] && (st.errors[0].title || st.errors[0].message));
      }
    }
    for (const m of v.messages || []) {
      const text = m.text && String(m.text.body || "").trim().toUpperCase();
      if (["STOP", "UNSUBSCRIBE", "STOP ALL"].includes(text) && m.from) {
        const key = auto.phoneKey(m.from);
        if (key) await auto.optOut([key], "whatsapp", { includeTransactional: false, source: "whatsapp_stop" });
      }
    }
  }
  res.json({ ok: true });
}));

// ================= admin =================
const admin = express.Router();
const readC = requirePermission("customers", "read");
const writeS = requirePermission("settings", "edit");

admin.get("/status", readC, wrap(async (_req, res) => {
  const base = auto.publicBase();
  const counts = (await query("SELECT status, COUNT(*)::int n FROM message_jobs GROUP BY status")).rows;
  res.json({
    channels: Object.fromEntries(auto.CHANNELS.map((c) => [c, providers.mode(c)])),
    sandboxAllowed: providers.sandboxOn(),
    webhookUrl: base ? `${base}/api/comms/whatsapp/webhook` : null,
    webhookConfigured: Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN),
    triggers: auto.TRIGGERS, variables: [...auto.ALLOWED_VARS], settings: await auto.commsSettings(),
    queue: Object.fromEntries(counts.map((c) => [c.status, c.n]))
  });
}));
admin.put("/settings", writeS, wrap(async (req, res) => res.json({ settings: await auto.saveCommsSettings(req.body || {}) })));

admin.get("/templates", readC, wrap(async (_req, res) => res.json({ templates: (await query("SELECT * FROM message_templates ORDER BY key, channel")).rows })));
admin.put("/templates/:key/:channel", writeS, wrap(async (req, res) => {
  const { key, channel } = req.params;
  if (!/^[a-z_]{2,40}$/.test(key) || !auto.CHANNELS.includes(channel)) throw bad("Invalid template");
  const b = req.body || {};
  const body = String(b.body || "").trim(), subject = String(b.subject || "").trim();
  if (!body || body.length > 1000) throw bad("Body is required (max 1000 characters)");
  if (subject.length > 200) throw bad("Subject is too long");
  const unk = [...unknownVars(body), ...unknownVars(subject)];
  if (unk.length) throw bad(`Unknown variables: ${[...new Set(unk)].join(", ")}`);
  const category = b.category === "marketing" ? "marketing" : "transactional";
  const waName = String(b.waTemplateName || "").trim();
  if (waName && !/^[a-z0-9_]{1,512}$/.test(waName)) throw bad("WhatsApp template name may only use lowercase letters, numbers and underscores");
  const approved = b.waApproved === true && Boolean(waName);
  const r = await query(
    `INSERT INTO message_templates (key, channel, category, subject, body, wa_template_name, wa_language, wa_approved, active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (key, channel) DO UPDATE SET category = EXCLUDED.category, subject = EXCLUDED.subject, body = EXCLUDED.body,
       wa_template_name = EXCLUDED.wa_template_name, wa_language = EXCLUDED.wa_language, wa_approved = EXCLUDED.wa_approved, active = EXCLUDED.active, updated_at = NOW()
     RETURNING *`,
    [key, channel, category, subject, body, waName, String(b.waLanguage || "en").slice(0, 10), approved, b.active !== false]);
  res.json(r.rows[0]);
}));

async function validateRule(b) {
  const name = String(b.name || "").trim();
  if (!name || name.length > 120) throw bad("Name is required (max 120 characters)");
  if (!auto.TRIGGERS[b.trigger]) throw bad("Unknown trigger");
  if (!auto.CHANNELS.includes(b.channel)) throw bad("Unknown channel");
  const t = await query("SELECT 1 FROM message_templates WHERE key = $1 AND channel = $2", [b.templateKey, b.channel]);
  if (!t.rowCount) throw bad("No template with this key exists for that channel");
  const delay = Math.floor(Number(b.delayMinutes ?? 0)), cap = Math.floor(Number(b.frequencyCapDays ?? 0));
  if (!(delay >= 0 && delay <= 43200)) throw bad("Delay must be between 0 and 43200 minutes");
  if (!(cap >= 0 && cap <= 90)) throw bad("Frequency cap must be between 0 and 90 days");
  let seg = b.segmentKey || null;
  if (seg) {
    const known = ["new_visitors", "registered", "first_time_buyers", "repeat_customers", "high_value", "inactive", "abandoned_cart"];
    if (!known.includes(seg)) throw bad("Unknown segment");
  }
  return { name, trigger: b.trigger, channel: b.channel, templateKey: b.templateKey, delay, cap, seg, enabled: b.enabled === true };
}
admin.get("/rules", readC, wrap(async (_req, res) => res.json({ rules: (await query("SELECT * FROM automation_rules ORDER BY id")).rows })));
admin.post("/rules", writeS, wrap(async (req, res) => {
  const v = await validateRule(req.body || {});
  const r = await query(`INSERT INTO automation_rules (name, trigger, channel, template_key, delay_minutes, segment_key, frequency_cap_days, enabled) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [v.name, v.trigger, v.channel, v.templateKey, v.delay, v.seg, v.cap, v.enabled]);
  res.status(201).json(r.rows[0]);
}));
admin.put("/rules/:id", writeS, wrap(async (req, res) => {
  const v = await validateRule(req.body || {});
  const r = await query(`UPDATE automation_rules SET name=$2, trigger=$3, channel=$4, template_key=$5, delay_minutes=$6, segment_key=$7, frequency_cap_days=$8, enabled=$9, updated_at=NOW() WHERE id=$1 RETURNING *`,
    [Number(req.params.id) || 0, v.name, v.trigger, v.channel, v.templateKey, v.delay, v.seg, v.cap, v.enabled]);
  if (!r.rowCount) return res.status(404).json({ error: "Rule not found" });
  res.json(r.rows[0]);
}));
admin.delete("/rules/:id", writeS, wrap(async (req, res) => {
  await query("UPDATE message_jobs SET status = 'cancelled', reason = 'rule_deleted' WHERE rule_id = $1 AND status = 'queued'", [Number(req.params.id) || 0]);
  const r = await query("DELETE FROM automation_rules WHERE id = $1", [Number(req.params.id) || 0]);
  res.status(r.rowCount ? 200 : 404).json({ ok: r.rowCount > 0 });
}));

admin.get("/jobs", readC, wrap(async (req, res) => {
  const statuses = ["queued", "sending", "sent", "delivered", "read", "failed", "skipped", "cancelled"];
  const params = [], where = [];
  if (statuses.includes(req.query.status)) { params.push(req.query.status); where.push(`j.status = $${params.length}`); }
  if (auto.CHANNELS.includes(req.query.channel)) { params.push(req.query.channel); where.push(`j.channel = $${params.length}`); }
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
  const r = await query(
    `SELECT j.id, j.channel, j.purpose, j.template_key, j.status, j.reason, j.last_error, j.attempts, j.provider, j.scheduled_at, j.sent_at, j.delivered_at, j.read_at, j.clicked_at,
            j.converted_order_id, j.entity_type, j.entity_id, j.to_address, j.rule_id, r.name AS rule_name, c.name AS campaign_name
     FROM message_jobs j LEFT JOIN automation_rules r ON r.id = j.rule_id LEFT JOIN campaigns c ON c.id = j.campaign_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY j.id DESC LIMIT ${limit}`, params);
  // Mask contact details in list views.
  res.json({ jobs: r.rows.map((j) => ({ ...j, to_address: maskAddr(j.to_address) })) });
}));
const maskAddr = (a) => (a && a.includes("@") ? a.replace(/^(.).*(@.*)$/, "$1***$2") : a ? a.slice(0, 2) + "******" + a.slice(-2) : "");

admin.get("/performance", readC, wrap(async (req, res) => {
  const d = String(Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365));
  const r = await query(
    `SELECT COALESCE(r.name, c.name, 'Other') AS name, j.channel, COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE j.status IN ('sent','delivered','read'))::int AS sent,
            COUNT(*) FILTER (WHERE j.delivered_at IS NOT NULL)::int AS delivered,
            COUNT(*) FILTER (WHERE j.read_at IS NOT NULL)::int AS read,
            COUNT(*) FILTER (WHERE j.status = 'failed')::int AS failed,
            COUNT(*) FILTER (WHERE j.clicked_at IS NOT NULL)::int AS clicked,
            COUNT(j.converted_order_id)::int AS orders,
            COALESCE(SUM(o.total) FILTER (WHERE j.converted_order_id IS NOT NULL), 0)::int AS revenue
     FROM message_jobs j LEFT JOIN automation_rules r ON r.id = j.rule_id LEFT JOIN campaigns c ON c.id = j.campaign_id
          LEFT JOIN orders o ON o.id = j.converted_order_id
     WHERE j.created_at > NOW() - ($1 || ' days')::interval AND j.entity_type <> 'test'
     GROUP BY 1, 2 ORDER BY total DESC`, [d]);
  res.json({ days: Number(d), rows: r.rows, note: "Conversion = an order placed after clicking the message link (last click, within 14 days). Delivery/read status needs the provider webhook." });
}));

admin.post("/campaigns/preview", writeS, wrap(async (req, res) => {
  const b = req.body || {};
  res.json(await auto.runCampaign({ channel: b.channel, templateKey: b.templateKey, segmentKey: b.segmentKey, category: b.category, vars: {}, dryRun: true, name: "preview" }));
}));
admin.post("/campaigns", writeS, wrap(async (req, res) => {
  const b = req.body || {};
  if (!String(b.name || "").trim()) throw bad("Campaign name is required");
  if (!auto.CHANNELS.includes(b.channel)) throw bad("Unknown channel");
  const vars = {};
  for (const k of ["message", "subject", "link"]) if (b[k]) vars[k] = String(b[k]).slice(0, 500);
  if (vars.link && !/^https?:\/\//.test(vars.link)) throw bad("Link must start with http:// or https://");
  const when = b.scheduledAt ? new Date(b.scheduledAt) : null;
  if (when && (Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 60000)) throw bad("Schedule time must be in the future");
  res.status(201).json(await auto.runCampaign({
    name: b.name, channel: b.channel, templateKey: b.templateKey, segmentKey: b.segmentKey, category: b.category, vars,
    scheduledAt: when ? when.toISOString() : undefined, createdBy: req.adminContext && req.adminContext.email, dryRun: false
  }));
}));
admin.get("/campaigns", readC, wrap(async (_req, res) => res.json({ campaigns: (await query("SELECT * FROM campaigns ORDER BY id DESC LIMIT 50")).rows })));

admin.post("/test-send", writeS, wrap(async (req, res) => {
  const b = req.body || {};
  res.json(await auto.queueTest({ channel: b.channel, templateKey: b.templateKey, to: b.to }));
}));
admin.post("/queue/run", writeS, wrap(async (_req, res) => res.json(await auto.processQueue())));

module.exports = { publicRouter: pub, adminRouter: admin };
