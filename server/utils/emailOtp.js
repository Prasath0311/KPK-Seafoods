const crypto = require("crypto");
const { query } = require("../config/db");
const { sendOtpEmail } = require("./mailer");

function getOtpHash(email, purpose, otp) {
  const secret = process.env.JWT_SECRET || "marinamarket_kpk_seafoods_jwt_secret_2026";
  return crypto
    .createHash("sha256")
    .update(`${String(email).toLowerCase()}:${purpose}:${String(otp).trim()}:${secret}`)
    .digest("hex");
}

async function issueEmailOtp(email, purpose, recipientName = "") {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const recent = await query(
    `SELECT created_at FROM email_otps
     WHERE LOWER(email) = $1 AND purpose = $2 AND used_at IS NULL
       AND created_at > NOW() - INTERVAL '25 seconds'
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail, purpose]
  );
  if (recent.rows.length > 0) {
    const err = new Error("Please wait 25 seconds before requesting another 6-digit OTP.");
    err.status = 429;
    throw err;
  }

  await query(
    "DELETE FROM email_otps WHERE LOWER(email) = $1 AND purpose = $2 AND used_at IS NULL",
    [cleanEmail, purpose]
  );

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = getOtpHash(cleanEmail, purpose, otp);

  const inserted = await query(
    `INSERT INTO email_otps (email, purpose, otp_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')
     RETURNING id`,
    [cleanEmail, purpose, otpHash]
  );

  const otpId = inserted.rows[0] && inserted.rows[0].id;
  try {
    await sendOtpEmail({ to: cleanEmail, otp, purpose, recipientName });
  } catch (mailErr) {
    if (otpId) {
      await query("DELETE FROM email_otps WHERE id = $1", [otpId]).catch(() => {});
    }
    throw mailErr;
  }
}

async function verifyEmailOtp(email, purposes, otp) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanOtp = String(otp || "").trim();
  const allowedPurposes = Array.isArray(purposes) ? purposes : [purposes];

  if (!/^\d{6}$/.test(cleanOtp)) {
    const err = new Error("Please enter the 6-digit OTP sent to your email.");
    err.status = 400;
    throw err;
  }

  const found = await query(
    `SELECT * FROM email_otps
     WHERE LOWER(email) = $1
       AND purpose = ANY($2::text[])
       AND used_at IS NULL
       AND expires_at > NOW()
     ORDER BY created_at DESC
     LIMIT 1`,
    [cleanEmail, allowedPurposes]
  );
  const row = found.rows[0];
  if (!row) {
    const err = new Error("6-digit OTP is missing or expired. Please request a new code.");
    err.status = 400;
    throw err;
  }

  if (Number(row.attempts) >= 5) {
    const err = new Error("Too many incorrect OTP attempts. Please request a new 6-digit code.");
    err.status = 429;
    throw err;
  }

  const expectedHash = getOtpHash(cleanEmail, row.purpose, cleanOtp);
  if (expectedHash !== row.otp_hash) {
    await query("UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1", [row.id]);
    const err = new Error("Incorrect 6-digit OTP. Please check your inbox and try again.");
    err.status = 401;
    throw err;
  }

  await query("UPDATE email_otps SET used_at = NOW() WHERE id = $1", [row.id]);
  return true;
}

module.exports = {
  issueEmailOtp,
  verifyEmailOtp
};
