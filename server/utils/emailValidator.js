const dns = require("dns").promises;

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

const BLOCKED_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "invalid.com",
  "localhost",
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "yopmail.com",
  "trashmail.com",
  "fakeinbox.com",
  "sharklasers.com",
  "throwawaymail.com",
  "dispostable.com",
  "getnada.com"
]);

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function validateEmailSyntax(raw) {
  const email = normalizeEmail(raw);
  if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
    return { valid: false, email, error: "Please enter a valid email address." };
  }
  const domain = email.split("@")[1] || "";
  if (!domain || domain.includes("..") || BLOCKED_DOMAINS.has(domain)) {
    return {
      valid: false,
      email,
      error: "Disposable or placeholder email domains are not allowed. Please use your real email address."
    };
  }
  return { valid: true, email, domain };
}

async function verifyRealEmailDomain(raw) {
  const syntax = validateEmailSyntax(raw);
  if (!syntax.valid) return syntax;

  const { email, domain } = syntax;
  const timeout = new Promise((resolve) => setTimeout(() => resolve("TIMEOUT"), 4000));

  try {
    const mxResult = await Promise.race([dns.resolveMx(domain), timeout]);
    if (mxResult === "TIMEOUT") {
      return {
        valid: false,
        email,
        error: "Could not verify email domain mail servers right now. Please try again."
      };
    }
    if (Array.isArray(mxResult) && mxResult.length > 0 && mxResult.some((r) => r && r.exchange)) {
      return { valid: true, email, domain };
    }
  } catch (err) {
    if (err && (err.code === "ENOTFOUND" || err.code === "ENODATA" || err.code === "EREFUSED")) {
      try {
        const aRecords = await Promise.race([dns.resolve4(domain), timeout]);
        if (Array.isArray(aRecords) && aRecords.length > 0) {
          return { valid: true, email, domain };
        }
      } catch (_) {}
      return {
        valid: false,
        email,
        error: "This email domain cannot receive emails. Please enter a real active email address."
      };
    }
    return {
      valid: false,
      email,
      error: "Unable to verify email domain DNS records. Please check your email spelling."
    };
  }

  return {
    valid: false,
    email,
    error: "This email domain has no active mail server records."
  };
}

module.exports = {
  normalizeEmail,
  validateEmailSyntax,
  verifyRealEmailDomain
};
