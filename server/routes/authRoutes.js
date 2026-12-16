const express = require("express");
const bcrypt = require("bcryptjs");
const { query } = require("../config/db");
const { mapUser, mapOrder } = require("../models/mappers");
const { signToken, requireCustomer, requirePermission } = require("../middleware/auth");
const { doesOrderBelongToCustomer, getOrdersForCustomerRow } = require("../utils/customerOrders");
const { ALL_ADMIN_PERMISSIONS, normalizePermissions } = require("../utils/adminPermissions");

const router = express.Router();
const otpStore = new Map();

function normalizePhone(phone) {
  return String(phone || "").replace(/[^\d+]/g, "").trim();
}

router.post("/register", async (req, res) => {
  try {
    const { name, phone, email, address, pincode, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = await query("SELECT id FROM users WHERE email = $1 LIMIT 1", [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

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
    return res.status(500).json({ error: "Registration failed", details: err.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ error: "Email/phone and password are required" });
    }

    const rawId = String(identifier).trim();
    const cleanEmail = rawId.toLowerCase();
    const cleanPhone = normalizePhone(rawId);

    const found = rawId.includes("@")
      ? await query("SELECT * FROM users WHERE email = $1 LIMIT 1", [cleanEmail])
      : await query(
          "SELECT * FROM users WHERE phone = $1 OR phone = $2 OR email = $3 LIMIT 1",
          [rawId, cleanPhone, cleanEmail]
        );

    const row = found.rows[0];
    if (!row || !row.password_hash) {
      return res.status(401).json({
        error: "Invalid credentials. Please check your email/mobile or create an account."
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

router.post("/otp/send", async (req, res) => {
  const { phone } = req.body || {};
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone || cleanPhone.length < 6) {
    return res.status(400).json({ error: "Please enter a valid mobile number" });
  }
  otpStore.set(cleanPhone, { code: "1234", expiresAt: Date.now() + 10 * 60 * 1000 });
  return res.json({ ok: true, message: "Demo OTP 1234 sent to your mobile!", demoOtp: "1234" });
});

router.post("/otp/verify", async (req, res) => {
  try {
    const { phone, otp } = req.body || {};
    const rawPhone = String(phone || "").trim();
    const cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone || String(otp || "").trim() !== "1234") {
      return res.status(401).json({ error: "Enter demo OTP 1234 to sign in" });
    }

    let found = await query(
      "SELECT * FROM users WHERE phone = $1 OR phone = $2 LIMIT 1",
      [rawPhone, cleanPhone]
    );
    let row = found.rows[0];

    if (!row) {
      const genEmail = `member.${cleanPhone.replace(/\D+/g, "").slice(-6)}@marinamarket.in`;
      const existingEmail = await query("SELECT * FROM users WHERE email = $1 LIMIT 1", [genEmail]);
      if (existingEmail.rows[0]) {
        row = existingEmail.rows[0];
      } else {
        const created = await query(
          `INSERT INTO users (name, phone, email, address, pincode, role, provider)
           VALUES ($1,$2,$3,'','','customer','otp')
           RETURNING *`,
          ["Seafood Member", rawPhone, genEmail]
        );
        row = created.rows[0];
      }
    }

    otpStore.delete(cleanPhone);
    const user = mapUser(row);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.json({ token, user });
  } catch (err) {
    return res.status(500).json({ error: "OTP verification failed", details: err.message });
  }
});

router.post("/google", async (req, res) => {
  try {
    const { name, email, phone } = req.body || {};
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const fallbackName = cleanEmail
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

    let found = await query("SELECT * FROM users WHERE email = $1 LIMIT 1", [cleanEmail]);
    let row = found.rows[0];

    if (!row) {
      const created = await query(
        `INSERT INTO users (name, email, phone, address, pincode, avatar, role, provider)
         VALUES ($1,$2,$3,'','','','customer','google')
         RETURNING *`,
        [String(name || fallbackName).trim(), cleanEmail, String(phone || "").trim()]
      );
      row = created.rows[0];
    }

    const user = mapUser(row);
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return res.json({ token, user });
  } catch (err) {
    return res.status(500).json({ error: "Google sign-in failed", details: err.message });
  }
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
      query("SELECT id, phone, total, status, user_id, user_email FROM orders")
    ]);
    const allOrders = ordRes.rows;
    return res.json(
      custRes.rows.map((u) => {
        const owned = allOrders.filter((o) => doesOrderBelongToCustomer(o, u));
        const totalSpent = owned.reduce((s, o) => s + (Number(o.total) || 0), 0);
        return {
          ...mapUser(u),
          createdAt: u.created_at,
          ordersCount: owned.length,
          totalSpent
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
    return res.json({
      customer: {
        ...mapUser(u),
        createdAt: u.created_at,
        ordersCount: customerOrders.length,
        totalSpent
      },
      orders: customerOrders.map(mapOrder)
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
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(passcode || "").trim();
    if (!cleanEmail || !cleanPass) {
      return res.status(400).json({ error: "Admin email and passcode are required" });
    }

    const configuredAdminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const allowedPasscodes = String(process.env.ADMIN_PASSCODES || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const matchesEnvSuperAdmin =
      Boolean(configuredAdminEmail) &&
      cleanEmail === configuredAdminEmail &&
      allowedPasscodes.includes(cleanPass);

    if (matchesEnvSuperAdmin) {
      const token = signToken(
        { sub: "admin", email: cleanEmail, name: "Owner", role: "admin", isSuperAdmin: true },
        "12h"
      );
      return res.json({
        token,
        admin: {
          id: "admin",
          name: "Owner",
          email: cleanEmail,
          role: "admin",
          isSuperAdmin: true,
          permissions: ALL_ADMIN_PERMISSIONS,
          ts: Date.now()
        }
      });
    }

    const portalFound = await query(
      "SELECT * FROM users WHERE email = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [cleanEmail]
    );
    const portalUser = portalFound.rows[0];
    if (!portalUser || !portalUser.password_hash) {
      return res.status(401).json({ error: "Invalid admin email or passcode" });
    }

    const passMatch = await bcrypt.compare(cleanPass, portalUser.password_hash);
    if (!passMatch) {
      return res.status(401).json({ error: "Invalid admin email or passcode" });
    }

    const isSuper = Boolean(portalUser.is_super_admin) || portalUser.role === "admin";
    const resolvedPerms = isSuper
      ? ALL_ADMIN_PERMISSIONS
      : normalizePermissions(portalUser.permissions);
    const tokenRole = isSuper ? "admin" : "staff";

    const token = signToken(
      {
        sub: String(portalUser.id),
        email: cleanEmail,
        name: portalUser.name,
        role: tokenRole,
        isSuperAdmin: isSuper
      },
      "12h"
    );

    return res.json({
      token,
      admin: {
        id: String(portalUser.id),
        name: portalUser.name,
        email: cleanEmail,
        role: tokenRole,
        isSuperAdmin: isSuper,
        permissions: resolvedPerms,
        ts: Date.now()
      }
    });
  } catch (err) {
    return res.status(500).json({ error: "Admin login failed", details: err.message });
  }
});

module.exports = router;
