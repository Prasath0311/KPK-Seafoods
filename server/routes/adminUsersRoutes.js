const express = require("express");
const bcrypt = require("bcryptjs");
const { query } = require("../config/db");
const {
  requireAdmin,
  requirePermission
} = require("../middleware/auth");
const {
  ADMIN_MODULES,
  ALL_ADMIN_PERMISSIONS,
  normalizePermissions,
  clampPermissionsToGrantersScope
} = require("../utils/adminPermissions");

const router = express.Router();

function mapPortalUser(row) {
  const isSuper = Boolean(row.is_super_admin) || row.role === "admin";
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    role: row.role,
    isSuperAdmin: isSuper,
    permissions: isSuper ? ALL_ADMIN_PERMISSIONS : normalizePermissions(row.permissions),
    createdAt: row.created_at
  };
}

router.get("/me", requireAdmin, (req, res) => {
  res.json({
    admin: req.adminContext,
    modules: ADMIN_MODULES
  });
});

router.get("/users", requirePermission("users", "read"), async (_req, res) => {
  try {
    const result = await query(
      `SELECT id, name, email, phone, role, permissions, is_super_admin, created_at
       FROM users
       WHERE role IN ('admin', 'staff')
       ORDER BY is_super_admin DESC, created_at DESC`
    );
    return res.json({
      users: result.rows.map(mapPortalUser),
      modules: ADMIN_MODULES
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load portal users" });
  }
});

router.post("/users", requirePermission("users", "create"), async (req, res) => {
  try {
    const { name, email, phone, password, permissions } = req.body || {};
    const cleanName = String(name || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "").trim();
    if (!cleanName || !cleanEmail || !cleanPass) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (cleanPass.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    const existing = await query("SELECT id FROM users WHERE email = $1 LIMIT 1", [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

    const finalPerms = clampPermissionsToGrantersScope(permissions, req.adminContext);
    const hasAnyRead = Object.values(finalPerms).some((p) => p && p.read);
    if (!hasAnyRead) {
      return res.status(400).json({ error: "Select at least one accessible section (Read permission)." });
    }

    const passwordHash = await bcrypt.hash(cleanPass, 10);
    const created = await query(
      `INSERT INTO users (name, phone, email, password_hash, role, provider, permissions, is_super_admin)
       VALUES ($1,$2,$3,$4,'staff','local',$5::jsonb,FALSE)
       RETURNING id, name, email, phone, role, permissions, is_super_admin, created_at`,
      [cleanName, String(phone || "").trim(), cleanEmail, passwordHash, JSON.stringify(finalPerms)]
    );

    return res.status(201).json(mapPortalUser(created.rows[0]));
  } catch (err) {
    return res.status(500).json({ error: "Failed to create portal user", details: err.message });
  }
});

router.put("/users/:id", requirePermission("users", "edit"), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId)) return res.status(404).json({ error: "Portal user not found" });

    const found = await query(
      "SELECT * FROM users WHERE id = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [targetId]
    );
    const cur = found.rows[0];
    if (!cur) return res.status(404).json({ error: "Portal user not found" });
    if (Boolean(cur.is_super_admin) || cur.role === "admin") {
      return res.status(403).json({ error: "Super Administrator account cannot be modified here" });
    }

    const { name, phone, password, permissions } = req.body || {};
    const nextName = name !== undefined && String(name).trim() ? String(name).trim() : cur.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : (cur.phone || "");

    let nextPerms = cur.permissions;
    if (permissions !== undefined) {
      nextPerms = clampPermissionsToGrantersScope(permissions, req.adminContext);
      const hasAnyRead = Object.values(nextPerms).some((p) => p && p.read);
      if (!hasAnyRead) {
        return res.status(400).json({ error: "Select at least one accessible section (Read permission)." });
      }
    }

    let nextHash = cur.password_hash;
    if (password !== undefined && String(password).trim()) {
      const cleanPass = String(password).trim();
      if (cleanPass.length < 6) {
        return res.status(400).json({ error: "New password must be at least 6 characters" });
      }
      nextHash = await bcrypt.hash(cleanPass, 10);
    }

    const updated = await query(
      `UPDATE users
       SET name = $1, phone = $2, password_hash = $3, permissions = $4::jsonb, updated_at = NOW()
       WHERE id = $5
       RETURNING id, name, email, phone, role, permissions, is_super_admin, created_at`,
      [nextName, nextPhone, nextHash, JSON.stringify(nextPerms), targetId]
    );

    return res.json(mapPortalUser(updated.rows[0]));
  } catch (err) {
    return res.status(500).json({ error: "Failed to update portal user", details: err.message });
  }
});

router.delete("/users/:id", requirePermission("users", "delete"), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId)) return res.status(404).json({ error: "Portal user not found" });
    if (req.adminContext && String(req.adminContext.id) === String(targetId)) {
      return res.status(400).json({ error: "You cannot delete your own logged-in account" });
    }

    const found = await query(
      "SELECT id, role, is_super_admin FROM users WHERE id = $1 AND role IN ('admin', 'staff') LIMIT 1",
      [targetId]
    );
    if (!found.rows[0]) return res.status(404).json({ error: "Portal user not found" });
    if (Boolean(found.rows[0].is_super_admin) || found.rows[0].role === "admin") {
      return res.status(403).json({ error: "Super Administrator cannot be deleted" });
    }

    await query("DELETE FROM users WHERE id = $1 AND role = 'staff'", [targetId]);
    return res.json({ ok: true, id: String(targetId) });
  } catch (err) {
    return res.status(500).json({ error: "Failed to delete portal user" });
  }
});

module.exports = router;
