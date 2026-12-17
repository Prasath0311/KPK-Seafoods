const express = require("express");
const bcrypt = require("bcryptjs");
const { query } = require("../config/db");
const { mapUser, mapOrder, mapPromoOffer } = require("../models/mappers");
const { signToken, requireCustomer, requirePermission } = require("../middleware/auth");
const { doesOrderBelongToCustomer, getOrdersForCustomerRow } = require("../utils/customerOrders");
const { ALL_ADMIN_PERMISSIONS, normalizePermissions } = require("../utils/adminPermissions");
const { normalizeEmail, validateEmailSyntax, verifyRealEmailDomain } = require("../utils/emailValidator");
const { issueEmailOtp, verifyEmailOtp } = require("../utils/emailOtp");
const { isEmailConfigured } = require("../utils/mailer");

const router = express.Router();

const OTP_PURPOSES = new Set(["signup", "login", "reset", "admin-login", "admin-reset"]);

function buildAdminSessionPayload(userRow, fallbackEmail = "") {
  const cleanEmail = normalizeEmail((userRow && userRow.email) || fallbackEmail);
  const isSuper = !userRow || Boolean(userRow.is_super_admin) || userRow.role === "admin";
  const resolvedPerms = isSuper
    ? ALL_ADMIN_PERMISSIONS
    : normalizePermissions(userRow.permissions);
  const tokenRole = isSuper ? "admin" : "staff";
  const sub = userRow ? String(userRow.id) : "admin";
  const name = (userRow && userRow.name) || "Owner";

  const token = signToken(
    {
      sub,
      email: cleanEmail,
      name,
      role: tokenRole,
      isSuperAdmin: isSuper
    },
    "12h"
  );

  return {
    token,
    admin: {
      id: sub,
      name,
      email: cleanEmail,
      role: tokenRole,
      isSuperAdmin: isSuper,
      permissions: resolvedPerms,
      ts: Date.now()
    }
  };
}

router.post("/email-otp/send", async (req, res) => {
  try {
    const { email, purpose = "login" } = req.body || {};
    if (!OTP_PURPOSES.has(purpose)) {
      return res.status(400).json({ error: "Invalid OTP purpose" });
    }

    const syntax = validateEmailSyntax(email);
    if (!syntax.valid) {
      return res.status(400).json({ error: syntax.error });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        error:
          "Real-time email delivery is not configured on the server. Set EMAIL_USER & EMAIL_PASS (Gmail App Password) or RESEND_API_KEY in environment variables."
      });
    }

    const domainCheck = await verifyRealEmailDomain(syntax.email);
    if (!domainCheck.valid) {
      return res.status(400).json({ error: domainCheck.error });
    }
    const cleanEmail = domainCheck.email;
    let recipientName = "";

    if (purpose === "signup") {
      const existing = await query("SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1", [cleanEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({
          error: "An account with this email already exists. Only one account can be used per email."
        });
      }
    } else if (purpose === "login" || purpose === "reset") {
      const found = await query(
        "SELECT id, name FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1",
        [cleanEmail]
      );
      if (!found.rows[0]) {
        return res.status(404).json({
          error: "No customer account found for this email address."
        });
      }
      recipientName = found.rows[0].name || "";
    } else {
      const found = await query(
        "SELECT id, name FROM users WHERE LOWER(email) = $1 AND role IN ('admin', 'staff') LIMIT 1",
        [cleanEmail]
      );
      const configuredAdminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
      if (!found.rows[0] && cleanEmail !== configuredAdminEmail) {
        return res.status(404).json({
          error: "No administrator or staff account found for this email address."
        });
      }
      recipientName = (found.rows[0] && found.rows[0].name) || "Portal User";
    }

    await issueEmailOtp(cleanEmail, purpose, recipientName);
    return res.json({
      ok: true,
      message: `6-digit verification OTP sent to ${cleanEmail}. Check your inbox (and spam folder).`
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Failed to send OTP email" });
  }
});

router.post("/register", async (req, res) => {
  try {
    const { name, phone, email, address, pincode, password, confirmPassword, otp } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }
    if (confirmPassword !== undefined && String(password) !== String(confirmPassword)) {
      return res.status(400).json({ error: "Password and Confirm Password must match" });
    }

    const domainCheck = await verifyRealEmailDomain(email);
    if (!domainCheck.valid) {
      return res.status(400).json({ error: domainCheck.error });
    }
    const cleanEmail = domainCheck.email;

    const existing = await query("SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1", [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: "An account with this email already exists. Only one account can be used per email."
      });
    }

    await verifyEmailOtp(cleanEmail, "signup", otp);

    const passwordHash = await bcrypt.hash(String(password), 10);
    const created = await query(
      `INSERT INTO users (name, phone, email, address, pincode, password_hash, role, provider)
       VALUES ($1,$2,$3,$4,$5,$6,'customer','local')
       RETURNING *`,
      [
        String(name).trim(),
        String(phone || "").trim(),
        cleanEmail,
        String(address || "").trim(),
        String(pincode || "").trim(),
        passwordHash
      ]
    );

    const user = mapUser(created.rows[0]);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.status(201).json({ token, user });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Registration failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, identifier, password } = req.body || {};
    const rawEmail = email !== undefined ? email : identifier;
    if (!rawEmail || !password) {
      return res.status(400).json({ error: "Email address and password are required" });
    }

    const syntax = validateEmailSyntax(rawEmail);
    if (!syntax.valid) {
      return res.status(400).json({ error: "Please sign in with your registered email address." });
    }
    const cleanEmail = syntax.email;

    const found = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1",
      [cleanEmail]
    );
    const row = found.rows[0];
    if (!row || !row.password_hash) {
      return res.status(401).json({
        error: "Invalid email or password. Try Forgot Password / Email OTP if you need help signing in."
      });
    }

    const match = await bcrypt.compare(String(password), row.password_hash);
    if (!match) {
      return res.status(401).json({ error: "Incorrect password. Please try again." });
    }

    const user = mapUser(row);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.json({ token, user });
  } catch (err) {
    return res.status(500).json({ error: "Login failed", details: err.message });
  }
});

router.post("/email-otp/login", async (req, res) => {
  try {
    const { email, otp } = req.body || {};
    const syntax = validateEmailSyntax(email);
    if (!syntax.valid) return res.status(400).json({ error: syntax.error });

    const found = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1",
      [syntax.email]
    );
    const row = found.rows[0];
    if (!row) {
      return res.status(404).json({ error: "No customer account found with this email address." });
    }

    await verifyEmailOtp(syntax.email, ["login", "reset"], otp);

    const user = mapUser(row);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.json({ token, user });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Email OTP login failed" });
  }
});

router.post("/password/reset", async (req, res) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body || {};
    const syntax = validateEmailSyntax(email);
    if (!syntax.valid) return res.status(400).json({ error: syntax.error });

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters" });
    }
    if (String(newPassword) !== String(confirmPassword || "")) {
      return res.status(400).json({ error: "New password and Confirm password must match" });
    }

    const found = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1",
      [syntax.email]
    );
    const row = found.rows[0];
    if (!row) {
      return res.status(404).json({ error: "No customer account found with this email address." });
    }

    await verifyEmailOtp(syntax.email, ["reset", "login"], otp);

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    const updated = await query(
      `UPDATE users
       SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [passwordHash, row.id]
    );

    const user = mapUser(updated.rows[0]);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.json({ ok: true, token, user, message: "Password updated and signed in!" });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Failed to reset password" });
  }
});

router.post("/change-password", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(404).json({ error: "User not found" });

    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!newPassword || !confirmPassword) {
      return res.status(400).json({ error: "New password and confirm password are required" });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters" });
    }
    if (String(newPassword) !== String(confirmPassword)) {
      return res.status(400).json({ error: "New password and Confirm password must match" });
    }

    const found = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [userId]);
    const row = found.rows[0];
    if (!row) return res.status(404).json({ error: "User not found" });

    if (row.password_hash) {
      if (!currentPassword) {
        return res.status(400).json({ error: "Current password is required" });
      }
      const ok = await bcrypt.compare(String(currentPassword), row.password_hash);
      if (!ok) {
        return res.status(401).json({ error: "Current password is incorrect" });
      }
    }

    const nextHash = await bcrypt.hash(String(newPassword), 10);
    await query(
      "UPDATE users SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW() WHERE id = $2",
      [nextHash, userId]
    );
    return res.json({ ok: true, message: "Password updated successfully!" });
  } catch (err) {
    return res.status(500).json({ error: "Failed to change password" });
  }
});

router.post("/otp/send", (_req, res) => {
  return res.status(410).json({
    error: "Legacy demo OTP is disabled. Use your real email address to receive a 6-digit OTP."
  });
});

router.post("/otp/verify", (_req, res) => {
  return res.status(410).json({
    error: "Legacy demo OTP is disabled. Use /api/auth/email-otp/login instead."
  });
});

router.post("/google", (_req, res) => {
  return res.status(410).json({
    error: "Quick Google account bypass is disabled. Please sign in with your verified email."
  });
});

router.get("/me", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(404).json({ error: "User not found" });
    const found = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [userId]);
    if (!found.rows[0]) return res.status(404).json({ error: "User not found" });
    return res.json({ user: mapUser(found.rows[0]) });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load profile" });
  }
});

router.patch("/me", requireCustomer, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    if (!Number.isFinite(userId)) return res.status(404).json({ error: "User not found" });
    const { name, phone, address, pincode } = req.body || {};

    const existing = await query("SELECT * FROM users WHERE id = $1 AND role = 'customer' LIMIT 1", [userId]);
    if (!existing.rows[0]) return res.status(404).json({ error: "User not found" });
    const cur = existing.rows[0];

    const nextName = name !== undefined && String(name).trim() ? String(name).trim() : cur.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : cur.phone;
    const nextAddress = address !== undefined ? String(address).trim() : (cur.address || "");
    const nextPin = pincode !== undefined ? String(pincode).trim() : (cur.pincode || "");

    const updated = await query(
      `UPDATE users SET name = $1, phone = $2, address = $3, pincode = $4, updated_at = NOW() WHERE id = $5 RETURNING *`,
      [nextName, nextPhone, nextAddress, nextPin, userId]
    );
    return res.json({ user: mapUser(updated.rows[0]) });
  } catch (err) {
    return res.status(500).json({ error: "Failed to update profile" });
  }
});

router.get("/customers", requirePermission("customers", "read"), async (_req, res) => {
  try {
    const [custRes, ordRes] = await Promise.all([
      query(
        "SELECT id, name, phone, email, address, pincode, avatar, role, provider, created_at FROM users WHERE role = 'customer' ORDER BY created_at DESC"
      ),
      query("SELECT id, phone, total, items, status, user_id, user_email FROM orders")
    ]);
    const allOrders = ordRes.rows;
    return res.json(
      custRes.rows.map((u) => {
        const owned = allOrders.filter((o) => doesOrderBelongToCustomer(o, u));
        const activeOwned = owned.filter((o) => !["Cancelled", "Rejected"].includes(o.status));
        const totalSpent = activeOwned.reduce((s, o) => s + (Number(o.total) || 0), 0);
        const purchasedQty = activeOwned.reduce(
          (sum, o) =>
            sum +
            (Array.isArray(o.items) ? o.items : []).reduce((qs, it) => qs + Math.max(0, Number(it && it.qty) || 0), 0),
          0
        );
        return {
          ...mapUser(u),
          createdAt: u.created_at,
          ordersCount: owned.length,
          totalSpent,
          purchasedQty
        };
      })
    );
  } catch (err) {
    return res.status(500).json({ error: "Failed to load customers" });
  }
});

router.get("/customers/:id", requirePermission("customers", "read"), async (req, res) => {
  try {
    const custId = Number(req.params.id);
    if (!Number.isFinite(custId)) return res.status(404).json({ error: "Customer not found" });
    const found = await query(
      "SELECT id, name, phone, email, address, pincode, avatar, role, provider, created_at FROM users WHERE id = $1 AND role = 'customer' LIMIT 1",
      [custId]
    );
    const u = found.rows[0];
    if (!u) return res.status(404).json({ error: "Customer not found" });

    const customerOrders = await getOrdersForCustomerRow(u);
    const totalSpent = customerOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const offersRes = await query(
      `SELECT * FROM promo_offers
       WHERE scope = 'customer'
         AND (customer_id = $1 OR ($2 <> '' AND LOWER(customer_email) = $2))
       ORDER BY created_at DESC`,
      [u.id, String(u.email || "").toLowerCase()]
    );
    return res.json({
      customer: {
        ...mapUser(u),
        createdAt: u.created_at,
        ordersCount: customerOrders.length,
        totalSpent
      },
      orders: customerOrders.map(mapOrder),
      offers: offersRes.rows.map(mapPromoOffer)
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load customer details" });
  }
});

router.delete("/customers/:id", requirePermission("customers", "delete"), async (req, res) => {
  try {
    const custId = Number(req.params.id);
    if (!Number.isFinite(custId)) return res.status(404).json({ error: "Customer not found" });
    const deleted = await query(
      "DELETE FROM users WHERE id = $1 AND role = 'customer' RETURNING id",
      [custId]
    );
    if (deleted.rows.length === 0) return res.status(404).json({ error: "Customer not found" });
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return res.status(500).json({ error: "Failed to delete customer" });
  }
});

router.post("/admin/login", async (req, res) => {
  try {
    const { email, passcode } = req.body || {};
    const syntax = validateEmailSyntax(email);
    const cleanPass = String(passcode || "").trim();
    if (!syntax.valid || !cleanPass) {
      return res.status(400).json({ error: "Valid admin email and passcode are required" });
    }
    const cleanEmail = syntax.email;

    const portalFound = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [cleanEmail]
    );
    const portalUser = portalFound.rows[0] || null;

    if (portalUser && portalUser.password_hash) {
      const passMatch = await bcrypt.compare(cleanPass, portalUser.password_hash);
      if (passMatch) {
        return res.json(buildAdminSessionPayload(portalUser, cleanEmail));
      }
    }

    const configuredAdminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
    const allowedPasscodes = String(process.env.ADMIN_PASSCODES || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const canUseEnvPasscode =
      Boolean(configuredAdminEmail) &&
      cleanEmail === configuredAdminEmail &&
      allowedPasscodes.includes(cleanPass) &&
      (!portalUser || !portalUser.password_changed_at);

    if (canUseEnvPasscode) {
      return res.json(buildAdminSessionPayload(portalUser, cleanEmail));
    }

    return res.status(401).json({ error: "Invalid admin email or passcode" });
  } catch (err) {
    return res.status(500).json({ error: "Admin login failed", details: err.message });
  }
});

router.post("/admin/email-otp/login", async (req, res) => {
  try {
    const { email, otp } = req.body || {};
    const syntax = validateEmailSyntax(email);
    if (!syntax.valid) return res.status(400).json({ error: syntax.error });

    const cleanEmail = syntax.email;
    const configuredAdminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
    const portalFound = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [cleanEmail]
    );
    const portalUser = portalFound.rows[0] || null;
    if (!portalUser && cleanEmail !== configuredAdminEmail) {
      return res.status(404).json({ error: "No administrator or staff account found for this email." });
    }

    await verifyEmailOtp(cleanEmail, ["admin-login", "admin-reset"], otp);
    return res.json(buildAdminSessionPayload(portalUser, cleanEmail));
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Admin email OTP login failed" });
  }
});

router.post("/admin/password/reset", async (req, res) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body || {};
    const syntax = validateEmailSyntax(email);
    if (!syntax.valid) return res.status(400).json({ error: syntax.error });
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters" });
    }
    if (String(newPassword) !== String(confirmPassword || "")) {
      return res.status(400).json({ error: "New password and Confirm password must match" });
    }

    const cleanEmail = syntax.email;
    const configuredAdminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
    let portalFound = await query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [cleanEmail]
    );
    let portalUser = portalFound.rows[0] || null;
    if (!portalUser && cleanEmail !== configuredAdminEmail) {
      return res.status(404).json({ error: "No administrator or staff account found for this email." });
    }

    await verifyEmailOtp(cleanEmail, ["admin-reset", "admin-login"], otp);

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    if (portalUser) {
      const updated = await query(
        `UPDATE users
         SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [passwordHash, portalUser.id]
      );
      portalUser = updated.rows[0];
    } else {
      const created = await query(
        `INSERT INTO users (name, email, phone, pincode, password_hash, role, provider, is_super_admin, password_changed_at)
         VALUES ('Owner', $1, '', '', $2, 'admin', 'local', TRUE, NOW())
         RETURNING *`,
        [cleanEmail, passwordHash]
      );
      portalUser = created.rows[0];
    }

    return res.json({
      ok: true,
      message: "Portal password updated and signed in!",
      ...buildAdminSessionPayload(portalUser, cleanEmail)
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "Failed to reset portal password" });
  }
});

module.exports = router;
