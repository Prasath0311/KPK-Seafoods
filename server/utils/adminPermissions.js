const ADMIN_MODULES = [
  { key: "dashboard", label: "Dashboard", actions: ["read"] },
  { key: "products", label: "Products", actions: ["read", "create", "edit", "delete"] },
  { key: "categories", label: "Categories", actions: ["read", "create", "edit", "delete"] },
  { key: "bestsellers", label: "Most Sold Fish", actions: ["read", "edit"] },
  { key: "orders", label: "Orders", actions: ["read", "edit", "delete"] },
  { key: "inquiries", label: "Customer Inquiries", actions: ["read", "delete"] },
  { key: "customers", label: "Customers", actions: ["read", "delete"] },
  { key: "reviews", label: "Reviews", actions: ["read", "create", "delete"] },
  { key: "blog", label: "Blog & Recipes", actions: ["read", "create", "delete"] },
  { key: "ticker", label: "Popups & Ticker", actions: ["read", "edit"] },
  { key: "settings", label: "Settings", actions: ["read", "edit", "delete"] },
  { key: "users", label: "Users & Access", actions: ["read", "create", "edit", "delete"] }
];

const CRUD_ACTIONS = ["read", "create", "edit", "delete"];

function buildFullPermissions() {
  const perms = {};
  for (const mod of ADMIN_MODULES) {
    perms[mod.key] = {
      read: true,
      create: mod.actions.includes("create"),
      edit: mod.actions.includes("edit"),
      delete: mod.actions.includes("delete")
    };
  }
  return perms;
}

const ALL_ADMIN_PERMISSIONS = buildFullPermissions();

function normalizePermissions(raw = {}) {
  const input = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const mod of ADMIN_MODULES) {
    const src = input[mod.key] && typeof input[mod.key] === "object" ? input[mod.key] : {};
    const canCreate = mod.actions.includes("create") && Boolean(src.create);
    const canEdit = mod.actions.includes("edit") && Boolean(src.edit);
    const canDelete = mod.actions.includes("delete") && Boolean(src.delete);
    const canRead = Boolean(src.read) || canCreate || canEdit || canDelete;
    out[mod.key] = {
      read: canRead,
      create: canCreate,
      edit: canEdit,
      delete: canDelete
    };
  }
  return out;
}

function clampPermissionsToGrantersScope(requestedPerms, granter) {
  const normalized = normalizePermissions(requestedPerms);
  if (granter && granter.isSuperAdmin) return normalized;
  const granterPerms = normalizePermissions((granter && granter.permissions) || {});
  const out = {};
  for (const mod of ADMIN_MODULES) {
    out[mod.key] = {
      read: Boolean(normalized[mod.key].read && granterPerms[mod.key].read),
      create: Boolean(normalized[mod.key].create && granterPerms[mod.key].create),
      edit: Boolean(normalized[mod.key].edit && granterPerms[mod.key].edit),
      delete: Boolean(normalized[mod.key].delete && granterPerms[mod.key].delete)
    };
    if (out[mod.key].create || out[mod.key].edit || out[mod.key].delete) {
      out[mod.key].read = out[mod.key].read && granterPerms[mod.key].read;
    }
  }
  return out;
}

function hasModulePermission({ isSuperAdmin, permissions }, moduleKey, action = "read") {
  if (isSuperAdmin) return true;
  if (!permissions || typeof permissions !== "object") return false;
  const mod = permissions[moduleKey];
  if (!mod || typeof mod !== "object") return false;
  return Boolean(mod[action]);
}

module.exports = {
  ADMIN_MODULES,
  CRUD_ACTIONS,
  ALL_ADMIN_PERMISSIONS,
  buildFullPermissions,
  normalizePermissions,
  clampPermissionsToGrantersScope,
  hasModulePermission
};
