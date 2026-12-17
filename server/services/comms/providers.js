// Channel providers. Real adapters are only used when their credentials are configured;
// otherwise a sandbox (development only) records the send without contacting anyone.
// None of the live adapters has been exercised against the real provider in this repository.
const crypto = require("crypto");
const { render, variableOrder, toE164, escapeHtml } = require("./template");
const appMailer = require("../../utils/mailer");

const isProd = () => process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
const sandboxOn = () => process.env.COMMS_SANDBOX === "true" && !isProd();

const liveConfigured = {
  whatsapp: () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  email: () => Boolean((process.env.SMTP_URL && process.env.EMAIL_FROM) || appMailer.isEmailConfigured()),
  push: () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT)
};

// "live" | "sandbox" | "off"
function mode(channel) {
  if (liveConfigured[channel] && liveConfigured[channel]()) return "live";
  return sandboxOn() ? "sandbox" : "off";
}

class SendError extends Error {
  constructor(message, { permanent = false } = {}) {
    super(message);
    this.permanent = permanent;
  }
}

const deps = { fetch: (...a) => fetch(...a), mailer: null, webpush: null };

async function sendWhatsApp({ to, template, vars }) {
  const phone = toE164(to);
  if (!phone) throw new SendError("Invalid WhatsApp number", { permanent: true });
  if (!template.wa_approved || !template.wa_template_name) {
    throw new SendError("WhatsApp template is not approved/configured", { permanent: true });
  }
  const params = variableOrder(template.body).map((k) => ({ type: "text", text: render(`{{${k}}}`, vars).slice(0, 1000) || "-" }));
  const ver = process.env.WHATSAPP_API_VERSION || "v21.0";
  const res = await deps.fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: phone, type: "template",
      template: {
        name: template.wa_template_name, language: { code: template.wa_language || "en" },
        components: params.length ? [{ type: "body", parameters: params }] : []
      }
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data.error && data.error.message) || `WhatsApp API ${res.status}`;
    throw new SendError(msg, { permanent: res.status >= 400 && res.status < 500 && res.status !== 429 });
  }
  const id = data.messages && data.messages[0] && data.messages[0].id;
  if (!id) throw new SendError("WhatsApp API returned no message id");
  return { id };
}

async function sendEmail({ to, template, vars, unsubscribeUrl }) {
  const cfg = appMailer.getMailConfig();
  if (!deps.mailer) {
    deps.mailer = process.env.SMTP_URL
      ? require("nodemailer").createTransport(process.env.SMTP_URL)
      : appMailer.getTransporter();
  }
  const fromAddr = process.env.EMAIL_FROM || cfg.mailFrom || cfg.smtpUser;
  const subject = render(template.subject || "Message from KPK Seafoods", vars).slice(0, 200);
  const text = render(template.body, vars) + (unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : "");
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.5">${escapeHtml(render(template.body, vars)).replace(/\n/g, "<br>")}` +
    (unsubscribeUrl ? `<p style="font-size:12px;color:#777"><a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>` : "") + "</div>";
  try {
    const info = await deps.mailer.sendMail({
      from: fromAddr, to, subject, text, html,
      headers: unsubscribeUrl ? { "List-Unsubscribe": `<${unsubscribeUrl}>` } : undefined
    });
    return { id: info.messageId || "email-" + crypto.randomBytes(6).toString("hex") };
  } catch (e) {
    throw new SendError(e.message, { permanent: e.responseCode >= 500 && e.responseCode < 600 && e.responseCode !== 503 });
  }
}

async function sendPush({ subscription, template, vars, url }) {
  if (!deps.webpush) {
    deps.webpush = require("web-push");
    deps.webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  }
  const payload = JSON.stringify({ title: render(template.subject || "KPK Seafoods", vars).slice(0, 80), body: render(template.body, vars).slice(0, 200), url });
  try {
    await deps.webpush.sendNotification(subscription, payload, { TTL: 60 * 60 * 24 });
    return { id: "push-" + crypto.randomBytes(8).toString("hex") };
  } catch (e) {
    throw new SendError(e.message || "push failed", { permanent: e.statusCode === 404 || e.statusCode === 410, ...(e.statusCode ? {} : {}) });
  }
}

function sendSandbox() {
  return { id: "sandbox-" + crypto.randomBytes(8).toString("hex") };
}

module.exports = { mode, sandboxOn, liveConfigured, sendWhatsApp, sendEmail, sendPush, sendSandbox, SendError, deps };
