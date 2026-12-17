const jwt = require("jsonwebtoken");
const { query } = require("../config/db");
const {
  ALL_ADMIN_PERMISSIONS,
  normalizePermissions,
  hasModulePermission
} = require("../utils/adminPermissions");

function getJwtSecret() {
  return process.env.JWT_SECRET || "marinamarket_kpk_seafoods_jwt_secret_2026";
}

function signToken(payload, expiresIn = "7d") {
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    req.user = jwt.verify(token, getJwtSecret());
  } catch (_) {
    req.user = null;
  }
  return next();
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  try {
    req.user = jwt.verify(token, getJwtSecret());
    return next();
  } catch (_) {
    return res.status(401).json({ error: "Invalid or expired session token" });
  }
}

async function resolvePortalAdminContext(decoded) {
  if (!decoded || (decoded.role !== "admin" && decoded.role !== "staff")) {
    return null;
  }
  if (decoded.sub === "admin" || decoded.isSuperAdmin) {
    return {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name || "Store Administrator",
      role: "admin",
      isSuperAdmin: true,
      permissions: ALL_ADMIN_PERMISSIONS
    };
  }
  const userId = Number(decoded.sub);
  if (!Number.isFinite(userId)) return null;
  const found = await query(
    "SELECT id, name, email, role, permissions, is_super_admin FROM users WHERE id = $1 AND role IN ('admin', 'staff') LIMIT 1",
    [userId]
  );
  const row = found.rows[0];
  if (!row) return null;
  const isSuper = Boolean(row.is_super_admin) || row.role === "admin";
  return {
    id: String(row.id),
    email: row.email,
    name: row.name,
    role: row.role,
    isSuperAdmin: isSuper,
    permissions: isSuper ? ALL_ADMIN_PERMISSIONS : normalizePermissions(row.permissions)
  };
}

function requireRole(...roles) {
  return (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: roles.includes("admin") ? "Admin authentication required" : "Authentication required"
      });
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      if (!decoded || !roles.includes(decoded.role)) {
        return res.status(403).json({ error: "Access forbidden for your role" });
      }
      if (decoded.role === "customer" && !Number.isFinite(Number(decoded.sub))) {
        return res.status(403).json({ error: "Invalid customer account context" });
      }
      req.user = decoded;
      return next();
    } catch (_) {
      return res.status(401).json({
        error: roles.includes("admin") ? "Invalid or expired admin session" : "Invalid or expired session token"
      });
    }
  };
}

async function requireAdmin(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded || (decoded.role !== "admin" && decoded.role !== "staff")) {
      return res.status(403).json({ error: "Administrator access required" });
    }
    const ctx = await resolvePortalAdminContext(decoded);
    if (!ctx) {
      return res.status(401).json({ error: "Admin account no longer active" });
    }
    req.user = decoded;
    req.adminContext = ctx;
    return next();
  } catch (_) {
    return res.status(401).json({ error: "Invalid or expired admin session" });
  }
}

function requireAnyPermission(checks) {
  return async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Admin authentication required" });
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      if (!decoded || (decoded.role !== "admin" && decoded.role !== "staff")) {
        return res.status(403).json({ error: "Administrator access required" });
      }
      const ctx = await resolvePortalAdminContext(decoded);
      if (!ctx) {
        return res.status(401).json({ error: "Admin account no longer active" });
      }
      const allowed = checks.some(([moduleKey, action]) =>
        hasModulePermission(ctx, moduleKey, action)
      );
      if (!allowed) {
        const [m, a] = checks[0] || ["portal", "read"];
        return res.status(403).json({
          error: `Permission denied: requires '${a}' access for '${m}'`
        });
      }
      req.user = decoded;
      req.adminContext = ctx;
      return next();
    } catch (_) {
      return res.status(401).json({ error: "Invalid or expired admin session" });
    }
  };
}

function requirePermission(moduleKey, action = "read") {
  return requireAnyPermission([[moduleKey, action]]);
}

async function hasAdminRead(req, moduleKey) {
  const token = extractBearerToken(req);
  if (!token) return false;
  try {
    const ctx = await resolvePortalAdminContext(jwt.verify(token, getJwtSecret()));
    return Boolean(ctx && hasModulePermission(ctx, moduleKey, "read"));
  } catch (_) {
    return false;
  }
}

const requireCustomer = requireRole("customer");

module.exports = {
  signToken,
  optionalAuth,
  requireAuth,
  requireRole,
  requireAdmin,
  requireCustomer,
  requirePermission,
  requireAnyPermission,
  resolvePortalAdminContext,
  hasAdminRead
};
