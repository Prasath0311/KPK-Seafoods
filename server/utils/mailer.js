const nodemailer = require("nodemailer");
const { readEnvVar } = require("./envReader");

let cachedTransporter = null;
let cachedTransporterSig = "";

function normalizeMailFrom(rawFrom, fallbackEmail) {
  const cleaned = String(rawFrom || "").trim();
  if (!cleaned) {
    return fallbackEmail ? `K.P.K Sea Foods <${fallbackEmail}>` : "";
  }
  if (cleaned.includes("<") && cleaned.includes(">")) {
    return cleaned;
  }
  const match = cleaned.match(/^(.+?)\s+([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/);
  if (match) {
    return `${match[1].trim()} <${match[2].trim()}>`;
  }
  return cleaned;
}

function getMailConfig() {
  const resendApiKey = readEnvVar("RESEND_API_KEY");
  const smtpUser = readEnvVar("SMTP_USER") || readEnvVar("EMAIL_USER");
  const smtpPass = readEnvVar("SMTP_PASS") || readEnvVar("EMAIL_PASS");
  const smtpHost = readEnvVar("SMTP_HOST");
  const smtpPort = Number(readEnvVar("SMTP_PORT")) || 465;
  const rawSecure = readEnvVar("SMTP_SECURE");
  const smtpSecure = rawSecure !== "" ? rawSecure.toLowerCase() === "true" : smtpPort === 465;
  const mailFrom = normalizeMailFrom(readEnvVar("MAIL_FROM"), smtpUser);

  return {
    resendApiKey,
    smtpUser,
    smtpPass,
    smtpHost,
    smtpPort,
    smtpSecure,
    mailFrom
  };
}

function isEmailConfigured() {
  const cfg = getMailConfig();
  return Boolean(cfg.resendApiKey || (cfg.smtpUser && cfg.smtpPass));
}

function getTransporter() {
  const cfg = getMailConfig();
  if (!cfg.smtpUser || !cfg.smtpPass) return null;

  const isGmail = !cfg.smtpHost || cfg.smtpHost.toLowerCase().includes("gmail");
  const normalizedPass =
    isGmail && /^[a-z0-9\s]{16,24}$/i.test(cfg.smtpPass)
      ? cfg.smtpPass.replace(/\s+/g, "")
      : cfg.smtpPass;
  const sig = `${cfg.smtpHost || "smtp.gmail.com"}:${cfg.smtpPort}:${cfg.smtpSecure}:${cfg.smtpUser}:${normalizedPass}`;
  if (cachedTransporter && cachedTransporterSig === sig) {
    return cachedTransporter;
  }

  cachedTransporterSig = sig;
  cachedTransporter = nodemailer.createTransport({
    host: cfg.smtpHost || "smtp.gmail.com",
    port: cfg.smtpHost ? cfg.smtpPort : 465,
    secure: cfg.smtpHost ? cfg.smtpSecure : true,
    auth: {
      user: cfg.smtpUser,
      pass: normalizedPass
    }
  });
  return cachedTransporter;
}

function getOtpCopy(purpose) {
  switch (purpose) {
    case "signup":
      return {
        subject: "Your K.P.K Sea Foods email verification code",
        heading: "Email Verification Code",
        intro: "Enter the 6-digit verification code below to finish creating your K.P.K Sea Foods account:"
      };
    case "reset":
    case "admin-reset":
      return {
        subject: "K.P.K Sea Foods password reset verification code",
        heading: "Password Reset Code",
        intro: "Use this 6-digit verification code to confirm your password reset request:"
      };
    case "admin-login":
      return {
        subject: "K.P.K Sea Foods staff portal verification code",
        heading: "Staff Portal Verification",
        intro: "Use this 6-digit verification code to sign in to the K.P.K Sea Foods portal:"
      };
    default:
      return {
        subject: "Your K.P.K Sea Foods sign-in verification code",
        heading: "Sign-In Verification Code",
        intro: "Use this 6-digit verification code to sign in to your K.P.K Sea Foods account:"
      };
  }
}

function extractAddress(fromHeader, fallback) {
  const raw = String(fromHeader || "").trim();
  const match = raw.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (match) return match[1];
  if (raw.includes("@") && !raw.includes(" ")) return raw;
  return fallback || "";
}

async function sendOtpEmail({ to, otp, purpose = "login", recipientName = "" }) {
  const cfg = getMailConfig();
  if (!cfg.resendApiKey && (!cfg.smtpUser || !cfg.smtpPass)) {
    const err = new Error(
      "Real-time email delivery is not configured on the server. Set EMAIL_USER & EMAIL_PASS (Gmail App Password) or RESEND_API_KEY in environment variables."
    );
    err.status = 503;
    err.code = "EMAIL_NOT_CONFIGURED";
    throw err;
  }

  const copy = getOtpCopy(purpose);
  const greeting = recipientName ? `Hi ${recipientName},` : "Hi there,";
  const textBody = [
    greeting,
    "",
    copy.intro,
    "",
    `Verification code: ${otp}`,
    "",
    "This code is valid for 10 minutes.",
    "If you did not request this email, you can safely ignore it.",
    "",
    "K.P.K Sea Foods / MarinaMarket Fish Market",
    "89/20, Arunachallam St, Chintadripet, Chennai, Tamil Nadu 600002"
  ].join("\n");

  const htmlBody = `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; color: #1f2937; line-height: 1.55;">
      <div style="font-size: 16px; font-weight: 700; color: #111827; padding-bottom: 12px; border-bottom: 1px solid #e5e7eb; margin-bottom: 18px;">
        K.P.K Sea Foods &middot; ${copy.heading}
      </div>
      <p style="margin: 0 0 12px; font-size: 14px;">${greeting}</p>
      <p style="margin: 0 0 16px; font-size: 14px; color: #374151;">${copy.intro}</p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 18px; text-align: center; margin: 0 0 16px;">
        <span style="font-family: 'Courier New', Courier, monospace; font-size: 28px; font-weight: 700; letter-spacing: 5px; color: #0f172a;">${otp}</span>
      </div>
      <p style="margin: 0 0 16px; font-size: 13px; color: #4b5563;">
        This code expires in 10 minutes. If you did not request this verification, you can safely ignore this message.
      </p>
      <div style="padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280;">
        K.P.K Sea Foods / MarinaMarket Fish Market<br />
        89/20, Arunachallam St, Chintadripet, Chennai, Tamil Nadu 600002
      </div>
    </div>
  `;

  if (cfg.resendApiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: cfg.mailFrom || "K.P.K Sea Foods <onboarding@resend.dev>",
        reply_to: extractAddress(cfg.mailFrom, cfg.smtpUser) || undefined,
        to: [to],
        subject: copy.subject,
        text: textBody,
        html: htmlBody
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`Failed to send verification email (${res.status}): ${errText}`);
      err.status = 502;
      throw err;
    }
    return { provider: "resend" };
  }

  const transporter = getTransporter();
  const replyAddress = extractAddress(cfg.mailFrom, cfg.smtpUser);
  try {
    await transporter.sendMail({
      from: cfg.mailFrom || cfg.smtpUser,
      replyTo: replyAddress || undefined,
      to,
      subject: copy.subject,
      text: textBody,
      html: htmlBody,
      headers: {
        "X-Auto-Response-Suppress": "OOF, AutoReply"
      }
    });
  } catch (smtpErr) {
    const err = new Error(
      smtpErr && smtpErr.code === "EAUTH"
        ? "SMTP login failed. Check EMAIL_USER and make sure EMAIL_PASS is a valid 16-character Gmail App Password."
        : `Failed to send verification email: ${(smtpErr && smtpErr.message) || "SMTP error"}`
    );
    err.status = 502;
    throw err;
  }
  return { provider: "smtp" };
}

module.exports = {
  getMailConfig,
  getTransporter,
  isEmailConfigured,
  sendOtpEmail
};
