import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { api, getAdminToken } from "../api/client";
import AnalyticsPanel from "../components/AnalyticsPanel";
import AutomationPanel from "../components/AutomationPanel";
import DeliveryAreasPanel from "../components/DeliveryAreasPanel";
import ImageStudio from "../components/ImageStudio";
import IntelPanel from "../components/IntelPanel";
import PromoOffersPanel from "../components/PromoOffersPanel";
import {
  AiContentPanel,
  ProductSeoFields,
  EMPTY_SEO,
  seoFromProduct,
  seoToPayload
} from "../components/ProductAiTools";
import SecretInput from "../components/SecretInput";
import { useStore } from "../context/StoreContext";
import { isUploadedMediaUrl, resolveAssetUrl } from "../utils/assetUrl";
import { formatOrderDate, formatShortDate } from "../utils/dateFormat";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

const PLACEHOLDER_IMG = "/assets/images/fish-king.webp";

const ADMIN_TAB_ALIASES = {
  dashboard: "dashboard",
  overview: "dashboard",
  products: "products",
  product: "products",
  categories: "categories",
  category: "categories",
  bestsellers: "bestsellers",
  "most-sold": "bestsellers",
  orders: "orders",
  order: "orders",
  inquiries: "inquiries",
  inquiry: "inquiries",
  customers: "customers",
  customer: "customers",
  intelligence: "intelligence",
  insights: "intelligence",
  automation: "automation",
  campaigns: "automation",
  analytics: "analytics",
  kpi: "analytics",
  kpis: "analytics",
  studio: "studio",
  "image-studio": "studio",
  images: "studio",
  reviews: "reviews",
  review: "reviews",
  blog: "blog",
  blogs: "blog",
  ticker: "ticker",
  popups: "ticker",
  settings: "settings",
  users: "users",
  staff: "users",
  access: "users"
};

const ADMIN_PERMISSION_MODULES = [
  { key: "dashboard", label: "Dashboard Overview", actions: ["read"] },
  { key: "products", label: "Products & Media", actions: ["read", "create", "edit", "delete"] },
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

const CRUD_KEYS = ["read", "create", "edit", "delete"];

function getModuleDef(modKey) {
  return ADMIN_PERMISSION_MODULES.find((m) => m.key === modKey) || null;
}

function buildEmptyPermissions() {
  return ADMIN_PERMISSION_MODULES.reduce((acc, m) => {
    acc[m.key] = { read: false, create: false, edit: false, delete: false };
    return acc;
  }, {});
}

function buildFullPermissions() {
  return ADMIN_PERMISSION_MODULES.reduce((acc, m) => {
    acc[m.key] = {
      read: m.actions.includes("read"),
      create: m.actions.includes("create"),
      edit: m.actions.includes("edit"),
      delete: m.actions.includes("delete")
    };
    return acc;
  }, {});
}

function normalizePermissionsMap(raw) {
  const base = buildEmptyPermissions();
  if (!raw || typeof raw !== "object") return base;
  for (const mod of ADMIN_PERMISSION_MODULES) {
    const src = raw[mod.key];
    if (src && typeof src === "object") {
      const canCreate = mod.actions.includes("create") && Boolean(src.create);
      const canEdit = mod.actions.includes("edit") && Boolean(src.edit);
      const canDelete = mod.actions.includes("delete") && Boolean(src.delete);
      const canRead = Boolean(src.read) || canCreate || canEdit || canDelete;
      base[mod.key] = {
        read: mod.actions.includes("read") && canRead,
        create: canCreate,
        edit: canEdit,
        delete: canDelete
      };
    }
  }
  return base;
}

function countGrantedModules(perms) {
  const map = normalizePermissionsMap(perms);
  return ADMIN_PERMISSION_MODULES.filter((m) =>
    m.actions.some((act) => Boolean(map[m.key]?.[act]))
  ).length;
}

function saasStatusClass(st) {
  if (st === "Cancelled") return "saas-status-cancelled";
  if (st === "Delivered") return "saas-status-delivered";
  if (st === "Out for Delivery") return "saas-status-delivery";
  if (st === "Packed on Ice") return "saas-status-packed";
  return "saas-status-pending";
}

function formatTodayDate() {
  try {
    return new Date().toLocaleDateString("en-GB", {
      weekday: "long",
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  } catch (_) {
    return "";
  }
}

export default function AdminPage() {
  const {
    storefront,
    reloadStorefront,
    adminSession,
    setAdminAuth,
    logoutAdmin,
    showToast
  } = useStore();

  const { brand, tickerSlides, categories, products, varieties, testimonials, userReviews, blogPosts } =
    storefront;

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [adminLoginMode, setAdminLoginMode] = useState("password"); // password | otp | forgot
  const [adminOtp, setAdminOtp] = useState("");
  const [adminResetPass, setAdminResetPass] = useState("");
  const [adminResetConfirm, setAdminResetConfirm] = useState("");
  const [adminOtpSending, setAdminOtpSending] = useState(false);
  const [adminAuthMsg, setAdminAuthMsg] = useState("");
  const [adminAuthErr, setAdminAuthErr] = useState("");

  // Signed-in Admin / Staff Change Password modal state
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [curAdminPass, setCurAdminPass] = useState("");
  const [newAdminPass, setNewAdminPass] = useState("");
  const [confirmAdminPass, setConfirmAdminPass] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState("");

  const { tab } = useParams();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const rawTab = String(tab || "").toLowerCase();
  const activeTab = ADMIN_TAB_ALIASES[rawTab] || "dashboard";
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [orders, setOrders] = useState([]);
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);
  const [inquiries, setInquiries] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [portalUsers, setPortalUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const isSuperAdmin = useMemo(() => {
    if (!adminSession) return false;
    return Boolean(adminSession.isSuperAdmin || adminSession.role === "admin");
  }, [adminSession]);

  const effectivePermissions = useMemo(() => {
    if (!adminSession) return buildEmptyPermissions();
    if (isSuperAdmin) return buildFullPermissions();
    return normalizePermissionsMap(adminSession.permissions);
  }, [adminSession, isSuperAdmin]);

  const canAccess = useCallback(
    (moduleKey, action = "read") => {
      if (!adminSession) return false;
      if (isSuperAdmin) return true;
      let resolvedKey = moduleKey;
      if (resolvedKey === "intelligence" || resolvedKey === "automation") resolvedKey = "customers";
      if (resolvedKey === "analytics") resolvedKey = "dashboard";
      if (resolvedKey === "studio") resolvedKey = "products";
      return Boolean(effectivePermissions[resolvedKey]?.[action]);
    },
    [adminSession, isSuperAdmin, effectivePermissions]
  );

  // Pagination & Per-Page Count for all list tables
  const [tablePages, setTablePages] = useState({
    products: { page: 1, size: 5 },
    bestsellers: { page: 1, size: 5 },
    categories: { page: 1, size: 5 },
    orders: { page: 1, size: 5 },
    inquiries: { page: 1, size: 5 },
    customers: { page: 1, size: 5 },
    users: { page: 1, size: 5 }
  });

  const setTablePage = useCallback((key, page) => {
    setTablePages((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || { size: 5 }), page: Math.max(1, page) }
    }));
  }, []);

  const setTableSize = useCallback((key, size) => {
    setTablePages((prev) => ({
      ...prev,
      [key]: { page: 1, size: Number(size) || 5 }
    }));
  }, []);

  const getPaginated = useCallback(
    (key, list) => {
      const cfg = tablePages[key] || { page: 1, size: 5 };
      const size = Math.max(1, Number(cfg.size) || 5);
      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / size));
      const currentPage = Math.min(Math.max(1, Number(cfg.page) || 1), totalPages);
      const start = (currentPage - 1) * size;
      return {
        rows: list.slice(start, start + size),
        currentPage,
        totalPages,
        size,
        total,
        from: total ? start + 1 : 0,
        to: Math.min(start + size, total)
      };
    },
    [tablePages]
  );

  // Storefront Variety options (matches Home varieties + Crabs)
  const varietyOptions = useMemo(() => {
    const base =
      Array.isArray(varieties) && varieties.length
        ? varieties.map((v) => ({ id: v.id, name: v.name }))
        : [
            { id: "sea-water", name: "Sea Water Fish" },
            { id: "river-fish", name: "River Fish" },
            { id: "prawns-shrimps", name: "Prawns & Shrimps" },
            { id: "squid-octopus", name: "Squid & Octopus" }
          ];
    if (!base.some((v) => v.name.toLowerCase().includes("crab"))) {
      base.push({ id: "crabs", name: "Crabs" });
    }
    return base;
  }, [varieties]);

  // Products filter
  const [prodSearch, setProdSearch] = useState("");
  const [prodCatFilter, setProdCatFilter] = useState("all");

  // Orders filter
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");

  // Portal Users & Permissions filter & modal
  const [userSearch, setUserSearch] = useState("");
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userModalError, setUserModalError] = useState("");
  const [userSaving, setUserSaving] = useState(false);
  const [umId, setUmId] = useState(null);
  const [umName, setUmName] = useState("");
  const [umEmail, setUmEmail] = useState("");
  const [umPhone, setUmPhone] = useState("");
  const [umPassword, setUmPassword] = useState("");
  const [umPermissions, setUmPermissions] = useState(buildEmptyPermissions);

  // Customers filter & detail modal
  const [custSearch, setCustSearch] = useState("");
  const [custDetailModal, setCustDetailModal] = useState({
    open: false,
    loading: false,
    customer: null,
    orders: [],
    offers: []
  });

  // Reviews admin create form
  const [revName, setRevName] = useState("");
  const [revRating, setRevRating] = useState("5");
  const [revQuote, setRevQuote] = useState("");
  const [revSaving, setRevSaving] = useState(false);

  // Blog form
  const [blogTitle, setBlogTitle] = useState("");
  const [blogCat, setBlogCat] = useState("Recipes");
  const [blogBody, setBlogBody] = useState("");

  // Settings form
  const [setStoreName, setSetStoreName] = useState("MarinaMarket");
  const [setTagline, setSetTagline] = useState("");
  const [setPhone, setSetPhone] = useState("");
  const [setWhatsappNumber, setSetWhatsappNumber] = useState("918925189720");
  const [setFreeMin, setSetFreeMin] = useState("499");
  const [setEmail, setSetEmail] = useState("");
  const [setAddress, setSetAddress] = useState("");
  const [setTicker, setSetTicker] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Track unsaved /uploads/... URLs uploaded during current modal session for orphan cleanup on Cancel
  const sessionUploadsRef = useRef(new Set());
  const cleanupSessionUploads = useCallback(async () => {
    const urls = Array.from(sessionUploadsRef.current);
    sessionUploadsRef.current.clear();
    await Promise.all(
      urls.map((u) => api.deleteUploadedMedia(u).catch(() => {}))
    );
  }, []);

  // Category Modal State
  const catModalBodyRef = useRef(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [cmId, setCmId] = useState("");
  const [cmName, setCmName] = useState("");
  const [cmCount, setCmCount] = useState("");
  const [cmDesc, setCmDesc] = useState("");
  const [cmImage, setCmImage] = useState("");
  const [cmImgStatus, setCmImgStatus] = useState("Upload single image (JPG / PNG / WebP)");
  const [catFormError, setCatFormError] = useState("");
  const [catSaving, setCatSaving] = useState(false);

  // Product Modal State
  const prodModalBodyRef = useRef(null);
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [pmId, setPmId] = useState("");
  const [pmName, setPmName] = useState("");
  const [pmLocalName, setPmLocalName] = useState("");
  const [pmCategory, setPmCategory] = useState("");
  const [pmVariety, setPmVariety] = useState("");
  const [pmPrice, setPmPrice] = useState("349");
  const [pmOfferPercent, setPmOfferPercent] = useState("0");
  const [pmUnit, setPmUnit] = useState("kg");
  const [offerPresetCustomer, setOfferPresetCustomer] = useState(null);
  const [offersRefreshTick, setOffersRefreshTick] = useState(0);
  const [pmRating, setPmRating] = useState("4.8");
  const [pmReviews, setPmReviews] = useState("New");
  const [pmCutDefault, setPmCutDefault] = useState("cleaned");
  const [pmBadge, setPmBadge] = useState("Fresh Catch");
  const [pmOrigin, setPmOrigin] = useState("Kasimedu Harbour, Chennai");
  const [pmNetWeight, setPmNetWeight] = useState("Gross 1000g • Net ~700g cleaned");
  const [pmDesc, setPmDesc] = useState("");
  const [pmMostSold, setPmMostSold] = useState(false);
  const [pmSeo, setPmSeo] = useState(EMPTY_SEO);
  const [studioOpen, setStudioOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const [pmStatus, setPmStatus] = useState("active");
  const [pmStock, setPmStock] = useState("");
  const [pmImages, setPmImages] = useState([]);
  const [pmVideos, setPmVideos] = useState([]);
  const [pmVideoUploading, setPmVideoUploading] = useState(false);
  const [prodFormError, setProdFormError] = useState("");
  const [prodSaving, setProdSaving] = useState(false);

  // Confirmation Dialog State (Cancel / OK)
  const [confirmDialog, setConfirmDialog] = useState({
    open: false,
    title: "",
    message: "",
    confirmLabel: "OK",
    onConfirm: null
  });

  // Action Error / Linked-Products Popover Modal State
  const [errorPopover, setErrorPopover] = useState({
    open: false,
    title: "",
    message: "",
    items: [],
    filterCategoryId: ""
  });

  const showErrorPopover = useCallback(({ title, message, items = [], filterCategoryId = "" }) => {
    setErrorPopover({
      open: true,
      title: title || "Action Blocked",
      message: message || "Unable to complete action.",
      items: Array.isArray(items) ? items : [],
      filterCategoryId: filterCategoryId || ""
    });
  }, []);

  const closeErrorPopover = useCallback(() => {
    setErrorPopover((prev) => ({ ...prev, open: false }));
  }, []);

  const askConfirm = useCallback(({ title, message, confirmLabel = "OK", onConfirm }) => {
    setConfirmDialog({
      open: true,
      title: title || "Confirm Removal",
      message: message || "Are you sure you want to remove this item?",
      confirmLabel,
      onConfirm
    });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, open: false, onConfirm: null }));
  }, []);

  useEffect(() => {
    document.title = "Admin Portal — K.P.K Sea Foods / MarinaMarket";
  }, []);

  const closeCategoryModal = useCallback(async () => {
    setCatModalOpen(false);
    await cleanupSessionUploads();
  }, [cleanupSessionUploads]);

  const closeProductModal = useCallback(async () => {
    setStudioOpen(false);
    setProdModalOpen(false);
    await cleanupSessionUploads();
  }, [cleanupSessionUploads]);

  const closeCustomerDetailModal = useCallback(() => {
    setCustDetailModal({ open: false, loading: false, customer: null, orders: [], offers: [] });
  }, []);

  const closeUserModal = useCallback(() => {
    setUserModalOpen(false);
    setUserModalError("");
  }, []);

  const openPwdModal = useCallback(() => {
    setCurAdminPass("");
    setNewAdminPass("");
    setConfirmAdminPass("");
    setPwdError("");
    setMobileSidebarOpen(false);
    setPwdModalOpen(true);
  }, []);

  const closePwdModal = useCallback(() => {
    setPwdModalOpen(false);
    setPwdError("");
  }, []);

  useEffect(() => {
    const anyModal =
      catModalOpen ||
      prodModalOpen ||
      custDetailModal.open ||
      userModalOpen ||
      pwdModalOpen ||
      confirmDialog.open ||
      errorPopover.open;
    if (anyModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (errorPopover.open) closeErrorPopover();
      else if (confirmDialog.open) closeConfirm();
      else if (pwdModalOpen) closePwdModal();
      else if (userModalOpen) closeUserModal();
      else if (custDetailModal.open) closeCustomerDetailModal();
      else if (prodModalOpen) closeProductModal();
      else if (catModalOpen) closeCategoryModal();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [
    catModalOpen,
    prodModalOpen,
    custDetailModal.open,
    userModalOpen,
    pwdModalOpen,
    confirmDialog.open,
    errorPopover.open,
    closeConfirm,
    closeErrorPopover,
    closePwdModal,
    closeUserModal,
    closeCategoryModal,
    closeProductModal,
    closeCustomerDetailModal
  ]);

  useEffect(() => {
    setSetStoreName(brand.name || "MarinaMarket");
    setSetTagline(brand.tagline || "");
    setSetPhone(brand.phone || "");
    setSetWhatsappNumber(brand.whatsappNumber || "918925189720");
    setSetFreeMin(String(brand.freeDeliveryMin || 499));
    setSetEmail(brand.email || "");
    setSetAddress(brand.address || "");
    setSetTicker((tickerSlides || []).join("\n"));
  }, [brand, tickerSlides]);

  const fetchAdminData = useCallback(async () => {
    if (!adminSession) return;
    const needOrders =
      canAccess("orders", "read") ||
      canAccess("dashboard", "read") ||
      canAccess("customers", "read");
    const needInquiries = canAccess("inquiries", "read") || canAccess("dashboard", "read");
    const needCustomers = canAccess("customers", "read");
    const needUsers = canAccess("users", "read");

    const tasks = [];
    if (needOrders) {
      tasks.push(api.getOrders().then((list) => setOrders(Array.isArray(list) ? list : [])));
    } else {
      setOrders([]);
    }

    if (needInquiries) {
      tasks.push(api.getInquiries().then((list) => setInquiries(Array.isArray(list) ? list : [])));
    } else {
      setInquiries([]);
    }

    if (needCustomers) {
      tasks.push(api.getCustomers().then((list) => setCustomers(Array.isArray(list) ? list : [])));
    } else {
      setCustomers([]);
    }

    if (needUsers) {
      setUsersLoading(true);
      tasks.push(
        api
          .getAdminUsers()
          .then((res) => setPortalUsers(Array.isArray(res?.users) ? res.users : []))
          .finally(() => setUsersLoading(false))
      );
    } else {
      setPortalUsers([]);
    }

    const results = await Promise.allSettled(tasks);
    const rejected = results.find((r) => r.status === "rejected")?.reason;
    if (rejected && rejected.status === 401) {
      logoutAdmin();
      showToast("Admin session expired. Please sign in again.");
    }
  }, [adminSession, canAccess, logoutAdmin, showToast]);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  const completeAdminAuthSuccess = (res, toastText) => {
    setAdminAuth(res.token, res.admin);
    setAdminAuthErr("");
    setAdminAuthMsg("");
    const adm = res.admin || {};
    const isSuper = Boolean(adm.isSuperAdmin || adm.role === "admin");
    const perms = adm.permissions || {};
    const landing = isSuper
      ? "dashboard"
      : ADMIN_PERMISSION_MODULES.find((m) => perms[m.key]?.read)?.key || "dashboard";
    navigate(`/admin/${landing}`, { replace: true });
    showToast(toastText || `Welcome back, ${adm.name || "Admin"}!`);
  };

  const handleSendAdminOtp = async (purpose) => {
    const email = loginEmail.trim().toLowerCase();
    if (!email) {
      setAdminAuthErr("Please enter your portal or admin email address first.");
      showToast("Enter your email address first");
      return;
    }
    if (adminOtpSending) return;
    setAdminOtpSending(true);
    setAdminAuthErr("");
    setAdminAuthMsg("");
    try {
      const res = await api.sendEmailOtp(email, purpose);
      const msg = (res && res.message) || "6-digit OTP sent to your email!";
      setAdminAuthMsg(msg);
      showToast(msg);
    } catch (err) {
      const msg = (err && err.message) || "Could not send verification email";
      setAdminAuthErr(msg);
      showToast(msg);
    } finally {
      setAdminOtpSending(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (loginBusy) return;
    setAdminAuthErr("");

    if (adminLoginMode === "forgot") {
      if (adminResetPass.length < 6) {
        setAdminAuthErr("New passcode must be at least 6 characters.");
        return;
      }
      if (adminResetPass !== adminResetConfirm) {
        setAdminAuthErr("New password and confirm password do not match.");
        return;
      }
    }

    setLoginBusy(true);
    try {
      if (adminLoginMode === "otp") {
        const res = await api.adminEmailOtpLogin(loginEmail.trim(), adminOtp.trim());
        completeAdminAuthSuccess(res, `Welcome back, ${(res.admin && res.admin.name) || "Admin"}!`);
      } else if (adminLoginMode === "forgot") {
        const res = await api.adminResetPassword({
          email: loginEmail.trim(),
          otp: adminOtp.trim(),
          newPassword: adminResetPass,
          confirmPassword: adminResetConfirm
        });
        completeAdminAuthSuccess(res, res.message || "Passcode reset! Signed in to Admin Panel.");
      } else {
        const res = await api.adminLogin(loginEmail.trim(), loginPass.trim());
        completeAdminAuthSuccess(res, `Welcome back, ${(res.admin && res.admin.name) || "Admin"}!`);
      }
    } catch (err) {
      const msg = (err && err.message) || "Invalid admin email or credentials";
      setAdminAuthErr(msg);
      showToast(msg);
    } finally {
      setLoginBusy(false);
    }
  };

  const adminResetMismatch =
    adminResetConfirm.length > 0 && adminResetPass !== adminResetConfirm;
  const adminChangeMismatch =
    confirmAdminPass.length > 0 && newAdminPass !== confirmAdminPass;

  const handleAdminChangePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwdError("");
    if (!curAdminPass) {
      setPwdError("Current password / passcode is required.");
      return;
    }
    if (newAdminPass.length < 6) {
      setPwdError("New password must be at least 6 characters.");
      return;
    }
    if (newAdminPass !== confirmAdminPass) {
      setPwdError("New password and confirm password do not match.");
      return;
    }
    if (pwdBusy) return;
    setPwdBusy(true);
    try {
      const res = await api.changeAdminPassword({
        currentPassword: curAdminPass,
        newPassword: newAdminPass,
        confirmPassword: confirmAdminPass
      });
      closePwdModal();
      showToast((res && res.message) || "Password changed successfully!");
    } catch (err) {
      setPwdError((err && err.message) || "Failed to update password");
    } finally {
      setPwdBusy(false);
    }
  };

  useEffect(() => {
    if (!adminSession) {
      if (!rawTab) return;
      let isSignedOutPop = false;
      let fallbackDest = "/home";
      try {
        isSignedOutPop =
          navigationType === "POP" && sessionStorage.getItem("kpk_admin_signed_out") === "1";
        if (isSignedOutPop) {
          sessionStorage.removeItem("kpk_admin_signed_out");
          fallbackDest = sessionStorage.getItem("kpk_last_public_route") || "/home";
        }
      } catch (_) {}
      navigate(isSignedOutPop ? fallbackDest : "/admin", { replace: true });
      return;
    }
    const allowedFirst = ADMIN_PERMISSION_MODULES.find((m) => canAccess(m.key, "read"))?.key;
    if (!allowedFirst) return;
    if (
      !rawTab ||
      !ADMIN_TAB_ALIASES[rawTab] ||
      ADMIN_TAB_ALIASES[rawTab] !== rawTab ||
      !canAccess(activeTab, "read")
    ) {
      navigate(`/admin/${allowedFirst}`, { replace: true });
    }
  }, [adminSession, rawTab, activeTab, canAccess, navigationType, navigate]);

  const openCategoryModal = (cat) => {
    sessionUploadsRef.current.clear();
    const rawImg = cat && cat.image ? String(cat.image).trim() : "";
    const hasCustomImg = Boolean(
      rawImg && !(rawImg === PLACEHOLDER_IMG && (!cat || cat.id !== "fresh-fish"))
    );
    setCmId(cat ? cat.id : "");
    setCmName(cat ? cat.name : "");
    setCmCount(cat ? cat.count || "" : "");
    setCmDesc(cat ? cat.description || "" : "");
    setCmImage(hasCustomImg ? rawImg : "");
    setCmImgStatus(
      hasCustomImg
        ? "Image ready (upload new to replace)"
        : "Upload single image (JPG / PNG / WebP)"
    );
    setCatFormError("");
    setCatModalOpen(true);
  };

  const handleCategoryImageUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setCmImgStatus("Uploading image to server...");
    try {
      const res = await api.uploadImage(file);
      if (cmImage && sessionUploadsRef.current.has(cmImage)) {
        sessionUploadsRef.current.delete(cmImage);
        api.deleteUploadedMedia(cmImage).catch(() => {});
      }
      if (res.url && isUploadedMediaUrl(res.url)) {
        sessionUploadsRef.current.add(res.url);
      }
      setCmImage(res.url);
      setCmImgStatus(`Uploaded: ${file.name}`);
    } catch (err) {
      setCmImgStatus(err.message || "Could not upload image file");
    }
  };

  const handleCategorySave = async (e) => {
    e.preventDefault();
    if (catSaving) return;
    if (!cmName.trim()) {
      const msg = "Please enter Category Name.";
      setCatFormError(msg);
      showToast(msg);
      return;
    }
    if (!cmCount.trim()) {
      const msg = "Please select a Variety.";
      setCatFormError(msg);
      showToast(msg);
      return;
    }
    if (!cmDesc.trim()) {
      const msg = "Please enter Category Description.";
      setCatFormError(msg);
      showToast(msg);
      return;
    }
    setCatFormError("");
    setCatSaving(true);
    const payload = {
      name: cmName.trim(),
      count: cmCount.trim(),
      description: cmDesc.trim(),
      image: cmImage || ""
    };
    try {
      if (cmId) {
        await api.updateCategory(cmId, payload);
        showToast(`Updated category ${payload.name}!`);
      } else {
        await api.createCategory(payload);
        showToast(`Added category ${payload.name}!`);
      }
      sessionUploadsRef.current.clear();
      await reloadStorefront();
      setCatModalOpen(false);
    } catch (err) {
      const msg = err.message || "Failed to save category";
      setCatFormError(msg);
      showToast(msg);
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = (cat) => {
    const linked = products.filter((p) => String(p.category) === String(cat.id));
    if (linked.length > 0) {
      showErrorPopover({
        title: `Cannot Delete "${cat.name}"`,
        message: `Category "${cat.name}" has ${linked.length} linked product${
          linked.length === 1 ? "" : "s"
        } involved. Delete or reassign those products first before removing this category.`,
        items: linked.map((p) => ({
          id: p.id,
          name: p.name,
          localName: p.localName || "",
          price: Number(p.price) || 0,
          unit: p.unit || "kg",
          image: (Array.isArray(p.images) && p.images[0]) || p.image || PLACEHOLDER_IMG,
          categoryName: cat.name
        })),
        filterCategoryId: canAccess("products", "read") ? cat.id : ""
      });
      return;
    }

    askConfirm({
      title: "Delete Category?",
      message: `Are you sure you want to remove category "${cat.name}"?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteCategory(cat.id);
          await reloadStorefront();
          showToast("Category removed");
        } catch (err) {
          const data = err?.data;
          if (data?.code === "CATEGORY_HAS_PRODUCTS" && Array.isArray(data.linkedProducts)) {
            showErrorPopover({
              title: `Cannot Delete "${data.categoryName || cat.name}"`,
              message: err.message,
              items: data.linkedProducts.map((p) => ({
                ...p,
                categoryName: data.categoryName || cat.name
              })),
              filterCategoryId: canAccess("products", "read") ? (data.categoryId || cat.id) : ""
            });
          } else {
            showErrorPopover({
              title: "Delete Category Failed",
              message: err.message || "Failed to remove category"
            });
          }
        }
      }
    });
  };

  const openProductModal = (prod) => {
    sessionUploadsRef.current.clear();
    setPmId(prod ? prod.id : "");
    setPmName(prod ? prod.name || "" : "");
    setPmLocalName(prod ? prod.localName || "" : "");
    setPmCategory(prod ? prod.category || "" : "");
    setPmVariety(prod ? prod.variety || "" : "");
    setPmPrice(prod ? String(prod.price) : "349");
    setPmOfferPercent(prod ? String(prod.offerPercent || 0) : "0");
    setPmUnit(prod ? prod.unit : "kg");
    setPmRating(prod && prod.rating ? Number(prod.rating).toFixed(1) : "4.8");
    setPmReviews(prod ? prod.reviews || "New" : "New");
    setPmCutDefault(
      prod && Array.isArray(prod.cuts) && prod.cuts[0] === "Raw / Semi-Cleaned"
        ? "raw"
        : "cleaned"
    );
    setPmBadge(prod ? prod.badge || "" : "Fresh Catch");
    setPmOrigin(prod ? prod.origin || "" : "Kasimedu Harbour, Chennai");
    setPmNetWeight(
      prod ? prod.netWeight || "" : "Gross 1000g • Net ~700g cleaned"
    );
    setPmDesc(prod ? prod.description || "" : "");
    setPmMostSold(prod ? Boolean(prod.mostSold) : false);
    setPmSeo(seoFromProduct(prod));
    setPmStatus(prod ? prod.status || "active" : "active");
    setPmStock(prod && prod.stockQty !== null && prod.stockQty !== undefined ? String(prod.stockQty) : "");

    const imgs = prod
      ? Array.isArray(prod.images) && prod.images.length
        ? prod.images.slice(0, 4)
        : prod.image
        ? [prod.image]
        : []
      : [];
    setPmImages(imgs);
    const vids = prod
      ? Array.isArray(prod.videos) && prod.videos.length
        ? prod.videos.filter(Boolean).slice(0, 2)
        : prod.video
        ? [prod.video]
        : []
      : [];
    setPmVideos(vids);
    setPmVideoUploading(false);
    setProdFormError("");
    setProdModalOpen(true);
  };

  const handleProductImagesUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const slotsLeft = 4 - pmImages.length;
    if (slotsLeft <= 0) {
      showToast("Max 4 images allowed per item. Delete one first.");
      return;
    }
    const toProcess = files.slice(0, slotsLeft);
    if (files.length > slotsLeft) {
      showToast(`Added first ${slotsLeft} image(s) — max 4 images allowed.`);
    }
    try {
      const res = await api.uploadImages(toProcess);
      if (Array.isArray(res.urls)) {
        res.urls.forEach((u) => {
          if (u && isUploadedMediaUrl(u)) sessionUploadsRef.current.add(u);
        });
        setPmImages((prev) => [...prev, ...res.urls].slice(0, 4));
        setProdFormError("");
      }
    } catch (err) {
      showToast(err.message || "Failed to upload product images");
    }
  };

  const handleProductVideoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const slotsLeft = 2 - pmVideos.length;
    if (slotsLeft <= 0) {
      showToast("Maximum 2 videos allowed per product. Delete one first.");
      return;
    }
    const toUpload = files.slice(0, slotsLeft);
    if (files.length > slotsLeft) {
      showToast(`Adding first ${slotsLeft} video(s) — max 2 videos allowed.`);
    }
    setPmVideoUploading(true);
    try {
      const res = await api.uploadVideos(toUpload);
      const urls = Array.isArray(res && res.urls) ? res.urls : res && res.url ? [res.url] : [];
      urls.forEach((u) => {
        if (u && isUploadedMediaUrl(u)) sessionUploadsRef.current.add(u);
      });
      setPmVideos((prev) => [...prev, ...urls].slice(0, 2));
      setProdFormError("");
      if (urls.length) showToast(`Uploaded ${urls.length} product video${urls.length > 1 ? "s" : ""}`);
    } catch (err) {
      showToast(err.message || "Failed to upload videos");
    } finally {
      setPmVideoUploading(false);
    }
  };

  const showProductError = (msg) => {
    setProdFormError(msg);
    showToast(msg);
    if (prodModalBodyRef.current) {
      prodModalBodyRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleProductSave = async (e) => {
    e.preventDefault();
    if (prodSaving) return;

    const rawName = pmName.trim();
    const rawLocal = pmLocalName.trim();
    const resolvedName = rawName || rawLocal;
    if (!resolvedName) {
      showProductError("Please fill Product Name or Local / Market Name.");
      return;
    }
    if (!pmCategory) {
      showProductError("Please select a Category.");
      return;
    }
    if (!pmVariety) {
      showProductError("Please select a Variety.");
      return;
    }
    if (!pmImages.length) {
      showProductError("Please upload at least 1 product image.");
      return;
    }
    if (pmVideos.length > 2) {
      showProductError("Maximum 2 product videos allowed.");
      return;
    }
    if (!pmDesc.trim()) {
      showProductError("Please enter a short description.");
      return;
    }

    setProdFormError("");
    setProdSaving(true);
    const stockRaw = String(pmStock).trim();
    if (stockRaw !== "" && !/^\d+$/.test(stockRaw)) {
      setProdSaving(false);
      showProductError("Stock must be a whole number (leave blank if you do not track stock).");
      return;
    }
    const priceNum = Math.max(
      1,
      Math.floor(Number(String(pmPrice).replace(/\D+/g, "")) || 199)
    );
    const cleanImages = pmImages.slice(0, 4);
    const orderedCuts =
      pmCutDefault === "raw"
        ? ["Raw / Semi-Cleaned", "Cleaned & Ready"]
        : ["Cleaned & Ready", "Raw / Semi-Cleaned"];

    const payload = {
      name: resolvedName,
      localName: rawLocal || resolvedName,
      category: pmCategory,
      variety: pmVariety,
      price: priceNum,
      offerPercent: Math.min(90, Math.max(0, Math.floor(Number(String(pmOfferPercent).replace(/\D+/g, "")) || 0))),
      unit: pmUnit.trim() || "kg",
      rating: Number(pmRating) || 4.8,
      reviews: pmReviews.trim() || "New",
      image: cleanImages[0],
      images: cleanImages,
      video: pmVideos[0] || "",
      videos: pmVideos.slice(0, 2),
      badge: pmBadge.trim() || "Fresh Catch",
      mostSold: pmMostSold,
      ...seoToPayload(pmSeo),
      status: pmStatus,
      stockQty: stockRaw === "" ? null : Number(stockRaw),
      origin: pmOrigin.trim() || "Chennai Coast Morning Catch",
      netWeight: pmNetWeight.trim() || "Gross 1000g • Cleaned on Ice",
      cuts: orderedCuts,
      description: pmDesc.trim(),
      story: pmDesc.trim()
    };

    try {
      if (pmId) {
        await api.updateProduct(pmId, payload);
        showToast(`Updated ${payload.name}!`);
      } else {
        await api.createProduct(payload);
        showToast(`Added ${payload.name} to live catalog!`);
      }
      sessionUploadsRef.current.clear();
      await reloadStorefront();
      setProdModalOpen(false);
    } catch (err) {
      const msg = err.message || "Failed to save product";
      showProductError(msg);
    } finally {
      setProdSaving(false);
    }
  };

  const handleToggleBestSeller = async (id) => {
    try {
      await api.toggleBestSeller(id);
      await reloadStorefront();
    } catch (err) {
      showToast(err.message || "Failed to update best seller");
    }
  };

  const handleDeleteProduct = (prod) => {
    askConfirm({
      title: "Delete Product?",
      message: `Are you sure you want to remove "${prod.name}" from the live catalog?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteProduct(prod.id);
          await reloadStorefront();
          showToast("Product removed from live catalog");
        } catch (err) {
          showErrorPopover({
            title: "Delete Product Failed",
            message: err.message || "Failed to delete product"
          });
        }
      }
    });
  };

  const performOrderStatusUpdate = async (orderId, newStatus) => {
    try {
      await api.updateOrderStatus(orderId, newStatus);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
      );
      setCustDetailModal((prev) =>
        prev.open
          ? {
              ...prev,
              orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
            }
          : prev
      );
      showToast(`Order ${orderId} marked ${newStatus}`);
    } catch (err) {
      showToast(err.message || "Failed to update order status");
    }
  };

  const handleOrderStatusChange = (orderId, newStatus) => {
    if (newStatus === "Cancelled") {
      askConfirm({
        title: "Cancel Order?",
        message: `Cancel order ${orderId}? Reserved stock will be returned and this cannot be undone.`,
        confirmLabel: "OK, Cancel Order",
        onConfirm: () => performOrderStatusUpdate(orderId, newStatus)
      });
      return;
    }
    performOrderStatusUpdate(orderId, newStatus);
  };

  const handleDeleteOrder = (order) => {
    askConfirm({
      title: "Remove Order?",
      message: `Are you sure you want to remove order ${order.id} (${order.customer})?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteOrder(order.id);
          setOrders((prev) => prev.filter((o) => o.id !== order.id));
          showToast("Order deleted");
        } catch (err) {
          showErrorPopover({
            title: "Delete Order Failed",
            message: err.message || "Failed to delete order"
          });
        }
      }
    });
  };

  const handleDeleteInquiry = (inq) => {
    askConfirm({
      title: "Delete Customer Inquiry?",
      message: `Remove inquiry from "${inq.name}" (${inq.topic})?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteInquiry(inq.id);
          setInquiries((prev) => prev.filter((x) => x.id !== inq.id));
          showToast("Inquiry removed");
        } catch (err) {
          showErrorPopover({
            title: "Delete Inquiry Failed",
            message: err.message || "Failed to delete inquiry"
          });
        }
      }
    });
  };

  const handleDeleteReview = (review) => {
    askConfirm({
      title: "Delete Customer Review?",
      message: `Are you sure you want to remove the review by "${review.name}"?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteReview(review._id || review.id);
          await reloadStorefront();
          showToast("Review removed");
        } catch (err) {
          showErrorPopover({
            title: "Delete Review Failed",
            message: err.message || "Failed to remove review"
          });
        }
      }
    });
  };

  const handleCreateReview = async (e) => {
    e.preventDefault();
    if (revSaving) return;
    const cleanName = revName.trim();
    const cleanQuote = revQuote.trim();
    if (!cleanName || !cleanQuote) {
      showErrorPopover({
        title: "Missing Review Details",
        message: "Please enter both customer name and review comment."
      });
      return;
    }
    setRevSaving(true);
    try {
      await api.createAdminReview({
        name: cleanName,
        rating: Number(revRating) || 5,
        quote: cleanQuote
      });
      await reloadStorefront();
      setRevName("");
      setRevRating("5");
      setRevQuote("");
      showToast("Review published live to storefront!");
    } catch (err) {
      showErrorPopover({
        title: "Create Review Failed",
        message: err.message || "Failed to create review"
      });
    } finally {
      setRevSaving(false);
    }
  };

  const handleViewCustomer = async (cust) => {
    setCustDetailModal({ open: true, loading: true, customer: cust, orders: [], offers: [] });
    try {
      const res = await api.getCustomerDetails(cust.id);
      setCustDetailModal({
        open: true,
        loading: false,
        customer: res.customer || cust,
        orders: Array.isArray(res.orders) ? res.orders : [],
        offers: Array.isArray(res.offers) ? res.offers : []
      });
    } catch (err) {
      setCustDetailModal((prev) => ({ ...prev, loading: false }));
      showToast(err.message || "Failed to load customer details");
    }
  };

  const handleDeleteCustomer = (cust) => {
    askConfirm({
      title: "Delete Customer?",
      message: `Are you sure you want to remove customer "${cust.name}" (${cust.email || cust.phone || ""})?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteCustomer(cust.id);
          setCustomers((prev) => prev.filter((c) => c.id !== cust.id));
          if (custDetailModal.open && custDetailModal.customer && custDetailModal.customer.id === cust.id) {
            closeCustomerDetailModal();
          }
          showToast("Customer account deleted");
        } catch (err) {
          showErrorPopover({
            title: "Delete Customer Failed",
            message: err.message || "Failed to delete customer"
          });
        }
      }
    });
  };

  const handleRefreshOrders = async () => {
    if (ordersRefreshing || !canAccess("orders", "read")) return;
    setOrdersRefreshing(true);
    try {
      const list = await api.getOrders();
      setOrders(Array.isArray(list) ? list : []);
      showToast("Orders refreshed");
    } catch (err) {
      if (err.status === 401) {
        logoutAdmin();
        showToast("Admin session expired. Please sign in again.");
      } else {
        showToast(err.message || "Failed to refresh orders");
      }
    } finally {
      setOrdersRefreshing(false);
    }
  };

  const handleRefreshPortalUsers = async () => {
    if (usersLoading || !canAccess("users", "read")) return;
    setUsersLoading(true);
    try {
      const res = await api.getAdminUsers();
      setPortalUsers(Array.isArray(res?.users) ? res.users : []);
      showToast("Portal users refreshed");
    } catch (err) {
      showToast(err.message || "Failed to load portal users");
    } finally {
      setUsersLoading(false);
    }
  };

  const openUserModal = (user = null) => {
    if (user && user.isSuperAdmin) {
      showToast("Super Admin permissions cannot be modified.");
      return;
    }
    setUserModalError("");
    if (user) {
      setUmId(user.id);
      setUmName(user.name || "");
      setUmEmail(user.email || "");
      setUmPhone(user.phone || "");
      setUmPassword("");
      setUmPermissions(normalizePermissionsMap(user.permissions));
    } else {
      setUmId(null);
      setUmName("");
      setUmEmail("");
      setUmPhone("");
      setUmPassword("");
      setUmPermissions(buildEmptyPermissions());
    }
    setUserModalOpen(true);
  };

  const handleToggleUserPerm = (modKey, action) => {
    const mod = getModuleDef(modKey);
    if (!mod || !mod.actions.includes(action) || !canAccess(modKey, action)) return;
    setUmPermissions((prev) => {
      const curr = prev[modKey] || { read: false, create: false, edit: false, delete: false };
      const nextVal = !curr[action];
      const updated = { ...curr, [action]: nextVal };
      if (nextVal && action !== "read" && !updated.read && canAccess(modKey, "read")) {
        updated.read = true;
      }
      return { ...prev, [modKey]: updated };
    });
  };

  const handleToggleUserRow = (modKey) => {
    const mod = getModuleDef(modKey);
    const allowedActs = (mod ? mod.actions : []).filter((a) => canAccess(modKey, a));
    if (!allowedActs.length) return;
    setUmPermissions((prev) => {
      const curr = prev[modKey] || { read: false, create: false, edit: false, delete: false };
      const allChecked = allowedActs.every((a) => Boolean(curr[a]));
      const next = { ...curr };
      for (const a of allowedActs) {
        next[a] = !allChecked;
      }
      return { ...prev, [modKey]: next };
    });
  };

  const applyUserPermPreset = (mode) => {
    setUmPermissions(() => {
      const next = buildEmptyPermissions();
      if (mode === "clear") return next;
      for (const mod of ADMIN_PERMISSION_MODULES) {
        if (mode === "read") {
          next[mod.key].read = mod.actions.includes("read") && canAccess(mod.key, "read");
        } else if (mode === "max") {
          for (const a of mod.actions) {
            next[mod.key][a] = canAccess(mod.key, a);
          }
        }
      }
      return next;
    });
  };

  const handleSavePortalUser = async (e) => {
    e.preventDefault();
    if (userSaving) return;
    const cleanName = umName.trim();
    const cleanEmail = umEmail.trim().toLowerCase();
    const cleanPass = umPassword;
    if (!cleanName) {
      setUserModalError("Full Name is required.");
      return;
    }
    if (!umId && !cleanEmail) {
      setUserModalError("Email address is required.");
      return;
    }
    if (!umId && cleanPass.length < 6) {
      setUserModalError("Password must be at least 6 characters.");
      return;
    }
    if (umId && cleanPass && cleanPass.length < 6) {
      setUserModalError("New password must be at least 6 characters.");
      return;
    }
    const hasAnyRead = Object.values(umPermissions).some((p) => Boolean(p && p.read));
    if (!hasAnyRead) {
      setUserModalError("Please select at least one section with Read permission.");
      return;
    }
    setUserModalError("");
    setUserSaving(true);
    try {
      const payload = {
        name: cleanName,
        email: cleanEmail,
        phone: umPhone.trim(),
        permissions: umPermissions
      };
      if (cleanPass) payload.password = cleanPass;

      if (umId) {
        await api.updateAdminUser(umId, payload);
        if (umId === adminSession?.id) {
          const meRes = await api.getAdminMe().catch(() => null);
          const tok = getAdminToken();
          if (meRes?.admin && tok) setAdminAuth(tok, meRes.admin);
        }
        showToast(`Portal user "${cleanName}" updated`);
      } else {
        await api.createAdminUser(payload);
        showToast(`Portal user "${cleanName}" created`);
      }
      setUserModalOpen(false);
      await fetchAdminData();
    } catch (err) {
      const msg = err.message || "Failed to save portal user";
      setUserModalError(msg);
      showToast(msg);
    } finally {
      setUserSaving(false);
    }
  };

  const handleDeletePortalUser = (user) => {
    if (!user || user.isSuperAdmin || user.id === adminSession?.id) return;
    askConfirm({
      title: "Delete Portal User?",
      message: `Are you sure you want to remove "${user.name}" (${user.email})? Their admin portal access will be revoked immediately.`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteAdminUser(user.id);
          setPortalUsers((prev) => prev.filter((u) => u.id !== user.id));
          showToast(`Portal user "${user.name}" removed`);
        } catch (err) {
          showErrorPopover({
            title: "Delete Portal User Failed",
            message: err.message || "Failed to delete portal user"
          });
        }
      }
    });
  };

  const handlePublishBlog = async (e) => {
    e.preventDefault();
    if (!blogTitle.trim() || !blogBody.trim()) return;
    try {
      await api.createBlogPost({
        title: blogTitle.trim(),
        category: blogCat,
        body: blogBody.trim()
      });
      await reloadStorefront();
      setBlogTitle("");
      setBlogBody("");
      showToast("Blog article published live!");
    } catch (err) {
      showErrorPopover({
        title: "Publish Blog Failed",
        message: err.message || "Failed to publish blog article"
      });
    }
  };

  const handleDeleteBlog = (post) => {
    askConfirm({
      title: "Delete Blog Story?",
      message: `Are you sure you want to remove "${post.title}" from /blog?`,
      confirmLabel: "OK, Remove",
      onConfirm: async () => {
        try {
          await api.deleteBlogPost(post.id);
          await reloadStorefront();
          showToast("Blog post removed");
        } catch (err) {
          showErrorPopover({
            title: "Delete Blog Failed",
            message: err.message || "Failed to remove blog post"
          });
        }
      }
    });
  };

  const handleSaveSettings = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (settingsSaving) return;
    setSettingsSaving(true);
    const slides = setTicker
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const freeMin = Math.max(
      99,
      Math.floor(Number(String(setFreeMin).replace(/\D+/g, "")) || 499)
    );
    try {
      await api.updateSettings({
        brand: {
          name: setStoreName.trim() || "MarinaMarket",
          tagline: setTagline.trim(),
          phone: setPhone.trim(),
          whatsappNumber: setWhatsappNumber.trim() || "918925189720",
          email: setEmail.trim(),
          address: setAddress.trim(),
          freeDeliveryMin: freeMin
        },
        tickerSlides: slides.length
          ? slides
          : ["Free Home Delivery above ₹499", "Fresh & Hygienic Seafood"]
      });
      await reloadStorefront();
      showToast("Store settings saved! Live across site.");
    } catch (err) {
      showErrorPopover({
        title: "Save Settings Failed",
        message: err.message || "Failed to save settings"
      });
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleResetDemo = () => {
    askConfirm({
      title: "Reset Storefront to Defaults?",
      message:
        "This will restore all categories, products, reviews, blog posts, orders, and brand settings back to demo defaults.",
      confirmLabel: "OK, Reset",
      onConfirm: async () => {
        try {
          await api.resetStorefront();
          await Promise.all([reloadStorefront(), fetchAdminData()]);
          showToast("Storefront restored to clean demo defaults!");
        } catch (err) {
          showErrorPopover({
            title: "Reset Failed",
            message: err.message || "Failed to reset storefront"
          });
        }
      }
    });
  };

  const totalRev = orders.filter((o) => o.status !== "Cancelled").reduce((s, o) => s + (Number(o.total) || 0), 0);
  const activeOrdersCount = orders.filter((o) => o.status !== "Delivered" && o.status !== "Cancelled").length;

  const counts = { Pending: 0, "Packed on Ice": 0, "Out for Delivery": 0, Delivered: 0 };
  orders.forEach((o) => {
    if (counts[o.status] !== undefined) counts[o.status] += 1;
  });
  const totalOrdersDenom = Math.max(1, orders.length);
  const barColors = {
    Pending: "#c28b29",
    "Packed on Ice": "#28587b",
    "Out for Delivery": "#8f1626",
    Delivered: "#1d6f42"
  };

  const filteredProds = products.filter((p) => {
    const okCat = prodCatFilter === "all" || p.category === prodCatFilter;
    const q = prodSearch.trim().toLowerCase();
    const okTxt =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.localName || "").toLowerCase().includes(q);
    return okCat && okTxt;
  });

  const filteredOrders = orders.filter((o) => {
    const stMatch = orderStatusFilter === "all" || o.status === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    const txMatch =
      !q ||
      o.id.toLowerCase().includes(q) ||
      o.customer.toLowerCase().includes(q) ||
      (o.phone || "").includes(q);
    return stMatch && txMatch;
  });

  // Sales Overview SVG chart points computed smoothly from real orders + baseline curve
  const salesChartData = useMemo(() => {
    const basePoints = [14, 18, 22, 28, 31, 39, 36, 44, 48, 56, 52, 68];
    const orderPoints = orders
      .slice(0, 12)
      .reverse()
      .map((o) => Math.max(12, Math.min(95, Math.round((Number(o.total) || 400) / 25))));
    const merged = basePoints.map((b, idx) =>
      orderPoints[idx] !== undefined ? Math.round((b + orderPoints[idx]) * 0.7) : b
    );
    const width = 620;
    const height = 220;
    const padX = 18;
    const padY = 24;
    const maxV = Math.max(...merged, 60);
    const pts = merged.map((v, i) => {
      const x = padX + (i / (merged.length - 1)) * (width - padX * 2);
      const y = height - padY - (v / maxV) * (height - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val: v };
    });
    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    const areaPath = `${linePath} L${pts[pts.length - 1].x},${height - 8} L${pts[0].x},${height - 8} Z`;
    return { width, height, pts, linePath, areaPath };
  }, [orders]);

  const switchTab = (tabKey) => {
    navigate(`/admin/${tabKey}`, { replace: true });
    setMobileSidebarOpen(false);
  };

  const navItems = useMemo(
    () =>
      [
        { key: "dashboard", label: "Dashboard", icon: GridIcon },
        { key: "analytics", label: "Analytics", icon: ChartIcon },
        { key: "products", label: "Products", icon: CubeIcon, badge: products.length },
        { key: "studio", label: "Image Studio", icon: SparklesIcon },
        { key: "categories", label: "Categories", icon: TagIcon, badge: categories.length },
        { key: "bestsellers", label: "Most Sold Fish", icon: SparklesIcon },
        { key: "orders", label: "Orders", icon: CartIcon, badge: activeOrdersCount || undefined },
        { key: "inquiries", label: "Customer Inquiries", icon: ChatIcon, badge: inquiries.length || undefined },
        { key: "customers", label: "Customers", icon: UsersIcon, badge: customers.length || undefined },
        { key: "intelligence", label: "Customer Insights", icon: SparklesIcon },
        { key: "automation", label: "Automation", icon: MegaphoneIcon },
        { key: "reviews", label: "Reviews", icon: StarIcon },
        { key: "blog", label: "Blog & Recipes", icon: PenIcon },
        { key: "ticker", label: "Popups & Ticker", icon: MegaphoneIcon },
        { key: "settings", label: "Settings", icon: GearIcon },
        { key: "users", label: "Users & Access", icon: ShieldUsersIcon, badge: portalUsers.length || undefined }
      ].filter((item) => canAccess(item.key, "read")),
    [
      canAccess,
      products.length,
      categories.length,
      activeOrdersCount,
      inquiries.length,
      customers.length,
      portalUsers.length
    ]
  );

  const firstAllowedTab = navItems.length ? navItems[0].key : null;

  const activeNavLabel =
    (navItems.find((item) => item.key === activeTab) || {}).label || "Admin Portal";

  const filteredCustomers = customers.filter((c) => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.name || "").toLowerCase().includes(q) ||
      (c.email || "").toLowerCase().includes(q) ||
      (c.phone || "").toLowerCase().includes(q) ||
      (c.address || "").toLowerCase().includes(q) ||
      (c.pincode || "").toLowerCase().includes(q)
    );
  });

  const filteredUsers = portalUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.name || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      (u.phone || "").toLowerCase().includes(q)
    );
  });

  const [selectedIds, setSelectedIds] = useState({});
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    setSelectedIds({});
  }, [activeTab, adminSession]);

  const toggleSelectRow = useCallback((key, id) => {
    const strId = String(id);
    setSelectedIds((prev) => {
      const cur = Array.isArray(prev[key]) ? prev[key] : [];
      const exists = cur.includes(strId);
      return {
        ...prev,
        [key]: exists ? cur.filter((x) => x !== strId) : [...cur, strId]
      };
    });
  }, []);

  const toggleSelectList = useCallback((key, ids) => {
    const strIds = ids.map(String);
    if (!strIds.length) return;
    setSelectedIds((prev) => {
      const cur = new Set(Array.isArray(prev[key]) ? prev[key] : []);
      const allChecked = strIds.every((id) => cur.has(id));
      if (allChecked) {
        strIds.forEach((id) => cur.delete(id));
      } else {
        strIds.forEach((id) => cur.add(id));
      }
      return { ...prev, [key]: Array.from(cur) };
    });
  }, []);

  const setExactSelection = useCallback((key, ids) => {
    setSelectedIds((prev) => ({ ...prev, [key]: ids.map(String) }));
  }, []);

  const clearSelection = useCallback((key) => {
    setSelectedIds((prev) => {
      if (!prev[key]?.length) return prev;
      return { ...prev, [key]: [] };
    });
  }, []);

  const computeSelection = (key, pageIds, allIds) => {
    const validAll = new Set(allIds.map(String));
    const selected = (selectedIds[key] || []).filter((id) => validAll.has(id));
    const selectedSet = new Set(selected);
    const pageList = pageIds.map(String);
    const allPageChecked = pageList.length > 0 && pageList.every((id) => selectedSet.has(id));
    return { selected, selectedSet, pageList, allIds: Array.from(validAll), allPageChecked };
  };

  const runBulkDelete = ({ key, label, ids, deleteFn, afterSuccess }) => {
    const uniqueIds = Array.from(new Set((ids || []).map(String))).filter(Boolean);
    if (!uniqueIds.length || bulkDeleting) return;
    askConfirm({
      title: `Delete ${uniqueIds.length} ${label}${uniqueIds.length === 1 ? "" : "s"}?`,
      message: `Are you sure you want to permanently remove ${uniqueIds.length} selected ${label}${
        uniqueIds.length === 1 ? "" : "s"
      }? This action cannot be undone.`,
      confirmLabel: `OK, Delete (${uniqueIds.length})`,
      onConfirm: async () => {
        setBulkDeleting(true);
        let okCount = 0;
        const succeededIds = [];
        let lastError = "";
        const blockedItems = [];
        let blockedFilterCatId = "";
        for (const id of uniqueIds) {
          try {
            await deleteFn(id);
            okCount += 1;
            succeededIds.push(id);
          } catch (err) {
            lastError = err?.message || "Failed to delete record";
            if (err?.data?.code === "CATEGORY_HAS_PRODUCTS" && Array.isArray(err.data.linkedProducts)) {
              const cName = err.data.categoryName || id;
              if (!blockedFilterCatId) blockedFilterCatId = err.data.categoryId || id;
              err.data.linkedProducts.forEach((p) => {
                blockedItems.push({ ...p, categoryName: cName });
              });
            }
          }
        }
        if (typeof afterSuccess === "function" && succeededIds.length) {
          await afterSuccess(succeededIds);
        }
        setSelectedIds((prev) => ({
          ...prev,
          [key]: (prev[key] || []).filter((id) => !succeededIds.includes(String(id)))
        }));
        setBulkDeleting(false);
        if (okCount === uniqueIds.length) {
          showToast(`Removed ${okCount} ${label}${okCount === 1 ? "" : "s"}`);
        } else {
          showErrorPopover({
            title: okCount > 0 ? "Some Items Could Not Be Deleted" : `Cannot Delete ${label === "category" ? "Categories" : "Selected Items"}`,
            message:
              blockedItems.length > 0
                ? `${okCount > 0 ? `Removed ${okCount} empty item(s). ` : ""}Categories that still have products linked cannot be deleted until those products are removed or moved:`
                : okCount > 0
                ? `Removed ${okCount} of ${uniqueIds.length} item(s). Error: ${lastError}`
                : lastError || `Failed to delete selected ${label}s`,
            items: blockedItems,
            filterCategoryId: blockedFilterCatId && canAccess("products", "read") ? blockedFilterCatId : ""
          });
        }
      }
    });
  };

  const productListSource = activeTab === "bestsellers" ? filteredProds.filter((p) => p.mostSold) : filteredProds;
  const prodPageKey = activeTab === "bestsellers" ? "bestsellers" : "products";
  const prodMeta = getPaginated(prodPageKey, productListSource);
  const catMeta = getPaginated("categories", categories);
  const ordMeta = getPaginated("orders", filteredOrders);
  const inqMeta = getPaginated("inquiries", inquiries);
  const custMeta = getPaginated("customers", filteredCustomers);
  const usersMeta = getPaginated("users", filteredUsers);

  const prodSel = computeSelection(
    prodPageKey,
    prodMeta.rows.map((p) => p.id),
    productListSource.map((p) => p.id)
  );
  const catSel = computeSelection(
    "categories",
    catMeta.rows.map((c) => c.id),
    categories.map((c) => c.id)
  );
  const ordSel = computeSelection(
    "orders",
    ordMeta.rows.map((o) => o.id),
    filteredOrders.map((o) => o.id)
  );
  const inqSel = computeSelection(
    "inquiries",
    inqMeta.rows.map((i) => i.id),
    inquiries.map((i) => i.id)
  );
  const custSel = computeSelection(
    "customers",
    custMeta.rows.map((c) => c.id),
    filteredCustomers.map((c) => c.id)
  );
  const userRevIds = userReviews.map((r) => String(r._id || r.id)).filter(Boolean);
  const curatedRevIds = testimonials
    .filter((t) => t.isDefault && (t._id || t.id))
    .map((t) => String(t._id || t.id));
  const allReviewDbIds = [...userRevIds, ...curatedRevIds];
  const revSel = computeSelection("reviews", allReviewDbIds, allReviewDbIds);
  const blogSel = computeSelection(
    "blog",
    blogPosts.map((b) => b.id),
    blogPosts.map((b) => b.id)
  );
  const userDeletablePageIds = usersMeta.rows
    .filter((u) => !u.isSuperAdmin && u.id !== adminSession?.id)
    .map((u) => u.id);
  const userDeletableAllIds = filteredUsers
    .filter((u) => !u.isSuperAdmin && u.id !== adminSession?.id)
    .map((u) => u.id);
  const usersSel = computeSelection("users", userDeletablePageIds, userDeletableAllIds);

  // Signed-out Admin Sign-In Gate (never stay on an /admin/:tab sub-route while signed out)
  if (!adminSession && rawTab) return null;

  if (!adminSession) {
    return (
      <main className="admin-shell">
        <div className="container">
          <section id="adminGateView" className="py-3 py-md-4">
            <div className="admin-gate-card mx-auto">
              <div className="row g-0">
                <div className="col-lg-5 admin-gate-dark p-4 p-lg-5 d-flex flex-column justify-content-between">
                  <div>
                    <div className="d-flex align-items-center gap-3 mb-3">
                      <img
                        src="/assets/images/kpk-logo.webp"
                        alt="K.P.K Sea Foods"
                        className="rounded-circle border border-warning"
                        style={{ width: "52px", height: "52px", objectFit: "cover", background: "#0b0e12" }}
                      />
                      <div>
                        <div className="h6 fw-bold mb-0" style={{ color: "var(--gold-bright)", fontFamily: "'Playfair Display',serif" }}>
                          K.P.K Sea Foods
                        </div>
                        <small style={{ color: "#e2b8b8", fontSize: "0.68rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>
                          Admin Control Room
                        </small>
                      </div>
                    </div>
                    <h1 className="h3 fw-bold mb-2">Storefront Management Portal</h1>
                    <p className="small mb-3" style={{ color: "rgba(247,238,222,0.82)", lineHeight: 1.55 }}>
                      Upload category photos, upload up to 3 item photos &amp; 1 video, assign custom ratings, and manage live orders.
                    </p>
                  </div>
                  <div
                    className="p-3 rounded-4"
                    style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(212,164,72,0.35)" }}
                  >
                    <div className="small fw-bold mb-1" style={{ color: "var(--gold-bright)" }}>
                      Authorized Staff Portal
                    </div>
                    <div className="small" style={{ color: "#f7eedc" }}>
                      Sign in with your administrator email and passcode to manage products, orders, customers, and storefront content.
                    </div>
                  </div>
                </div>

                <div className="col-lg-7 p-4 p-lg-5 bg-white d-flex flex-column justify-content-center">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                    <h2 className="h4 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
                      {adminLoginMode === "forgot"
                        ? "Reset Portal Passcode"
                        : adminLoginMode === "otp"
                        ? "Email OTP Sign In"
                        : "Admin & Staff Sign In"}
                    </h2>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                      style={{ color: "var(--crimson)", fontSize: "0.8rem" }}
                      onClick={() => {
                        setAdminAuthErr("");
                        setAdminAuthMsg("");
                        setAdminLoginMode((prev) => (prev === "otp" ? "password" : "otp"));
                      }}
                    >
                      {adminLoginMode === "otp" ? "Use Passcode" : "Login via Email OTP"}
                    </button>
                  </div>
                  <p className="small mb-3" style={{ color: "var(--text-muted)" }}>
                    Verify administrator or staff portal access to manage MarinaMarket operations.
                  </p>

                  {adminAuthErr && (
                    <div className="alert alert-danger py-2 px-3 rounded-3 small mb-3" role="alert">
                      {adminAuthErr}
                    </div>
                  )}
                  {adminAuthMsg && (
                    <div className="alert alert-success py-2 px-3 rounded-3 small mb-3" role="status">
                      {adminAuthMsg}
                    </div>
                  )}

                  <form id="adminLoginForm" autoComplete="off" onSubmit={handleLoginSubmit}>
                    <div className="mb-3">
                      <label htmlFor="adminEmailInput" className="form-label small fw-semibold">
                        Admin or Staff Email
                      </label>
                      {adminLoginMode === "password" ? (
                        <input
                          id="adminEmailInput"
                          name="kpk_portal_login_field"
                          type="email"
                          className="form-control rounded-3"
                          placeholder="Enter administrator or staff email"
                          autoComplete="new-password"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          data-bwignore="true"
                          data-form-type="other"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                        />
                      ) : (
                        <div className="input-group">
                          <input
                            id="adminEmailInput"
                            name="kpk_portal_otp_field"
                            type="email"
                            className="form-control rounded-start-3"
                            placeholder="Enter registered email"
                            autoComplete="new-password"
                            data-lpignore="true"
                            data-1p-ignore="true"
                            data-bwignore="true"
                            data-form-type="other"
                            required
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-dark rounded-end-3 px-3 fw-semibold"
                            id="sendAdminOtpBtn"
                            disabled={adminOtpSending}
                            onClick={() =>
                              handleSendAdminOtp(adminLoginMode === "forgot" ? "admin-reset" : "admin-login")
                            }
                          >
                            {adminOtpSending ? "Sending..." : "Send 6-Digit OTP"}
                          </button>
                        </div>
                      )}
                    </div>

                    {adminLoginMode === "password" ? (
                      <div className="mb-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label htmlFor="adminPassInput" className="form-label small fw-semibold mb-0">
                            Admin Passcode / Password
                          </label>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                            style={{ color: "var(--crimson)", fontSize: "0.78rem" }}
                            id="adminForgotPassBtn"
                            onClick={() => {
                              setAdminAuthErr("");
                              setAdminAuthMsg("");
                              setAdminLoginMode("forgot");
                            }}
                          >
                            Forgot Passcode?
                          </button>
                        </div>
                        <SecretInput
                          id="adminPassInput"
                          className="form-control rounded-3"
                          placeholder="Enter administrator or staff passcode"
                          required
                          value={loginPass}
                          onChange={(e) => setLoginPass(e.target.value)}
                        />
                      </div>
                    ) : (
                      <>
                        <div className="mb-3">
                          <label htmlFor="adminOtpInput" className="form-label small fw-semibold">
                            6-Digit Email OTP
                          </label>
                          <input
                            id="adminOtpInput"
                            type="text"
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            className="form-control rounded-3"
                            placeholder="Enter 6-digit OTP sent to your email"
                            required
                            value={adminOtp}
                            onChange={(e) => setAdminOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          />
                        </div>

                        {adminLoginMode === "forgot" && (
                          <div className="row g-2 mb-3">
                            <div className="col-12 col-sm-6">
                              <label htmlFor="adminResetNewPass" className="form-label small fw-semibold">
                                New Passcode
                              </label>
                              <SecretInput
                                id="adminResetNewPass"
                                className="form-control rounded-3"
                                placeholder="Min 6 characters"
                                minLength={6}
                                required
                                value={adminResetPass}
                                onChange={(e) => setAdminResetPass(e.target.value)}
                              />
                            </div>
                            <div className="col-12 col-sm-6">
                              <label htmlFor="adminResetConfirmPass" className="form-label small fw-semibold">
                                Confirm Passcode
                              </label>
                              <SecretInput
                                id="adminResetConfirmPass"
                                className="form-control rounded-3"
                                placeholder="Re-enter passcode"
                                minLength={6}
                                required
                                value={adminResetConfirm}
                                onChange={(e) => setAdminResetConfirm(e.target.value)}
                              />
                            </div>
                            {adminResetMismatch && (
                              <div className="col-12">
                                <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.78rem" }}>
                                  Passcodes do not match.
                                </small>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="text-end mb-2">
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none text-muted fw-semibold"
                            style={{ fontSize: "0.76rem" }}
                            onClick={() => {
                              setAdminAuthErr("");
                              setAdminAuthMsg("");
                              setAdminLoginMode("password");
                            }}
                          >
                            &larr; Back to Passcode Login
                          </button>
                        </div>
                      </>
                    )}

                    <div className="d-flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={loginBusy || (adminLoginMode === "forgot" && adminResetMismatch)}
                        className="btn-primary-brand w-100 justify-content-center"
                      >
                        {loginBusy
                          ? "Verifying..."
                          : adminLoginMode === "forgot"
                          ? "Reset Passcode & Enter Panel →"
                          : adminLoginMode === "otp"
                          ? "Verify OTP & Enter Panel →"
                          : "Access Admin Panel →"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  // Authenticated SaaS Admin Workspace (Matches Reference Screenshots)
  return (
    <div className="saas-admin-layout" id="adminWorkspaceView">
      {/* Left Fixed Sidebar */}
      <aside className={`saas-sidebar${mobileSidebarOpen ? " open" : ""}`}>
        <div className="saas-sidebar-brand">
          <img
            src={resolveAssetUrl(brand.logo || "/assets/images/kpk-logo.webp")}
            alt={brand.name || "MarinaMarket"}
            className="saas-brand-logo"
          />
          <div className="min-w-0 flex-grow-1">
            <div className="saas-brand-title text-truncate">{brand.name || "MarinaMarket"}</div>
            <div className="saas-brand-sub text-truncate">K.P.K Sea Foods Admin</div>
          </div>
          <button
            type="button"
            className="saas-sidebar-close d-xl-none"
            aria-label="Close menu"
            title="Close menu"
            onClick={() => setMobileSidebarOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>

        <nav className="saas-sidebar-nav" aria-label="Admin Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isAct = activeTab === item.key;
            return (
              <Link
                key={item.key}
                to={`/admin/${item.key}`}
                className={`saas-nav-btn${isAct ? " active" : ""}`}
                onClick={() => setMobileSidebarOpen(false)}
              >
                <Icon />
                <span className="text-truncate">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="saas-nav-badge">{item.badge}</span>
                )}
              </Link>
            );
          })}

          <Link to="/home" className="saas-nav-btn mt-1">
            <StorefrontIcon />
            <span>View Storefront</span>
          </Link>
        </nav>

        <div className="saas-sidebar-footer">
          <div className="saas-owner-card">
            <div className="saas-owner-avatar">
              {(adminSession.name || "A").charAt(0).toUpperCase()}
            </div>
            <div className="flex-grow-1 min-w-0">
              <div className="fw-semibold text-white text-truncate" style={{ fontSize: "0.82rem", lineHeight: 1.2 }}>
                {adminSession.name || (isSuperAdmin ? "Owner" : "Portal User")}
              </div>
              <div className="text-truncate" style={{ fontSize: "0.68rem", color: "#d8c6aa" }} id="adminIdentityText">
                {isSuperAdmin ? "Super Admin" : "Portal User"} • {adminSession.email}
              </div>
            </div>
            <button
              type="button"
              id="adminChangePasswordBtn"
              className="saas-owner-logout"
              style={{
                borderColor: "rgba(212, 164, 72, 0.42)",
                background: "rgba(212, 164, 72, 0.16)",
                color: "var(--gold-bright)"
              }}
              title="Change Password"
              aria-label="Change Password"
              onClick={openPwdModal}
            >
              <KeyLockIcon />
            </button>
            <button
              type="button"
              id="adminLogoutBtn"
              className="saas-owner-logout"
              title="Sign Out"
              aria-label="Sign Out"
              onClick={logoutAdmin}
            >
              <LogoutIcon />
            </button>
          </div>
        </div>
      </aside>

      {mobileSidebarOpen && (
        <div
          className="saas-sidebar-backdrop d-xl-none"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content Workspace */}
      <main className="saas-main">
        {/* Mobile & Tablet Top Bar (Menu Icon, Active Tab Title, Exit Icon) */}
        <div className="saas-mobile-topbar d-xl-none">
          <button
            type="button"
            className="saas-topbar-icon-btn"
            aria-label="Open menu"
            title="Menu"
            onClick={() => setMobileSidebarOpen((v) => !v)}
          >
            <MenuIcon />
          </button>
          <span className="saas-mobile-topbar-title text-truncate">{activeNavLabel}</span>
          <button
            type="button"
            className="saas-topbar-icon-btn saas-topbar-exit-btn"
            aria-label="Sign Out"
            title="Sign Out"
            onClick={logoutAdmin}
          >
            <LogoutIcon />
          </button>
        </div>

        {!firstAllowedTab && (
          <div className="saas-card text-center py-5">
            <h1 className="saas-page-title mb-2">No Admin Sections Assigned</h1>
            <p className="saas-page-sub mb-0">
              Your portal account currently has no Read permissions enabled. Ask your Super Admin to grant section access under Users &amp; Access.
            </p>
          </div>
        )}

        {/* TAB: DASHBOARD (Screenshot 1) */}
        {activeTab === "dashboard" && canAccess("dashboard", "read") && (
          <div id="pane-overview">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Welcome back, {adminSession.name || "Admin"}</h1>
                <p className="saas-page-sub mb-0">
                  Here&apos;s what&apos;s happening with your store today. {formatTodayDate()}
                </p>
              </div>
              <div className="d-flex flex-wrap gap-2">
                {canAccess("categories", "create") && (
                  <button
                    type="button"
                    className="btn btn-sm btn-white bg-white border rounded-3 px-3 py-2 fw-semibold"
                    id="topAddCatBtn"
                    onClick={() => {
                      switchTab("categories");
                      openCategoryModal(null);
                    }}
                  >
                    + Add Category
                  </button>
                )}
                {canAccess("products", "create") && (
                  <button
                    type="button"
                    className="saas-btn-purple py-2 px-3"
                    id="topAddProductBtn"
                    onClick={() => {
                      switchTab("products");
                      openProductModal(null);
                    }}
                  >
                    + Add Product
                  </button>
                )}
              </div>
            </div>

            {/* 5 KPI Cards Row */}
            <div className="row row-cols-2 row-cols-md-3 row-cols-xl-5 g-2 g-md-3 mb-4">
              <div className="col">
                <div
                  className="saas-kpi-card"
                  role={canAccess("products", "read") ? "button" : undefined}
                  onClick={() => canAccess("products", "read") && switchTab("products")}
                >
                  <div className="saas-kpi-icon-box" style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}>
                    <CubeIcon />
                  </div>
                  <div className="saas-kpi-label">Total Products</div>
                  <div className="saas-kpi-value" id="kpiProducts">
                    {products.length}
                  </div>
                  <div className="saas-kpi-meta" style={{ color: "var(--crimson)" }}>
                    &#8599; Live in DB
                  </div>
                </div>
              </div>

              <div className="col">
                <div
                  className="saas-kpi-card"
                  role={canAccess("categories", "read") ? "button" : undefined}
                  onClick={() => canAccess("categories", "read") && switchTab("categories")}
                >
                  <div className="saas-kpi-icon-box" style={{ background: "#efe4d2", color: "var(--obsidian)" }}>
                    <TagIcon />
                  </div>
                  <div className="saas-kpi-label">Total Categories</div>
                  <div className="saas-kpi-value">{categories.length}</div>
                  <div className="saas-kpi-meta" style={{ color: "#7a5818" }}>
                    &#8599; Live in DB
                  </div>
                </div>
              </div>

              <div className="col">
                <div
                  className="saas-kpi-card"
                  role={canAccess("orders", "read") ? "button" : undefined}
                  onClick={() => canAccess("orders", "read") && switchTab("orders")}
                >
                  <div className="saas-kpi-icon-box" style={{ background: "#fae6e4", color: "var(--crimson)" }}>
                    <CartIcon />
                  </div>
                  <div className="saas-kpi-label">Total Orders</div>
                  <div className="saas-kpi-value" id="kpiOrders">
                    {orders.length}
                  </div>
                  <div className="saas-kpi-meta" style={{ color: "var(--crimson-dark)" }}>
                    &#8599; Storefront orders
                  </div>
                </div>
              </div>

              <div className="col">
                <div
                  className="saas-kpi-card"
                  role={canAccess("inquiries", "read") ? "button" : undefined}
                  onClick={() => canAccess("inquiries", "read") && switchTab("inquiries")}
                >
                  <div className="saas-kpi-icon-box" style={{ background: "var(--gold-soft)", color: "#7a5818" }}>
                    <ChatIcon />
                  </div>
                  <div className="saas-kpi-label">Customer Inquiries</div>
                  <div className="saas-kpi-value" id="kpiReviews">
                    {inquiries.length}
                  </div>
                  <div className="saas-kpi-meta" style={{ color: "#7a5818" }}>
                    &#8599; {inquiries.length === 0 ? "All read" : `${inquiries.length} messages`}
                  </div>
                </div>
              </div>

              <div className="col">
                <div className="saas-kpi-card">
                  <div
                    className="saas-kpi-icon-box"
                    style={{
                      background: "linear-gradient(135deg, #211519 0%, var(--crimson-dark) 100%)",
                      color: "var(--gold-bright)"
                    }}
                  >
                    <span className="fw-bold" style={{ fontSize: "1rem" }}>₹</span>
                  </div>
                  <div className="saas-kpi-label">Total Revenue</div>
                  <div className="saas-kpi-value" id="kpiRevenue">
                    ₹{totalRev.toLocaleString("en-IN")}
                  </div>
                  <div className="saas-kpi-meta" style={{ color: "var(--crimson)" }}>
                    &#8599; Real earnings
                  </div>
                </div>
              </div>
            </div>

            {/* Sales Overview Chart + Recent Orders Row */}
            <div className="row g-4 mb-4">
              <div className="col-12 col-xl-7">
                <div className="saas-card h-100 d-flex flex-column justify-content-between">
                  <div className="d-flex align-items-start justify-content-between gap-2 mb-3">
                    <div>
                      <h2 className="h6 fw-bold mb-1" style={{ color: "var(--text-dark)" }}>
                        Sales Overview
                      </h2>
                      <div className="small text-muted">Live store traffic &amp; order value</div>
                    </div>
                    <span className="saas-live-pill">
                      &#8599; Live Data
                    </span>
                  </div>

                  <div className="w-100 overflow-hidden pt-2">
                    <svg
                      viewBox={`0 0 ${salesChartData.width} ${salesChartData.height}`}
                      className="w-100"
                      style={{ height: "230px", display: "block" }}
                      aria-label="Sales Overview Chart"
                    >
                      <defs>
                        <linearGradient id="saasSalesGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#8f1626" stopOpacity="0.22" />
                          <stop offset="100%" stopColor="#8f1626" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      <path d={salesChartData.areaPath} fill="url(#saasSalesGrad)" />
                      <path
                        d={salesChartData.linePath}
                        fill="none"
                        stroke="#8f1626"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {salesChartData.pts.map((pt, i) => (
                        <circle
                          key={i}
                          cx={pt.x}
                          cy={pt.y}
                          r="3.8"
                          fill="#fcf8f2"
                          stroke="#8f1626"
                          strokeWidth="2.2"
                        />
                      ))}
                    </svg>
                  </div>
                </div>
              </div>

              <div className="col-12 col-xl-5">
                <div className="saas-card h-100">
                  <div className="d-flex align-items-center justify-content-between mb-3">
                    <h2 className="h6 fw-bold mb-0" style={{ color: "var(--text-dark)" }}>
                      Recent Orders
                    </h2>
                    {canAccess("orders", "read") && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                        style={{ color: "var(--crimson)", fontSize: "0.8rem" }}
                        onClick={() => switchTab("orders")}
                      >
                        View all
                      </button>
                    )}
                  </div>

                  <div id="overviewOrdersTbody">
                    {!orders.length ? (
                      <div className="text-center py-4 small text-muted">No orders yet.</div>
                    ) : (
                      orders.slice(0, 5).map((o) => (
                        <div key={o.id} className="saas-recent-order-row">
                          <div>
                            <div className="fw-bold" style={{ color: "var(--text-dark)", fontSize: "0.9rem" }}>
                              #{o.id}
                            </div>
                            <div className="text-muted d-flex align-items-center gap-1" style={{ fontSize: "0.73rem" }}>
                              <ClockIcon />
                              <span>
                                {formatOrderDate(o)} • {o.customer}
                              </span>
                            </div>
                          </div>
                          <div className="text-end">
                            <div className="fw-bold" style={{ color: "var(--text-dark)", fontSize: "0.9rem" }}>
                              ₹{Number(o.total || 0).toLocaleString("en-IN")}
                            </div>
                            <span className={`saas-status-pill ${saasStatusClass(o.status)}`}>
                              {o.status}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Dispatch Breakdown & Quick Actions Row */}
            <div className="row g-4">
              <div className="col-12 col-lg-7">
                <div className="saas-card h-100">
                  <h2 className="h6 fw-bold mb-3" style={{ color: "var(--text-dark)" }}>
                    Order Dispatch Breakdown
                  </h2>
                  <div className="d-flex flex-column gap-3">
                    {Object.keys(counts).map((st) => {
                      const pct = Math.round((counts[st] / totalOrdersDenom) * 100);
                      return (
                        <div key={st}>
                          <div className="d-flex justify-content-between small mb-1">
                            <span className="fw-semibold">{st}</span>
                            <span className="text-muted">
                              {counts[st]} ({pct}%)
                            </span>
                          </div>
                          <div className="progress" style={{ height: "8px", borderRadius: "999px", background: "#efe4d2" }}>
                            <div
                              className="progress-bar"
                              style={{ width: `${pct}%`, background: barColors[st], borderRadius: "999px" }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="col-12 col-lg-5">
                <div className="saas-card h-100 d-flex flex-column justify-content-between">
                  <div>
                    <h2 className="h6 fw-bold mb-2" style={{ color: "var(--text-dark)" }}>
                      Quick Store Actions
                    </h2>
                    <p className="small text-muted mb-3">
                      Jump directly to adding seafood catches, categories, or resetting demo defaults.
                    </p>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    {canAccess("categories", "create") && (
                      <button
                        type="button"
                        className="btn btn-sm btn-dark rounded-3 px-3 py-2 fw-semibold"
                        id="quickNewCatBtn"
                        onClick={() => {
                          switchTab("categories");
                          openCategoryModal(null);
                        }}
                      >
                        + New Category
                      </button>
                    )}
                    {canAccess("products", "create") && (
                      <button
                        type="button"
                        className="saas-btn-purple py-2 px-3"
                        id="quickNewProdBtn"
                        onClick={() => {
                          switchTab("products");
                          openProductModal(null);
                        }}
                      >
                        + New Item
                      </button>
                    )}
                    {canAccess("settings", "delete") && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger rounded-3 px-3 py-2 fw-semibold"
                        id="overviewResetBtn"
                        onClick={handleResetDemo}
                      >
                        Reset Demo Data
                      </button>
                    )}
                    {!canAccess("categories", "create") &&
                      !canAccess("products", "create") &&
                      !canAccess("settings", "delete") && (
                        <span className="small text-muted">Read-only overview mode active for your role.</span>
                      )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: PRODUCTS */}
        {(activeTab === "products" || activeTab === "bestsellers") && canAccess(activeTab, "read") && (
          <div id="pane-products">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">
                  {activeTab === "bestsellers" ? "Most Sold Fish Showcase" : "Products & Media"}
                </h1>
                <p className="saas-page-sub mb-0">
                  {activeTab === "bestsellers"
                    ? "Toggle which catches appear inside the Most Sold Fish showcase on the Home page."
                    : "Manage seafood items, upload up to 3 images and 1 video, prices, and ratings."}
                </p>
              </div>
              {canAccess("products", "create") && (
                <button
                  type="button"
                  className="saas-btn-purple"
                  id="addProductBtn"
                  onClick={() => openProductModal(null)}
                >
                  + Add New Item
                </button>
              )}
            </div>

            <div className="saas-card">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <input
                    type="text"
                    id="adminProdSearch"
                    className="form-control form-control-sm saas-input"
                    style={{ width: "220px" }}
                    placeholder="Search seafood..."
                    value={prodSearch}
                    onChange={(e) => {
                      setProdSearch(e.target.value);
                      setTablePage(prodPageKey, 1);
                    }}
                  />
                  <select
                    id="adminProdCatFilter"
                    className="form-select form-select-sm saas-input"
                    style={{ width: "180px" }}
                    value={prodCatFilter}
                    onChange={(e) => {
                      setProdCatFilter(e.target.value);
                      setTablePage(prodPageKey, 1);
                    }}
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="small text-muted fw-semibold">
                  {prodMeta.total} item(s)
                </span>
              </div>

              <BulkSelectionBar
                selectedCount={canAccess("products", "delete") ? prodSel.selected.length : 0}
                totalSelectableCount={prodSel.allIds.length}
                itemLabel="product"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection(prodPageKey, prodSel.allIds)}
                onClear={() => clearSelection(prodPageKey)}
                onDeleteSelected={() =>
                  runBulkDelete({
                    key: prodPageKey,
                    label: "product",
                    ids: prodSel.selected,
                    deleteFn: (id) => api.deleteProduct(id),
                    afterSuccess: async () => reloadStorefront()
                  })
                }
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("products", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all products on page"
                            checked={prodSel.allPageChecked}
                            disabled={!prodSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList(prodPageKey, prodSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Catch &amp; Media</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Rating</th>
                      <th>Best Seller</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="adminProductsTbody">
                    {prodMeta.rows.map((p) => {
                      const imgList =
                        Array.isArray(p.images) && p.images.length ? p.images : [p.image];
                      const isRowSel = prodSel.selectedSet.has(String(p.id));
                      return (
                        <tr key={p.id} className={isRowSel ? "saas-row-selected" : undefined}>
                          {canAccess("products", "delete") && (
                            <td>
                              <input
                                type="checkbox"
                                className="form-check-input saas-bulk-check"
                                aria-label={`Select ${p.name}`}
                                checked={isRowSel}
                                disabled={bulkDeleting}
                                onChange={() => toggleSelectRow(prodPageKey, p.id)}
                              />
                            </td>
                          )}
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              <img
                                src={resolveAssetUrl(imgList[0] || PLACEHOLDER_IMG)}
                                alt={p.name}
                                style={{
                                  width: "46px",
                                  height: "36px",
                                  objectFit: "contain",
                                  background: "var(--cream-card)",
                                  borderRadius: "8px",
                                  padding: "3px"
                                }}
                              />
                              <div>
                                <div className="fw-bold text-dark">{p.name}</div>
                                <small className="text-muted">
                                  {imgList.length} img{imgList.length > 1 ? "s" : ""}
                                  {p.video ? " • 1 video" : ""}
                                </small>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className="badge rounded-pill"
                              style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}
                            >
                              {p.category}
                            </span>
                          </td>
                          <td className="fw-bold">
                            ₹{getEffectivePrice(p)} <small className="text-muted fw-normal">/ {p.unit}</small>
                            {hasProductOffer(p) && (
                              <div>
                                <span className="badge rounded-pill text-bg-danger me-1" style={{ fontSize: "0.65rem" }}>
                                  {p.offerPercent}% OFF
                                </span>
                                <small className="text-muted text-decoration-line-through fw-normal">₹{Number(p.price)}</small>
                              </div>
                            )}
                          </td>
                          <td>
                            <span style={{ color: "#f59e0b" }}>&#9733;</span>{" "}
                            <strong>{p.rating || "4.8"}</strong>
                          </td>
                          <td>
                            {canAccess("bestsellers", "edit") || canAccess("products", "edit") ? (
                              <button
                                type="button"
                                className={`btn btn-sm rounded-pill px-2 py-0 ${
                                  p.mostSold ? "btn-warning fw-bold" : "btn-outline-secondary"
                                }`}
                                onClick={() => handleToggleBestSeller(p.id)}
                              >
                                {p.mostSold ? "★ Top Catch" : "☆ Standard"}
                              </button>
                            ) : (
                              <span
                                className={`badge rounded-pill px-2 py-1 ${
                                  p.mostSold ? "bg-warning text-dark" : "bg-light text-secondary border"
                                }`}
                              >
                                {p.mostSold ? "★ Top Catch" : "☆ Standard"}
                              </span>
                            )}
                          </td>
                          <td className="text-end text-nowrap">
                            <div className="saas-action-group">
                              <Link
                                to={`/product?id=${encodeURIComponent(p.id)}`}
                                className="saas-action-icon-btn"
                                title="View Product"
                                aria-label="View Product"
                              >
                                <EyeIcon />
                              </Link>
                              {canAccess("products", "edit") && (
                                <button
                                  type="button"
                                  className="saas-action-icon-btn saas-action-edit"
                                  title="Edit Product"
                                  aria-label="Edit Product"
                                  onClick={() => openProductModal(p)}
                                >
                                  <EditIcon />
                                </button>
                              )}
                              {canAccess("products", "delete") && (
                                <button
                                  type="button"
                                  className="saas-action-icon-btn saas-action-delete"
                                  title="Delete Product"
                                  aria-label="Delete Product"
                                  onClick={() => handleDeleteProduct(p)}
                                >
                                  <TrashIcon />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!prodMeta.rows.length && (
                      <tr>
                        <td colSpan={canAccess("products", "delete") ? 7 : 6} className="text-center py-4 text-muted">
                          No matching products found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={prodMeta}
                onPageChange={(page) => setTablePage(prodPageKey, page)}
                onSizeChange={(size) => setTableSize(prodPageKey, size)}
              />
            </div>
          </div>
        )}

        {/* TAB: EDITORIAL IMAGE STUDIO PAGE */}
        {activeTab === "studio" && canAccess("products", "read") && (
          <div id="pane-studio">
            <ImageStudio
              mode="page"
              open
              max={4}
              products={products}
              showToast={showToast}
              onProductSaved={reloadStorefront}
            />
          </div>
        )}

        {/* TAB: CATEGORIES */}
        {activeTab === "categories" && canAccess("categories", "read") && (
          <div id="pane-categories">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Categories</h1>
                <p className="saas-page-sub mb-0">
                  Organize seafood varieties and upload category cover thumbnails.
                </p>
              </div>
              {canAccess("categories", "create") && (
                <button
                  type="button"
                  className="saas-btn-purple"
                  id="addCategoryBtn"
                  onClick={() => openCategoryModal(null)}
                >
                  + Add New Category
                </button>
              )}
            </div>

            <div className="saas-card">
              <BulkSelectionBar
                selectedCount={canAccess("categories", "delete") ? catSel.selected.length : 0}
                totalSelectableCount={catSel.allIds.length}
                itemLabel="category"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection("categories", catSel.allIds)}
                onClear={() => clearSelection("categories")}
                onDeleteSelected={() => {
                  const blockedEntries = catSel.selected
                    .map((cid) => ({
                      cat: categories.find((c) => String(c.id) === String(cid)),
                      linked: products.filter((p) => String(p.category) === String(cid))
                    }))
                    .filter((entry) => entry.cat && entry.linked.length > 0);

                  if (blockedEntries.length > 0) {
                    const catNames = blockedEntries.map((b) => `"${b.cat.name}"`).join(", ");
                    const involvedItems = blockedEntries.flatMap(({ cat, linked }) =>
                      linked.map((p) => ({
                        id: p.id,
                        name: p.name,
                        localName: p.localName || "",
                        price: Number(p.price) || 0,
                        unit: p.unit || "kg",
                        image: (Array.isArray(p.images) && p.images[0]) || p.image || PLACEHOLDER_IMG,
                        categoryName: cat.name
                      }))
                    );
                    showErrorPopover({
                      title: "Cannot Delete Selected Category",
                      message: `${catNames} cannot be deleted because ${involvedItems.length} linked product${
                        involvedItems.length === 1 ? " is" : "s are"
                      } involved. Delete or move those products first before deleting the category.`,
                      items: involvedItems,
                      filterCategoryId:
                        blockedEntries.length === 1 && canAccess("products", "read")
                          ? blockedEntries[0].cat.id
                          : ""
                    });
                    return;
                  }

                  runBulkDelete({
                    key: "categories",
                    label: "category",
                    ids: catSel.selected,
                    deleteFn: (id) => api.deleteCategory(id),
                    afterSuccess: async () => reloadStorefront()
                  });
                }}
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("categories", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all categories on page"
                            checked={catSel.allPageChecked}
                            disabled={!catSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList("categories", catSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Uploaded Image</th>
                      <th>Category Name</th>
                      <th>Variety</th>
                      <th>Description</th>
                      <th>Items</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="adminCategoriesTbody">
                    {!catMeta.rows.length ? (
                      <tr>
                        <td colSpan={canAccess("categories", "delete") ? 7 : 6} className="text-center py-4 text-muted">
                          No categories yet. Click + Add New Category.
                        </td>
                      </tr>
                    ) : (
                      catMeta.rows.map((c) => {
                        const linkedCount = products.filter((p) => p.category === c.id).length;
                        const hasImg = Boolean(
                          c.image && !(c.image === PLACEHOLDER_IMG && c.id !== "fresh-fish")
                        );
                        const isRowSel = catSel.selectedSet.has(String(c.id));
                        return (
                          <tr key={c.id} className={isRowSel ? "saas-row-selected" : undefined}>
                            {canAccess("categories", "delete") && (
                              <td>
                                <input
                                  type="checkbox"
                                  className="form-check-input saas-bulk-check"
                                  aria-label={`Select ${c.name}`}
                                  checked={isRowSel}
                                  disabled={bulkDeleting}
                                  onChange={() => toggleSelectRow("categories", c.id)}
                                />
                              </td>
                            )}
                            <td>
                              {hasImg ? (
                                <img
                                  src={resolveAssetUrl(c.image)}
                                  alt={c.name}
                                  style={{
                                    width: "54px",
                                    height: "42px",
                                    objectFit: "contain",
                                    background: "var(--cream-card)",
                                    borderRadius: "10px",
                                    border: "1px solid #e2d4bd",
                                    padding: "3px"
                                  }}
                                />
                              ) : (
                                <div className="saas-thumb-empty" title="No image uploaded">
                                  <ImagePlaceholderIcon />
                                </div>
                              )}
                            </td>
                            <td>
                              <div className="fw-bold text-dark">{c.name}</div>
                              <small className="text-muted">ID: {c.id}</small>
                            </td>
                            <td>
                              <span
                                className="badge rounded-pill"
                                style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}
                              >
                                {c.count || "—"}
                              </span>
                            </td>
                            <td>
                              <small className="text-muted">{c.description || ""}</small>
                            </td>
                            <td className="fw-bold">{linkedCount}</td>
                            <td className="text-end text-nowrap">
                              <div className="saas-action-group">
                                {canAccess("categories", "edit") ? (
                                  <button
                                    type="button"
                                    className="saas-action-icon-btn saas-action-edit"
                                    title="View / Edit Category"
                                    aria-label="View / Edit Category"
                                    onClick={() => openCategoryModal(c)}
                                  >
                                    <EditIcon />
                                  </button>
                                ) : (
                                  <span className="small text-muted">—</span>
                                )}
                                {canAccess("categories", "delete") && (
                                  <button
                                    type="button"
                                    className="saas-action-icon-btn saas-action-delete"
                                    title="Delete Category"
                                    aria-label="Delete Category"
                                    onClick={() => handleDeleteCategory(c)}
                                  >
                                    <TrashIcon />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={catMeta}
                onPageChange={(page) => setTablePage("categories", page)}
                onSizeChange={(size) => setTableSize("categories", size)}
              />
            </div>
          </div>
        )}

        {/* TAB: ORDERS */}
        {activeTab === "orders" && canAccess("orders", "read") && (
          <div id="pane-orders">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Orders</h1>
                <p className="saas-page-sub mb-0">
                  Track customer orders, update dispatch progress, and manage deliveries.
                </p>
              </div>
              <button
                type="button"
                id="ordersRefreshBtn"
                className="btn btn-sm btn-white bg-white border rounded-3 px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2"
                disabled={ordersRefreshing}
                onClick={handleRefreshOrders}
              >
                <RefreshIcon spinning={ordersRefreshing} />
                <span>{ordersRefreshing ? "Refreshing..." : "Refresh"}</span>
              </button>
            </div>

            <div className="saas-card">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                <div className="d-flex flex-wrap gap-2" id="orderStatusFilters">
                  {["all", "Pending", "Packed on Ice", "Out for Delivery", "Delivered", "Cancelled"].map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`btn btn-sm rounded-pill px-3 fw-semibold ${
                        orderStatusFilter === st
                          ? "text-white"
                          : "btn-light border text-muted"
                      }`}
                      style={
                        orderStatusFilter === st
                          ? { background: "linear-gradient(135deg, var(--crimson) 0%, var(--crimson-dark) 100%)" }
                          : undefined
                      }
                      onClick={() => {
                        setOrderStatusFilter(st);
                        setTablePage("orders", 1);
                      }}
                    >
                      {st === "all" ? "All Orders" : st}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  id="adminOrderSearch"
                  className="form-control form-control-sm saas-input"
                  style={{ width: "220px" }}
                  placeholder="Find ID or customer..."
                  value={orderSearch}
                  onChange={(e) => {
                    setOrderSearch(e.target.value);
                    setTablePage("orders", 1);
                  }}
                />
              </div>

              <BulkSelectionBar
                selectedCount={canAccess("orders", "delete") ? ordSel.selected.length : 0}
                totalSelectableCount={ordSel.allIds.length}
                itemLabel="order"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection("orders", ordSel.allIds)}
                onClear={() => clearSelection("orders")}
                onDeleteSelected={() =>
                  runBulkDelete({
                    key: "orders",
                    label: "order",
                    ids: ordSel.selected,
                    deleteFn: (id) => api.deleteOrder(id),
                    afterSuccess: async (okIds) =>
                      setOrders((prev) => prev.filter((o) => !okIds.includes(String(o.id))))
                  })
                }
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("orders", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all orders on page"
                            checked={ordSel.allPageChecked}
                            disabled={!ordSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList("orders", ordSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Order ID</th>
                      <th>Customer &amp; Address</th>
                      <th>Items Ordered</th>
                      <th>Total / Method</th>
                      <th>Update Status</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="adminOrdersTbody">
                    {!ordMeta.rows.length ? (
                      <tr>
                        <td colSpan={canAccess("orders", "delete") ? 7 : 6} className="text-center py-4 text-muted">
                          No orders match this filter.
                        </td>
                      </tr>
                    ) : (
                      ordMeta.rows.map((o) => {
                        const itemSummary = (o.items || []).map((it) => `${it.qty}× ${it.name}`).join(", ");
                        const isRowSel = ordSel.selectedSet.has(String(o.id));
                        return (
                          <tr key={o.id} className={isRowSel ? "saas-row-selected" : undefined}>
                            {canAccess("orders", "delete") && (
                              <td>
                                <input
                                  type="checkbox"
                                  className="form-check-input saas-bulk-check"
                                  aria-label={`Select order ${o.id}`}
                                  checked={isRowSel}
                                  disabled={bulkDeleting}
                                  onChange={() => toggleSelectRow("orders", o.id)}
                                />
                              </td>
                            )}
                            <td>
                              <div className="fw-bold" style={{ color: "var(--crimson)" }}>
                                #{o.id}
                              </div>
                              <small className="text-muted">{formatOrderDate(o)}</small>
                            </td>
                            <td>
                              <div className="fw-semibold text-dark">{o.customer}</div>
                              <small className="text-muted">
                                {o.phone} • {o.address || ""}
                              </small>
                            </td>
                            <td>
                              <small className="fw-medium">{itemSummary || "Mixed catch"}</small>
                            </td>
                            <td>
                              <div className="fw-bold">₹{Number(o.total) || 0}</div>
                              <small className="text-muted">{o.method || "UPI"}</small>
                            </td>
                            <td>
                              <select
                                className="form-select form-select-sm rounded-pill fw-semibold"
                                style={{ minWidth: "155px" }}
                                value={o.status}
                                disabled={!canAccess("orders", "edit")}
                                onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}
                              >
                                {["Pending", "Packed on Ice", "Out for Delivery", "Delivered", "Cancelled"].map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                              <div className="small mt-1" style={{ color: "var(--text-muted)" }}>
                                Payment: <strong>{o.paymentStatus || "unpaid"}</strong>
                              </div>
                            </td>
                            <td className="text-end">
                              <div className="saas-action-group">
                                {canAccess("orders", "delete") ? (
                                  <button
                                    type="button"
                                    className="saas-action-icon-btn saas-action-delete"
                                    title="Delete Order"
                                    aria-label="Delete Order"
                                    onClick={() => handleDeleteOrder(o)}
                                  >
                                    <TrashIcon />
                                  </button>
                                ) : (
                                  <span className="small text-muted">—</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={ordMeta}
                onPageChange={(page) => setTablePage("orders", page)}
                onSizeChange={(size) => setTableSize("orders", size)}
              />
            </div>
          </div>
        )}

        {/* TAB: CUSTOMER INQUIRIES */}
        {activeTab === "inquiries" && canAccess("inquiries", "read") && (
          <div id="pane-inquiries">
            <div className="mb-4">
              <h1 className="saas-page-title mb-1">Customer Inquiries</h1>
              <p className="saas-page-sub mb-0">
                Messages submitted via the Contact page stored in Supabase PostgreSQL.
              </p>
            </div>

            <div className="saas-card">
              <BulkSelectionBar
                selectedCount={canAccess("inquiries", "delete") ? inqSel.selected.length : 0}
                totalSelectableCount={inqSel.allIds.length}
                itemLabel="inquiry"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection("inquiries", inqSel.allIds)}
                onClear={() => clearSelection("inquiries")}
                onDeleteSelected={() =>
                  runBulkDelete({
                    key: "inquiries",
                    label: "inquiry",
                    ids: inqSel.selected,
                    deleteFn: (id) => api.deleteInquiry(id),
                    afterSuccess: async (okIds) =>
                      setInquiries((prev) => prev.filter((inq) => !okIds.includes(String(inq.id))))
                  })
                }
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("inquiries", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all inquiries on page"
                            checked={inqSel.allPageChecked}
                            disabled={!inqSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList("inquiries", inqSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Customer</th>
                      <th>Topic</th>
                      <th>Message</th>
                      <th>Received</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!inqMeta.rows.length ? (
                      <tr>
                        <td colSpan={canAccess("inquiries", "delete") ? 6 : 5} className="text-center py-4 text-muted">
                          No customer inquiries yet. All caught up!
                        </td>
                      </tr>
                    ) : (
                      inqMeta.rows.map((inq) => {
                        const isRowSel = inqSel.selectedSet.has(String(inq.id));
                        return (
                        <tr key={inq.id} className={isRowSel ? "saas-row-selected" : undefined}>
                          {canAccess("inquiries", "delete") && (
                            <td>
                              <input
                                type="checkbox"
                                className="form-check-input saas-bulk-check"
                                aria-label={`Select inquiry from ${inq.name}`}
                                checked={isRowSel}
                                disabled={bulkDeleting}
                                onChange={() => toggleSelectRow("inquiries", inq.id)}
                              />
                            </td>
                          )}
                          <td>
                            <div className="fw-bold text-dark">{inq.name}</div>
                            <small className="text-muted">{inq.phone}</small>
                          </td>
                          <td>
                            <span className="badge rounded-pill" style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}>
                              {inq.topic}
                            </span>
                          </td>
                          <td>
                            <small>{inq.message}</small>
                          </td>
                          <td>
                            <small className="text-muted">
                              {inq.createdAt ? formatOrderDate(inq) : "Recent"}
                            </small>
                          </td>
                          <td className="text-end">
                            <div className="saas-action-group">
                              {canAccess("inquiries", "delete") ? (
                                <button
                                  type="button"
                                  className="saas-action-icon-btn saas-action-delete"
                                  title="Delete Inquiry"
                                  aria-label="Delete Inquiry"
                                  onClick={() => handleDeleteInquiry(inq)}
                                >
                                  <TrashIcon />
                                </button>
                              ) : (
                                <span className="small text-muted">—</span>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={inqMeta}
                onPageChange={(page) => setTablePage("inquiries", page)}
                onSizeChange={(size) => setTableSize("inquiries", size)}
              />
            </div>
          </div>
        )}

        {/* TAB: CUSTOMER INSIGHTS / INTELLIGENCE */}
        {activeTab === "intelligence" && canAccess("intelligence", "read") && (
          <IntelPanel showToast={showToast} canEditSettings={canAccess("settings", "edit")} />
        )}

        {/* TAB: ANALYTICS */}
        {activeTab === "analytics" && canAccess("analytics", "read") && (
          <AnalyticsPanel showToast={showToast} canEdit={canAccess("settings", "edit")} />
        )}

        {/* TAB: AUTOMATION / COMMS */}
        {activeTab === "automation" && canAccess("automation", "read") && (
          <AutomationPanel showToast={showToast} canEdit={canAccess("settings", "edit")} />
        )}

        {/* TAB: CUSTOMERS */}
        {activeTab === "customers" && canAccess("customers", "read") && (
          <div id="pane-customers">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Customers</h1>
                <p className="saas-page-sub mb-0">
                  Registered MarinaMarket customers, individual order history, and account controls.
                </p>
              </div>
              <span className="saas-live-pill">{customers.length} Registered</span>
            </div>

            <div className="saas-card">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <input
                  type="text"
                  id="adminCustSearch"
                  className="form-control form-control-sm saas-input"
                  style={{ width: "240px" }}
                  placeholder="Search customer name, email, phone..."
                  value={custSearch}
                  onChange={(e) => {
                    setCustSearch(e.target.value);
                    setTablePage("customers", 1);
                  }}
                />
                <span className="small text-muted fw-semibold">{custMeta.total} customer(s)</span>
              </div>

              <BulkSelectionBar
                selectedCount={canAccess("customers", "delete") ? custSel.selected.length : 0}
                totalSelectableCount={custSel.allIds.length}
                itemLabel="customer"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection("customers", custSel.allIds)}
                onClear={() => clearSelection("customers")}
                onDeleteSelected={() =>
                  runBulkDelete({
                    key: "customers",
                    label: "customer",
                    ids: custSel.selected,
                    deleteFn: (id) => api.deleteCustomer(id),
                    afterSuccess: async (okIds) =>
                      setCustomers((prev) => prev.filter((c) => !okIds.includes(String(c.id))))
                  })
                }
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("customers", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all customers on page"
                            checked={custSel.allPageChecked}
                            disabled={!custSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList("customers", custSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Member</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Pincode</th>
                      <th>Orders / Spent</th>
                      <th>Sign-In Method</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!custMeta.rows.length ? (
                      <tr>
                        <td colSpan={canAccess("customers", "delete") ? 8 : 7} className="text-center py-4 text-muted">
                          No matching customers found.
                        </td>
                      </tr>
                    ) : (
                      custMeta.rows.map((c) => {
                        const isRowSel = custSel.selectedSet.has(String(c.id));
                        return (
                        <tr key={c.id} className={isRowSel ? "saas-row-selected" : undefined}>
                          {canAccess("customers", "delete") && (
                            <td>
                              <input
                                type="checkbox"
                                className="form-check-input saas-bulk-check"
                                aria-label={`Select ${c.name}`}
                                checked={isRowSel}
                                disabled={bulkDeleting}
                                onChange={() => toggleSelectRow("customers", c.id)}
                              />
                            </td>
                          )}
                          <td className="fw-bold text-dark">{c.name}</td>
                          <td>{c.email}</td>
                          <td>{c.phone || "—"}</td>
                          <td>
                            {c.address ? (
                              <div className="small text-dark text-truncate" style={{ maxWidth: "180px" }} title={c.address}>
                                {c.address}
                              </div>
                            ) : null}
                            <small className="text-muted">{c.pincode || "—"}</small>
                          </td>
                          <td>
                            <div className="fw-bold" style={{ color: "var(--crimson)" }}>
                              {c.ordersCount || 0} order{c.ordersCount === 1 ? "" : "s"}
                            </div>
                            <small className="text-muted">
                              ₹{Number(c.totalSpent || 0).toLocaleString("en-IN")} spent
                            </small>
                          </td>
                          <td>
                            <span className="badge rounded-pill text-uppercase" style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}>
                              {c.provider || "local"}
                            </span>
                          </td>
                          <td className="text-end text-nowrap">
                            <div className="saas-action-group">
                              <button
                                type="button"
                                className="saas-action-icon-btn"
                                title="View Customer Details & Orders"
                                aria-label="View Customer Details"
                                onClick={() => handleViewCustomer(c)}
                              >
                                <EyeIcon />
                              </button>
                              {canAccess("customers", "edit") && (
                                <button
                                  type="button"
                                  className="saas-action-icon-btn"
                                  title="Give Personal Offer Code"
                                  aria-label={`Give Offer Code to ${c.name}`}
                                  onClick={() => setOfferPresetCustomer({ id: c.id, name: c.name, email: c.email })}
                                >
                                  <TagIcon />
                                </button>
                              )}
                              {canAccess("customers", "delete") && (
                                <button
                                  type="button"
                                  className="saas-action-icon-btn saas-action-delete"
                                  title="Delete Customer"
                                  aria-label="Delete Customer"
                                  onClick={() => handleDeleteCustomer(c)}
                                >
                                  <TrashIcon />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={custMeta}
                onPageChange={(page) => setTablePage("customers", page)}
                onSizeChange={(size) => setTableSize("customers", size)}
              />
            </div>

            <PromoOffersPanel
              customers={customers}
              canEdit={canAccess("customers", "edit") || canAccess("customers", "create") || canAccess("settings", "edit")}
              canDelete={canAccess("customers", "delete") || canAccess("customers", "edit") || canAccess("settings", "edit")}
              showToast={showToast}
              askConfirm={askConfirm}
              presetCustomer={offerPresetCustomer}
              onClearPreset={() => setOfferPresetCustomer(null)}
              refreshToken={offersRefreshTick}
              onOffersChanged={() => {
                setOffersRefreshTick((n) => n + 1);
                reloadStorefront();
              }}
            />
          </div>
        )}

        {/* TAB: REVIEWS */}
        {activeTab === "reviews" && canAccess("reviews", "read") && (
          <div id="pane-reviews">
            <div className="mb-4">
              <h1 className="saas-page-title mb-1">Reviews</h1>
              <p className="saas-page-sub mb-0">
                Create new customer reviews or remove existing reviews shown on the Home page.
              </p>
            </div>

            <div className="row g-4">
              {canAccess("reviews", "create") && (
                <div className="col-12 col-lg-5">
                  <div className="saas-card">
                    <h2 className="h6 fw-bold mb-3">Create New Review</h2>
                    <form id="adminAddReviewForm" className="d-flex flex-column gap-3" onSubmit={handleCreateReview}>
                      <div>
                        <label className="saas-field-label" htmlFor="revNameInput">
                          Customer Name *
                        </label>
                        <input
                          id="revNameInput"
                          type="text"
                          className="form-control saas-input"
                          placeholder="e.g., Priya S., Anna Nagar"
                          required
                          value={revName}
                          onChange={(e) => setRevName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="saas-field-label" htmlFor="revRatingInput">
                          Rating *
                        </label>
                        <select
                          id="revRatingInput"
                          className="form-select saas-input"
                          value={revRating}
                          onChange={(e) => setRevRating(e.target.value)}
                        >
                          <option value="5">5 Stars ★★★★★</option>
                          <option value="4">4 Stars ★★★★☆</option>
                          <option value="3">3 Stars ★★★☆☆</option>
                          <option value="2">2 Stars ★★☆☆☆</option>
                          <option value="1">1 Star ★☆☆☆☆</option>
                        </select>
                      </div>
                      <div>
                        <label className="saas-field-label" htmlFor="revQuoteInput">
                          Review Comment *
                        </label>
                        <textarea
                          id="revQuoteInput"
                          rows="3"
                          className="form-control saas-input"
                          placeholder="Write customer feedback..."
                          required
                          value={revQuote}
                          onChange={(e) => setRevQuote(e.target.value)}
                        />
                      </div>
                      <button type="submit" disabled={revSaving} className="saas-btn-purple w-100">
                        {revSaving ? "Adding..." : "Add Review →"}
                      </button>
                    </form>
                  </div>
                </div>
              )}

              <div className={canAccess("reviews", "create") ? "col-12 col-lg-7" : "col-12"}>
                {canAccess("reviews", "delete") && (
                  <BulkSelectionBar
                    selectedCount={revSel.selected.length}
                    totalSelectableCount={revSel.allIds.length}
                    itemLabel="review"
                    busy={bulkDeleting}
                    onSelectAllMatching={() => setExactSelection("reviews", revSel.allIds)}
                    onClear={() => clearSelection("reviews")}
                    onDeleteSelected={() =>
                      runBulkDelete({
                        key: "reviews",
                        label: "review",
                        ids: revSel.selected,
                        deleteFn: (id) => api.deleteReview(id),
                        afterSuccess: async () => reloadStorefront()
                      })
                    }
                  />
                )}

                <div className="saas-card mb-4">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                    <h2 className="h6 fw-bold mb-0">Customer Submitted Reviews ({userReviews.length})</h2>
                    {canAccess("reviews", "delete") && userRevIds.length > 0 && (
                      <label className="d-inline-flex align-items-center gap-2 small text-muted mb-0" style={{ cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          className="form-check-input saas-bulk-check mt-0"
                          checked={userRevIds.every((id) => revSel.selectedSet.has(id))}
                          disabled={bulkDeleting}
                          onChange={() => toggleSelectList("reviews", userRevIds)}
                        />
                        <span>Select all</span>
                      </label>
                    )}
                  </div>
                  <div id="adminReviewsList" className="d-flex flex-column gap-2">
                    {!userReviews.length ? (
                      <div className="p-4 rounded-3 border text-center small text-muted">
                        No customer submitted reviews yet. Add one using the form or via the Home page.
                      </div>
                    ) : (
                      userReviews.map((r) => {
                        const revId = String(r._id || r.id || "");
                        const isRowSel = revSel.selectedSet.has(revId);
                        return (
                        <div
                          key={revId}
                          className={`p-3 rounded-3 border d-flex align-items-start justify-content-between gap-2 ${
                            isRowSel ? "saas-row-selected" : "bg-light"
                          }`}
                        >
                          <div className="d-flex align-items-start gap-2">
                            {canAccess("reviews", "delete") && revId && (
                              <input
                                type="checkbox"
                                className="form-check-input saas-bulk-check mt-1"
                                aria-label={`Select review by ${r.name}`}
                                checked={isRowSel}
                                disabled={bulkDeleting}
                                onChange={() => toggleSelectRow("reviews", revId)}
                              />
                            )}
                            <div>
                              <div className="fw-bold small">
                                {r.name}{" "}
                                <span style={{ color: "#f59e0b" }}>{"★".repeat(Number(r.rating) || 5)}</span>
                              </div>
                              <p className="small mb-0 text-muted">&ldquo;{r.quote}&rdquo;</p>
                            </div>
                          </div>
                          {canAccess("reviews", "delete") && (
                            <button
                              type="button"
                              className="saas-action-icon-btn saas-action-delete"
                              title="Delete Review"
                              aria-label="Delete Review"
                              onClick={() => handleDeleteReview(r)}
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="saas-card">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                    <h2 className="h6 fw-bold mb-0">
                      Featured Storefront Testimonials ({testimonials.filter((t) => t.isDefault).length})
                    </h2>
                    {canAccess("reviews", "delete") && curatedRevIds.length > 0 && (
                      <label className="d-inline-flex align-items-center gap-2 small text-muted mb-0" style={{ cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          className="form-check-input saas-bulk-check mt-0"
                          checked={curatedRevIds.every((id) => revSel.selectedSet.has(id))}
                          disabled={bulkDeleting}
                          onChange={() => toggleSelectList("reviews", curatedRevIds)}
                        />
                        <span>Select all</span>
                      </label>
                    )}
                  </div>
                  <div className="d-flex flex-column gap-2">
                    {testimonials
                      .filter((t) => t.isDefault)
                      .map((t, idx) => {
                        const tid = String(t._id || t.id || "");
                        const isRowSel = Boolean(tid && revSel.selectedSet.has(tid));
                        return (
                        <div
                          key={tid || idx}
                          className={`p-3 rounded-3 border d-flex align-items-start justify-content-between gap-2 ${
                            isRowSel ? "saas-row-selected" : "bg-white"
                          }`}
                        >
                          <div className="d-flex align-items-start gap-2">
                            {tid && canAccess("reviews", "delete") && (
                              <input
                                type="checkbox"
                                className="form-check-input saas-bulk-check mt-1"
                                aria-label={`Select testimonial by ${t.name}`}
                                checked={isRowSel}
                                disabled={bulkDeleting}
                                onChange={() => toggleSelectRow("reviews", tid)}
                              />
                            )}
                            <div>
                              <div className="fw-bold small">
                                {t.name} <span style={{ color: "#f59e0b" }}>{"★".repeat(t.rating || 5)}</span>
                              </div>
                              <small className="text-muted">&ldquo;{t.quote}&rdquo;</small>
                            </div>
                          </div>
                          {tid && canAccess("reviews", "delete") && (
                            <button
                              type="button"
                              className="saas-action-icon-btn saas-action-delete"
                              title="Delete Review"
                              aria-label="Delete Review"
                              onClick={() => handleDeleteReview(t)}
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: BLOG & RECIPES */}
        {activeTab === "blog" && canAccess("blog", "read") && (
          <div id="pane-blog">
            <div className="mb-4">
              <h1 className="saas-page-title mb-1">Blog &amp; Recipes</h1>
              <p className="saas-page-sub mb-0">
                Publish seafood stories, freshness checklists, and recipes live to /blog.
              </p>
            </div>

            <div className="row g-4">
              {canAccess("blog", "create") && (
                <div className="col-12 col-lg-5">
                <div className="saas-card">
                  <h2 className="h6 fw-bold mb-3">Publish New Article</h2>
                  <form id="adminAddBlogForm" className="d-flex flex-column gap-3" onSubmit={handlePublishBlog}>
                    <div>
                      <label className="saas-field-label" htmlFor="blogTitleInput">
                        Article Title
                      </label>
                      <input
                        id="blogTitleInput"
                        type="text"
                        className="form-control saas-input"
                        placeholder="Recipe / Guide title..."
                        required
                        value={blogTitle}
                        onChange={(e) => setBlogTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="saas-field-label" htmlFor="blogCatInput">
                        Category
                      </label>
                      <select
                        id="blogCatInput"
                        className="form-select saas-input"
                        value={blogCat}
                        onChange={(e) => setBlogCat(e.target.value)}
                      >
                        <option>Recipes</option>
                        <option>Freshness Guide</option>
                        <option>Kitchen Tips</option>
                        <option>Nutrition</option>
                      </select>
                    </div>
                    <div>
                      <label className="saas-field-label" htmlFor="blogBodyInput">
                        Article Body
                      </label>
                      <textarea
                        id="blogBodyInput"
                        rows="4"
                        className="form-control saas-input"
                        placeholder="Write crisp recipe steps or freshness advice..."
                        required
                        value={blogBody}
                        onChange={(e) => setBlogBody(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="saas-btn-purple w-100">
                      Publish to /blog &rarr;
                    </button>
                  </form>
                </div>
              </div>
              )}

              <div className={canAccess("blog", "create") ? "col-12 col-lg-7" : "col-12"}>
                <div className="saas-card">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                    <h2 className="h6 fw-bold mb-0">Published Posts ({blogPosts.length})</h2>
                    {canAccess("blog", "delete") && blogSel.allIds.length > 0 && (
                      <label className="d-inline-flex align-items-center gap-2 small text-muted mb-0" style={{ cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          className="form-check-input saas-bulk-check mt-0"
                          checked={blogSel.allPageChecked}
                          disabled={bulkDeleting}
                          onChange={() => toggleSelectList("blog", blogSel.pageList)}
                        />
                        <span>Select all</span>
                      </label>
                    )}
                  </div>
                  {canAccess("blog", "delete") && (
                    <BulkSelectionBar
                      selectedCount={blogSel.selected.length}
                      totalSelectableCount={blogSel.allIds.length}
                      itemLabel="post"
                      busy={bulkDeleting}
                      onSelectAllMatching={() => setExactSelection("blog", blogSel.allIds)}
                      onClear={() => clearSelection("blog")}
                      onDeleteSelected={() =>
                        runBulkDelete({
                          key: "blog",
                          label: "blog post",
                          ids: blogSel.selected,
                          deleteFn: (id) => api.deleteBlogPost(id),
                          afterSuccess: async () => reloadStorefront()
                        })
                      }
                    />
                  )}
                  <div id="adminBlogList" className="d-flex flex-column gap-2">
                    {blogPosts.map((b) => {
                      const isRowSel = blogSel.selectedSet.has(String(b.id));
                      return (
                      <div
                        key={b.id}
                        className={`p-3 rounded-3 border d-flex align-items-center justify-content-between gap-2 ${
                          isRowSel ? "saas-row-selected" : "bg-white"
                        }`}
                      >
                        <div className="d-flex align-items-center gap-2">
                          {canAccess("blog", "delete") && (
                            <input
                              type="checkbox"
                              className="form-check-input saas-bulk-check mt-0"
                              aria-label={`Select post ${b.title}`}
                              checked={isRowSel}
                              disabled={bulkDeleting}
                              onChange={() => toggleSelectRow("blog", b.id)}
                            />
                          )}
                          <div>
                            <div className="fw-semibold text-dark small">{b.title}</div>
                            <small className="text-muted">
                              {b.category} • {b.date}
                            </small>
                          </div>
                        </div>
                        {canAccess("blog", "delete") && (
                          <button
                            type="button"
                            className="saas-action-icon-btn saas-action-delete"
                            title="Delete Blog Post"
                            aria-label="Delete Blog Post"
                            onClick={() => handleDeleteBlog(b)}
                          >
                            <TrashIcon />
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: TICKER & PROMO BAR */}
        {activeTab === "ticker" && canAccess("ticker", "read") && (
          <div id="pane-ticker">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Popups &amp; Announcement Bar</h1>
                <p className="saas-page-sub mb-0">
                  Manage the rotating top utility ticker slides shown across every storefront page.
                </p>
              </div>
              {canAccess("ticker", "edit") && (
                <button
                  type="button"
                  className="saas-btn-purple"
                  disabled={settingsSaving}
                  onClick={handleSaveSettings}
                >
                  <SaveIcon />
                  <span>{settingsSaving ? "Saving..." : "Save Ticker Bar"}</span>
                </button>
              )}
            </div>

            <div className="saas-card">
              <div className="d-flex align-items-center gap-2 mb-3">
                <div className="saas-card-header-icon">
                  <MegaphoneIcon />
                </div>
                <h2 className="h6 fw-bold mb-0">Top Announcement Ticker Slides</h2>
              </div>
              <label className="saas-field-label" htmlFor="tickerQuickInput">
                One announcement per line
              </label>
              <textarea
                id="tickerQuickInput"
                rows="4"
                className="form-control saas-input mb-3"
                readOnly={!canAccess("ticker", "edit")}
                value={setTicker}
                onChange={(e) => setSetTicker(e.target.value)}
              />
              <div className="saas-shipping-preview-wrap">
                <div className="saas-field-label mb-2" style={{ color: "var(--crimson)" }}>
                  &#9889; Active Promo &amp; Ticker Preview
                </div>
                <div className="d-flex flex-wrap gap-2">
                  {setTicker
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((line, i) => (
                      <span key={i} className="saas-live-pill">
                        {line}
                      </span>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: SETTINGS (Matches Screenshot 2) */}
        {activeTab === "settings" && canAccess("settings", "read") && (
          <div id="pane-settings">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Settings</h1>
                <p className="saas-page-sub mb-0">
                  Manage store details, delivery charges, and promotional settings.
                </p>
              </div>
              {canAccess("settings", "edit") && (
                <button
                  type="button"
                  className="saas-btn-purple"
                  disabled={settingsSaving}
                  onClick={handleSaveSettings}
                >
                  <SaveIcon />
                  <span>{settingsSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              )}
            </div>

            <form id="adminSettingsForm" className="d-flex flex-column gap-4" onSubmit={handleSaveSettings}>
              <fieldset disabled={!canAccess("settings", "edit")} className="d-flex flex-column gap-4 border-0 p-0 m-0">
              {/* Card 1: Store Information (Screenshot 2 Top Card) */}
              <div className="saas-card">
                <div className="d-flex align-items-center gap-2 mb-4">
                  <div className="saas-card-header-icon">
                    <StorefrontIcon />
                  </div>
                  <h2 className="h6 fw-bold mb-0">Store Information</h2>
                </div>

                <div className="row g-3">
                  <div className="col-12 col-md-4">
                    <label className="saas-field-label" htmlFor="setStoreName">
                      Store Name
                    </label>
                    <input
                      id="setStoreName"
                      type="text"
                      className="form-control saas-input"
                      required
                      value={setStoreName}
                      onChange={(e) => setSetStoreName(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="saas-field-label" htmlFor="setEmail">
                      Support Email
                    </label>
                    <input
                      id="setEmail"
                      type="email"
                      className="form-control saas-input"
                      required
                      value={setEmail}
                      onChange={(e) => setSetEmail(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="saas-field-label" htmlFor="setPhone">
                      Phone Number
                    </label>
                    <input
                      id="setPhone"
                      type="text"
                      className="form-control saas-input"
                      required
                      value={setPhone}
                      onChange={(e) => setSetPhone(e.target.value)}
                    />
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="saas-field-label" htmlFor="setWhatsapp">
                      WhatsApp Number
                    </label>
                    <input
                      id="setWhatsapp"
                      type="text"
                      className="form-control saas-input"
                      placeholder="918925189720"
                      value={setWhatsappNumber}
                      onChange={(e) => setSetWhatsappNumber(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-8">
                    <label className="saas-field-label" htmlFor="setTagline">
                      Brand Tagline / Store Timings
                    </label>
                    <input
                      id="setTagline"
                      type="text"
                      className="form-control saas-input"
                      required
                      value={setTagline}
                      onChange={(e) => setSetTagline(e.target.value)}
                    />
                  </div>
                  <div className="col-12">
                    <label className="saas-field-label" htmlFor="setAddress">
                      Store Address
                    </label>
                    <input
                      id="setAddress"
                      type="text"
                      className="form-control saas-input"
                      required
                      value={setAddress}
                      onChange={(e) => setSetAddress(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Delivery & Shipping Charges (Screenshot 2 Bottom Card) */}
              <div className="saas-card">
                <div className="d-flex align-items-center gap-2 mb-2">
                  <div className="saas-card-header-icon">
                    <TruckIcon />
                  </div>
                  <h2 className="h6 fw-bold mb-0">Delivery &amp; Shipping Charges (Chennai Express &amp; Standard)</h2>
                </div>
                <p className="small text-muted mb-3">
                  Configure free delivery thresholds and cold-chain fees. Changes take effect immediately across Cart Drawer, Checkout, and Order APIs.
                </p>

                <div className="row g-3 mb-3">
                  <div className="col-12 col-md-4">
                    <label className="saas-field-label" htmlFor="setFreeMin">
                      Free Delivery Minimum (₹)
                    </label>
                    <input
                      id="setFreeMin"
                      type="text"
                      inputMode="numeric"
                      className="form-control saas-input"
                      required
                      value={setFreeMin}
                      onChange={(e) => setSetFreeMin(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-8">
                    <label className="saas-field-label" htmlFor="setTicker">
                      Top Announcement Ticker Slides (One per line)
                    </label>
                    <textarea
                      id="setTicker"
                      rows="2"
                      className="form-control saas-input"
                      value={setTicker}
                      onChange={(e) => setSetTicker(e.target.value)}
                    />
                  </div>
                </div>

                <div className="saas-shipping-preview-wrap">
                  <div className="saas-field-label mb-3" style={{ color: "var(--crimson)" }}>
                    &#9889; Active Live Shipping Rules Preview
                  </div>
                  <div className="row g-3">
                    <div className="col-12 col-md-4">
                      <div className="saas-shipping-box">
                        <div className="small text-muted mb-1">Chennai Express (90 mins)</div>
                        <div className="fw-bold text-dark" style={{ fontSize: "0.88rem" }}>
                          Orders below ₹{setFreeMin || 499}: <span style={{ color: "var(--crimson)" }}>₹40</span>
                        </div>
                        <small className="text-muted">Ice-chilled cold-chain box</small>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="saas-shipping-box">
                        <div className="small text-muted mb-1">Dawn &amp; Evening Slots</div>
                        <div className="fw-bold text-dark" style={{ fontSize: "0.88rem" }}>
                          Member Code: <span style={{ color: "var(--crimson)" }}>FRESH10 (10% Off)</span>
                        </div>
                        <small className="text-muted">Applies at Checkout</small>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="saas-shipping-box">
                        <div className="small text-muted mb-1">Complimentary Free Shipping</div>
                        <div className="fw-bold" style={{ fontSize: "0.94rem", color: "var(--crimson-dark)" }}>
                          ₹{setFreeMin || 499}+ = FREE
                        </div>
                        <small className="text-muted">Applies to all seafood orders</small>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              </fieldset>

              <DeliveryAreasPanel
                canEdit={canAccess("settings", "edit")}
                canDelete={canAccess("settings", "delete")}
                showToast={showToast}
              />

              <PromoOffersPanel
                customers={customers}
                canEdit={canAccess("settings", "edit") || canAccess("customers", "edit")}
                canDelete={canAccess("settings", "delete") || canAccess("customers", "edit")}
                showToast={showToast}
                askConfirm={askConfirm}
                refreshToken={offersRefreshTick}
                onOffersChanged={() => {
                  setOffersRefreshTick((n) => n + 1);
                  reloadStorefront();
                }}
              />

              {/* Card 3: Reset Storefront */}
              {canAccess("settings", "delete") && (
                <div className="saas-card d-flex flex-wrap align-items-center justify-content-between gap-3">
                  <div>
                    <h2 className="h6 fw-bold mb-1 text-dark">Restore Demo Defaults</h2>
                    <p className="small text-muted mb-0">
                      Reset all categories, products, reviews, blog stories, and orders in Supabase back to demo defaults.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline-danger rounded-3 px-4 fw-semibold"
                    id="settingsResetBtn"
                    onClick={handleResetDemo}
                  >
                    Reset Storefront to Defaults
                  </button>
                </div>
              )}
            </form>
          </div>
        )}

        {/* TAB: USERS & ACCESS MANAGEMENT */}
        {activeTab === "users" && canAccess("users", "read") && (
          <div id="pane-users">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
              <div>
                <h1 className="saas-page-title mb-1">Users &amp; Access</h1>
                <p className="saas-page-sub mb-0">
                  Create portal user accounts and configure section-wise Read, Create, Edit, and Delete access.
                </p>
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                  type="button"
                  id="refreshPortalUsersBtn"
                  className="btn btn-sm btn-white bg-white border rounded-3 px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2"
                  disabled={usersLoading}
                  onClick={handleRefreshPortalUsers}
                >
                  <RefreshIcon spinning={usersLoading} />
                  <span>{usersLoading ? "Refreshing..." : "Refresh"}</span>
                </button>
                {canAccess("users", "create") && (
                  <button
                    type="button"
                    id="addPortalUserBtn"
                    className="saas-btn-purple"
                    onClick={() => openUserModal(null)}
                  >
                    + Create Portal User
                  </button>
                )}
              </div>
            </div>

            <div className="saas-card">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <input
                  type="text"
                  id="adminUserSearch"
                  className="form-control form-control-sm saas-input"
                  style={{ width: "260px" }}
                  placeholder="Search user name, email, phone..."
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setTablePage("users", 1);
                  }}
                />
                <span className="saas-live-pill">
                  {portalUsers.length} Portal Account{portalUsers.length === 1 ? "" : "s"}
                </span>
              </div>

              <BulkSelectionBar
                selectedCount={canAccess("users", "delete") ? usersSel.selected.length : 0}
                totalSelectableCount={usersSel.allIds.length}
                itemLabel="user"
                busy={bulkDeleting}
                onSelectAllMatching={() => setExactSelection("users", usersSel.allIds)}
                onClear={() => clearSelection("users")}
                onDeleteSelected={() =>
                  runBulkDelete({
                    key: "users",
                    label: "portal user",
                    ids: usersSel.selected,
                    deleteFn: (id) => api.deleteAdminUser(id),
                    afterSuccess: async (okIds) =>
                      setPortalUsers((prev) => prev.filter((u) => !okIds.includes(String(u.id))))
                  })
                }
              />

              <div className="table-responsive">
                <table className="table table-hover saas-table mb-0">
                  <thead>
                    <tr>
                      {canAccess("users", "delete") && (
                        <th style={{ width: "38px" }}>
                          <input
                            type="checkbox"
                            className="form-check-input saas-bulk-check"
                            aria-label="Select all deletable portal users on page"
                            checked={usersSel.allPageChecked}
                            disabled={!usersSel.pageList.length || bulkDeleting}
                            onChange={() => toggleSelectList("users", usersSel.pageList)}
                          />
                        </th>
                      )}
                      <th>Portal User</th>
                      <th>Phone</th>
                      <th>Role</th>
                      <th>Section Access (R / C / E / D)</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="adminUsersTbody">
                    {usersLoading && !portalUsers.length ? (
                      <tr>
                        <td colSpan={canAccess("users", "delete") ? 6 : 5} className="text-center py-4 text-muted">
                          Loading portal users...
                        </td>
                      </tr>
                    ) : !usersMeta.rows.length ? (
                      <tr>
                        <td colSpan={canAccess("users", "delete") ? 6 : 5} className="text-center py-4 text-muted">
                          No matching portal users found.
                        </td>
                      </tr>
                    ) : (
                      usersMeta.rows.map((u) => {
                        const modPills = ADMIN_PERMISSION_MODULES.map((m) => {
                          const p = u.permissions?.[m.key] || {};
                          const flags = [
                            m.actions.includes("read") && p.read ? "R" : "",
                            m.actions.includes("create") && p.create ? "C" : "",
                            m.actions.includes("edit") && p.edit ? "E" : "",
                            m.actions.includes("delete") && p.delete ? "D" : ""
                          ].filter(Boolean);
                          if (!flags.length) return null;
                          return { key: m.key, label: m.label, summary: flags.join("/") };
                        }).filter(Boolean);

                        const canModifyRow = !u.isSuperAdmin;
                        const canDeleteRow = canModifyRow && u.id !== adminSession.id;
                        const isRowSel = canDeleteRow && usersSel.selectedSet.has(String(u.id));

                        return (
                          <tr key={u.id} className={isRowSel ? "saas-row-selected" : undefined}>
                            {canAccess("users", "delete") && (
                              <td>
                                {canDeleteRow ? (
                                  <input
                                    type="checkbox"
                                    className="form-check-input saas-bulk-check"
                                    aria-label={`Select ${u.name}`}
                                    checked={isRowSel}
                                    disabled={bulkDeleting}
                                    onChange={() => toggleSelectRow("users", u.id)}
                                  />
                                ) : (
                                  <span className="saas-perm-na">—</span>
                                )}
                              </td>
                            )}
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <div className="saas-user-initial">
                                  {(u.name || "U").charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="fw-bold text-dark">
                                    {u.name}
                                    {u.id === adminSession.id && (
                                      <span className="ms-2 badge rounded-pill bg-light text-dark border">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <small className="text-muted">{u.email}</small>
                                </div>
                              </div>
                            </td>
                            <td>{u.phone || "—"}</td>
                            <td>
                              {u.isSuperAdmin ? (
                                <span className="badge rounded-pill" style={{ background: "var(--crimson)", color: "#fff" }}>
                                  Super Admin
                                </span>
                              ) : (
                                <span className="badge rounded-pill" style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}>
                                  Portal User
                                </span>
                              )}
                            </td>
                            <td>
                              {u.isSuperAdmin ? (
                                <span className="saas-perm-pill saas-perm-pill-full">
                                  All 12 Sections • Full Access (R/C/E/D)
                                </span>
                              ) : modPills.length ? (
                                <div className="d-flex flex-wrap gap-1" style={{ maxWidth: "420px" }}>
                                  {modPills.slice(0, 4).map((mp) => (
                                    <span key={mp.key} className="saas-perm-pill">
                                      {mp.label}: <strong>{mp.summary}</strong>
                                    </span>
                                  ))}
                                  {modPills.length > 4 && (
                                    <span className="saas-perm-pill">
                                      +{modPills.length - 4} more ({countGrantedModules(u.permissions)} sections)
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="small text-muted">No section permissions enabled</span>
                              )}
                            </td>
                            <td className="text-end text-nowrap">
                              <div className="saas-action-group">
                                {u.isSuperAdmin ? (
                                  <span className="small text-muted px-2">Owner Protected</span>
                                ) : (
                                  <>
                                    {canAccess("users", "edit") && canModifyRow && (
                                      <button
                                        type="button"
                                        className="saas-action-icon-btn saas-action-edit"
                                        title="Edit User & Permissions"
                                        aria-label="Edit User & Permissions"
                                        onClick={() => openUserModal(u)}
                                      >
                                        <EditIcon />
                                      </button>
                                    )}
                                    {canAccess("users", "delete") && canDeleteRow && (
                                      <button
                                        type="button"
                                        className="saas-action-icon-btn saas-action-delete"
                                        title="Delete Portal User"
                                        aria-label="Delete Portal User"
                                        onClick={() => handleDeletePortalUser(u)}
                                      >
                                        <TrashIcon />
                                      </button>
                                    )}
                                    {(!canAccess("users", "edit") && (!canAccess("users", "delete") || !canDeleteRow)) && (
                                      <span className="small text-muted">—</span>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <TablePaginationControls
                meta={usersMeta}
                onPageChange={(page) => setTablePage("users", page)}
                onSizeChange={(size) => setTableSize("users", size)}
              />
            </div>
          </div>
        )}
      </main>

      {/* Category View / Add / Edit Popup Modal */}
      {catModalOpen && (
        <>
          <div
            className="modal fade show d-block"
            id="adminCategoryModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeCategoryModal();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
              <div
                className="modal-content rounded-4 border-0 shadow-lg overflow-hidden"
                style={{ maxHeight: "calc(100dvh - 2rem)" }}
              >
                <div
                  className="modal-header text-white flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #11151d 0%, var(--crimson-dark) 100%)" }}
                >
                  <h3 className="h5 fw-bold mb-0" id="catModalTitle" style={{ color: "#ffffff" }}>
                    {cmId ? `Category: ${cmName}` : "Add New Category"}
                  </h3>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closeCategoryModal}
                  />
                </div>
                <form
                  id="adminCategoryForm"
                  noValidate
                  onSubmit={handleCategorySave}
                  style={{ display: "flex", flexDirection: "column", flex: "1 1 auto", minHeight: 0, overflow: "hidden" }}
                >
                  <div
                    ref={catModalBodyRef}
                    className="modal-body p-4"
                    style={{ overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}
                  >
                    {catFormError && (
                      <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                        {catFormError}
                      </div>
                    )}
                    <div className="text-center mb-3 p-3 rounded-4 border" style={{ background: "var(--cream-card)" }}>
                      {cmImage ? (
                        <img
                          id="cmImagePreview"
                          src={resolveAssetUrl(cmImage)}
                          alt="Category preview"
                          className="rounded-3 mb-2 d-block mx-auto"
                          style={{
                            width: "128px",
                            height: "96px",
                            objectFit: "contain",
                            background: "#ffffff",
                            border: "1px solid #e2d4bd",
                            padding: "6px"
                          }}
                        />
                      ) : (
                        <label htmlFor="cmImageUpload" className="saas-upload-empty-box mb-2" style={{ cursor: "pointer" }}>
                          <UploadImageIcon />
                          <span className="fw-semibold small text-dark">Upload Category Image</span>
                          <small className="text-muted" style={{ fontSize: "0.72rem" }}>
                            Click to choose JPG, PNG or WebP
                          </small>
                        </label>
                      )}
                      <div className="d-flex flex-wrap justify-content-center align-items-center gap-2">
                        <label
                          className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold mb-0"
                          htmlFor="cmImageUpload"
                          style={{ cursor: "pointer" }}
                        >
                          {cmImage ? "Replace Image" : "Upload Image"}
                        </label>
                        <input
                          type="file"
                          id="cmImageUpload"
                          accept="image/*"
                          className="d-none"
                          onChange={handleCategoryImageUpload}
                        />
                        {cmImage && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-semibold"
                            id="cmClearImgBtn"
                            onClick={() => {
                              const removedUrl = cmImage;
                              askConfirm({
                                title: "Remove Category Image?",
                                message: "Remove this uploaded category image from the category and database storage?",
                                confirmLabel: "OK, Remove",
                                onConfirm: async () => {
                                  const wasTemp = sessionUploadsRef.current.has(removedUrl);
                                  sessionUploadsRef.current.delete(removedUrl);
                                  setCmImage("");
                                  setCmImgStatus("Upload single image (JPG / PNG / WebP)");
                                  if (cmId && !wasTemp) {
                                    await api.updateCategory(cmId, { image: "" }).catch(() => {});
                                    await reloadStorefront();
                                  }
                                  if (removedUrl && isUploadedMediaUrl(removedUrl)) {
                                    await api.deleteUploadedMedia(removedUrl).catch(() => {});
                                  }
                                  showToast("Category image removed");
                                }
                              });
                            }}
                          >
                            Remove Image
                          </button>
                        )}
                      </div>
                      <small className="d-block mt-1 text-muted" id="cmImgStatusText">
                        {cmImgStatus}
                      </small>
                    </div>

                    <div className="mb-3">
                      <label className="saas-field-label" htmlFor="cmName">
                        Category Name
                      </label>
                      <input
                        id="cmName"
                        type="text"
                        className="form-control saas-input"
                        placeholder="e.g., Premium Pomfrets"
                        required
                        value={cmName}
                        onChange={(e) => {
                          setCmName(e.target.value);
                          setCatFormError("");
                        }}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="saas-field-label" htmlFor="cmCount">
                        Variety
                      </label>
                      <select
                        id="cmCount"
                        className="form-select saas-input"
                        value={cmCount}
                        onChange={(e) => {
                          setCmCount(e.target.value);
                          setCatFormError("");
                        }}
                      >
                        <option value="">Select Variety</option>
                        {varietyOptions.map((v) => (
                          <option key={v.id} value={v.name}>
                            {v.name}
                          </option>
                        ))}
                        {cmCount && !varietyOptions.some((v) => v.name === cmCount) && (
                          <option value={cmCount}>{cmCount}</option>
                        )}
                      </select>
                    </div>
                    <div className="mb-1">
                      <label className="saas-field-label" htmlFor="cmDesc">
                        Category Description
                      </label>
                      <textarea
                        id="cmDesc"
                        rows="2"
                        className="form-control saas-input"
                        placeholder="Describe seafood in this category..."
                        required
                        value={cmDesc}
                        onChange={(e) => {
                          setCmDesc(e.target.value);
                          setCatFormError("");
                        }}
                      />
                    </div>
                  </div>
                  <div className="modal-footer bg-light border-0 flex-shrink-0">
                    <button
                      type="button"
                      className="btn btn-outline-secondary rounded-3 px-4"
                      onClick={closeCategoryModal}
                    >
                      Close
                    </button>
                    <button type="submit" disabled={catSaving} className="saas-btn-purple px-4">
                      {catSaving ? "Saving..." : "Save Category →"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={closeCategoryModal} />
        </>
      )}

      {/* Add / Edit Item Modal (Scrollable with Fixed Footer) */}
      <ImageStudio
        mode="modal"
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        images={pmImages}
        max={4}
        aiStatus={aiStatus}
        showToast={showToast}
        registerUpload={(u) => isUploadedMediaUrl(u) && sessionUploadsRef.current.add(u)}
        discardUpload={async (u) => {
          sessionUploadsRef.current.delete(u);
          await api.deleteUploadedMedia(u).catch(() => {});
        }}
        onUse={(urls) => {
          pmImages
            .filter((u) => !urls.includes(u) && sessionUploadsRef.current.has(u))
            .forEach((u) => {
              sessionUploadsRef.current.delete(u);
              api.deleteUploadedMedia(u).catch(() => {});
            });
          setPmImages(urls.slice(0, 4));
          setProdFormError("");
        }}
      />

      {prodModalOpen && (
        <>
          <div
            className="modal fade show d-block"
            id="adminProductModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeProductModal();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
              <div
                className="modal-content rounded-4 border-0 shadow-lg overflow-hidden"
                style={{ maxHeight: "calc(100dvh - 2rem)" }}
              >
                <div
                  className="modal-header text-white flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #11151d 0%, var(--crimson-dark) 100%)" }}
                >
                  <h3 className="h5 fw-bold mb-0" id="prodModalTitle" style={{ color: "#ffffff" }}>
                    {pmId ? `Edit: ${pmName || pmLocalName}` : "Add New Seafood Item"}
                  </h3>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closeProductModal}
                  />
                </div>
                <form
                  id="adminProductForm"
                  noValidate
                  onSubmit={handleProductSave}
                  style={{ display: "flex", flexDirection: "column", flex: "1 1 auto", minHeight: 0, overflow: "hidden" }}
                >
                  <div
                    ref={prodModalBodyRef}
                    className="modal-body p-4"
                    style={{ overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}
                  >
                    {prodFormError && (
                      <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                        {prodFormError}
                      </div>
                    )}
                    <div className="row g-3">
                      <div className="col-12 col-sm-6">
                        <label className="saas-field-label" htmlFor="pmName">
                          Product Name
                        </label>
                        <input
                          id="pmName"
                          type="text"
                          className="form-control saas-input"
                          placeholder="e.g., Silver Pomfret (optional if Local filled)"
                          value={pmName}
                          onChange={(e) => {
                            setPmName(e.target.value);
                            setProdFormError("");
                          }}
                        />
                      </div>
                      <div className="col-12 col-sm-6">
                        <label className="saas-field-label" htmlFor="pmLocalName">
                          Local / Market Name
                        </label>
                        <input
                          id="pmLocalName"
                          type="text"
                          className="form-control saas-input"
                          placeholder="e.g., Vaval Meen (required if Product empty)"
                          value={pmLocalName}
                          onChange={(e) => {
                            setPmLocalName(e.target.value);
                            setProdFormError("");
                          }}
                        />
                      </div>

                      <div className="col-6 col-sm-3">
                        <label className="saas-field-label" htmlFor="pmCategory">
                          Category *
                        </label>
                        <select
                          id="pmCategory"
                          className="form-select saas-input"
                          value={pmCategory}
                          onChange={(e) => {
                            setPmCategory(e.target.value);
                            setProdFormError("");
                          }}
                        >
                          <option value="">Select Category</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-6 col-sm-3">
                        <label className="saas-field-label" htmlFor="pmVariety">
                          Variety *
                        </label>
                        <select
                          id="pmVariety"
                          className="form-select saas-input"
                          value={pmVariety}
                          onChange={(e) => {
                            setPmVariety(e.target.value);
                            setProdFormError("");
                          }}
                        >
                          <option value="">Select Variety</option>
                          {varietyOptions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                          {pmVariety && !varietyOptions.some((v) => v.id === pmVariety) && (
                            <option value={pmVariety}>{pmVariety}</option>
                          )}
                        </select>
                      </div>
                      <div className="col-4 col-sm-2">
                        <label className="saas-field-label" htmlFor="pmPrice">
                          Price (₹)
                        </label>
                        <input
                          id="pmPrice"
                          type="text"
                          inputMode="numeric"
                          className="form-control saas-input"
                          required
                          value={pmPrice}
                          onChange={(e) => setPmPrice(e.target.value)}
                        />
                      </div>
                      <div className="col-4 col-sm-2">
                        <label className="saas-field-label" htmlFor="pmOfferPercent">
                          Offer (%)
                        </label>
                        <input
                          id="pmOfferPercent"
                          type="number"
                          min="0"
                          max="90"
                          className="form-control saas-input"
                          placeholder="0"
                          value={pmOfferPercent}
                          onChange={(e) => setPmOfferPercent(e.target.value)}
                        />
                        {Number(pmOfferPercent) > 0 && Number(pmPrice) > 0 && (
                          <small className="text-danger fw-semibold" style={{ fontSize: "0.7rem" }}>
                            Sale: ₹{getEffectivePrice({ price: pmPrice, offerPercent: pmOfferPercent })}
                          </small>
                        )}
                      </div>
                      <div className="col-4 col-sm-2">
                        <label className="saas-field-label" htmlFor="pmUnit">
                          Unit
                        </label>
                        <input
                          id="pmUnit"
                          type="text"
                          className="form-control saas-input"
                          required
                          value={pmUnit}
                          onChange={(e) => setPmUnit(e.target.value)}
                        />
                      </div>

                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmRating">
                          Customer Rating
                        </label>
                        <select
                          id="pmRating"
                          className="form-select saas-input"
                          value={pmRating}
                          onChange={(e) => setPmRating(e.target.value)}
                        >
                          <option value="5.0">5.0 ★★★★★</option>
                          <option value="4.9">4.9 ★★★★★</option>
                          <option value="4.8">4.8 ★★★★★</option>
                          <option value="4.7">4.7 ★★★★★</option>
                          <option value="4.5">4.5 ★★★★★</option>
                          <option value="4.0">4.0 ★★★★☆</option>
                          <option value="3.5">3.5 ★★★★☆</option>
                          <option value="3.0">3.0 ★★★☆☆</option>
                          <option value="2.0">2.0 ★★☆☆☆</option>
                          <option value="1.0">1.0 ★☆☆☆☆</option>
                        </select>
                      </div>
                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmReviews">
                          Reviews Label
                        </label>
                        <input
                          id="pmReviews"
                          type="text"
                          className="form-control saas-input"
                          placeholder="e.g., 12k"
                          value={pmReviews}
                          onChange={(e) => setPmReviews(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmCutDefault">
                          Default Cut Option
                        </label>
                        <select
                          id="pmCutDefault"
                          className="form-select saas-input"
                          value={pmCutDefault}
                          onChange={(e) => setPmCutDefault(e.target.value)}
                        >
                          <option value="cleaned">Cleaned &amp; Ready first</option>
                          <option value="raw">Raw / Semi-Cleaned first</option>
                        </select>
                      </div>

                      <div className="col-12">
                        <AiContentPanel
                          showToast={showToast}
                          facts={{
                            name: pmName || pmLocalName,
                            category: (categories.find((c) => c.id === pmCategory) || {}).name || pmCategory,
                            unit: pmUnit,
                            price: pmPrice,
                            cut: pmCutDefault === "raw" ? "Raw / Semi-Cleaned" : "Cleaned & Ready"
                          }}
                          onApply={(c) => {
                            if (!pmName.trim() && c.title) setPmName(c.title);
                            if (c.description) setPmDesc(c.description);
                            setPmSeo({
                              shortDescription: c.shortDescription || "",
                              seoTitle: c.seoTitle || "",
                              metaDescription: c.metaDescription || "",
                              keywords: (c.seoKeywords || []).join(", "),
                              imageAlt: c.imageAlt || "",
                              tags: (c.tags || []).join(", "),
                              faqs: c.faqs || []
                            });
                          }}
                        />
                      </div>
                      <div className="col-12">
                        <ProductSeoFields seo={pmSeo} onChange={setPmSeo} />
                      </div>
                      <div className="col-12 col-md-6">
                        <label className="saas-field-label" htmlFor="pmStatus">
                          Listing Status
                        </label>
                        <select
                          id="pmStatus"
                          className="form-select saas-input"
                          value={pmStatus}
                          onChange={(e) => setPmStatus(e.target.value)}
                        >
                          <option value="active">Active — visible &amp; orderable</option>
                          <option value="draft">Draft — hidden from customers</option>
                          <option value="archived">Archived — hidden from customers</option>
                        </select>
                      </div>
                      <div className="col-12 col-md-6">
                        <label className="saas-field-label" htmlFor="pmStock">
                          Stock Available ({pmUnit || "units"})
                        </label>
                        <input
                          id="pmStock"
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          className="form-control saas-input"
                          placeholder="Blank = not tracked"
                          value={pmStock}
                          onChange={(e) => setPmStock(e.target.value)}
                        />
                        <small style={{ color: "var(--text-muted)" }}>
                          Orders reduce this automatically. At 0 the item shows “Sold out”.
                        </small>
                      </div>

                      {/* Upload Up to 3 Images */}
                      <div className="col-12">
                        <div className="p-3 rounded-4 border" style={{ background: "var(--cream-card)" }}>
                          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                            <div>
                              <strong className="small text-dark">Upload Item Images * (Min 1, Max 4)</strong>
                              <span
                                className="badge rounded-pill ms-1"
                                id="pmImgCountBadge"
                                style={{ background: "var(--crimson)", color: "#ffffff" }}
                              >
                                {pmImages.length} / 4
                              </span>
                            </div>
                            <div className="d-flex gap-2 flex-wrap">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold"
                                id="openImageStudioBtn"
                                onClick={() => {
                                  setAiStatus(null);
                                  api
                                    .aiStatus()
                                    .then(setAiStatus)
                                    .catch((err) =>
                                      setAiStatus({
                                        enabled: false,
                                        images: false,
                                        error: (err && err.message) || "Could not check AI status"
                                      })
                                    );
                                  setStudioOpen(true);
                                }}
                              >
                                Image Studio
                              </button>
                              <label
                                className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold mb-0"
                                htmlFor="pmImagesUpload"
                                style={{ cursor: "pointer" }}
                              >
                                + Upload Images
                              </label>
                              <input
                                type="file"
                                id="pmImagesUpload"
                                accept="image/*"
                                multiple
                                className="d-none"
                                onChange={handleProductImagesUpload}
                              />
                            </div>
                          </div>
                          <div className="d-flex flex-wrap gap-2" id="pmUploadedImagesGrid">
                            {!pmImages.length ? (
                              <small className="text-muted py-2">
                                No images uploaded yet. Upload 1 to 4 product photos.
                              </small>
                            ) : (
                              pmImages.map((src, idx) => (
                                <div key={`${src}-${idx}`} className="upload-preview-slot">
                                  <img src={resolveAssetUrl(src)} alt={`Upload ${idx + 1}`} />
                                  <button
                                    type="button"
                                    className="upload-del-btn"
                                    aria-label={`Delete image ${idx + 1}`}
                                    onClick={() => {
                                      const removedUrl = src;
                                      const nextImgs = pmImages.filter((_, i) => i !== idx);
                                      askConfirm({
                                        title: "Remove Product Image?",
                                        message: `Remove uploaded image #${idx + 1} from this item and uploads folder?`,
                                        confirmLabel: "OK, Remove",
                                        onConfirm: async () => {
                                          const wasTemp = sessionUploadsRef.current.has(removedUrl);
                                          sessionUploadsRef.current.delete(removedUrl);
                                          setPmImages(nextImgs);
                                          if (pmId && !wasTemp) {
                                            await api
                                              .updateProduct(pmId, {
                                                image: nextImgs[0] || "",
                                                images: nextImgs
                                              })
                                              .catch(() => {});
                                            await reloadStorefront();
                                          }
                                          if (removedUrl && isUploadedMediaUrl(removedUrl)) {
                                            await api.deleteUploadedMedia(removedUrl).catch(() => {});
                                          }
                                          showToast("Product image removed");
                                        }
                                      });
                                    }}
                                  >
                                    &times;
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Upload Optional Max 2 Videos */}
                      <div className="col-12">
                        <div className="p-3 rounded-4 border" style={{ background: "var(--cream-card)" }}>
                          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                            <div>
                              <strong className="small text-dark">Upload Item Videos (Optional, Max 2)</strong>
                              <span
                                className="badge rounded-pill ms-1"
                                id="pmVidCountBadge"
                                style={{
                                  background: pmVideos.length > 0 ? "#15803d" : "#64748b",
                                  color: "#ffffff"
                                }}
                              >
                                {pmVideos.length} / 2
                              </span>
                              <small className="text-muted d-block" id="pmVideoStatusText">
                                {pmVideoUploading
                                  ? "Uploading video(s) to database..."
                                  : pmVideos.length
                                  ? `${pmVideos.length} video(s) attached & ready (max 2)`
                                  : "Optional — upload up to 2 short seafood catch or prep videos"}
                              </small>
                            </div>
                            <div className="d-flex gap-2">
                              <label
                                className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold mb-0"
                                htmlFor="pmVideoUpload"
                                style={{ cursor: "pointer" }}
                              >
                                {pmVideoUploading ? "Uploading..." : "+ Upload Videos"}
                              </label>
                              <input
                                type="file"
                                id="pmVideoUpload"
                                accept="video/*"
                                multiple
                                className="d-none"
                                onChange={handleProductVideoUpload}
                              />
                            </div>
                          </div>
                          {!pmVideos.length ? (
                            <small className="text-muted d-block py-1">
                              No videos uploaded yet (optional, up to 2 videos allowed).
                            </small>
                          ) : (
                            <div className="row g-2" id="pmVideoPreview">
                              {pmVideos.map((vidSrc, idx) => (
                                <div key={`${vidSrc}-${idx}`} className="col-12 col-sm-6">
                                  <div className="position-relative border rounded-3 p-1 bg-white">
                                    <video
                                      src={resolveAssetUrl(vidSrc)}
                                      controls
                                      playsInline
                                      className="w-100 rounded-2"
                                      style={{ maxHeight: "150px", background: "#0b0e12" }}
                                    />
                                    <div className="d-flex align-items-center justify-content-between px-1 pt-1">
                                      <small className="fw-semibold text-muted">Video #{idx + 1}</small>
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger rounded-pill py-0 px-2"
                                        style={{ fontSize: "0.72rem" }}
                                        onClick={() => {
                                          const removedVid = vidSrc;
                                          const nextVideos = pmVideos.filter((_, i) => i !== idx);
                                          askConfirm({
                                            title: "Remove Product Video?",
                                            message: `Remove Video #${idx + 1} from this product?`,
                                            confirmLabel: "OK, Remove",
                                            onConfirm: async () => {
                                              const wasTemp = sessionUploadsRef.current.has(removedVid);
                                              sessionUploadsRef.current.delete(removedVid);
                                              setPmVideos(nextVideos);
                                              if (pmId && !wasTemp) {
                                                await api
                                                  .updateProduct(pmId, {
                                                    video: nextVideos[0] || "",
                                                    videos: nextVideos
                                                  })
                                                  .catch(() => {});
                                                await reloadStorefront();
                                              }
                                              if (removedVid && isUploadedMediaUrl(removedVid)) {
                                                await api.deleteUploadedMedia(removedVid).catch(() => {});
                                              }
                                              showToast("Product video removed");
                                            }
                                          });
                                        }}
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmBadge">
                          Tag Badge
                        </label>
                        <input
                          id="pmBadge"
                          type="text"
                          className="form-control saas-input"
                          placeholder="Best Seller"
                          value={pmBadge}
                          onChange={(e) => setPmBadge(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmOrigin">
                          Harbour / Origin
                        </label>
                        <input
                          id="pmOrigin"
                          type="text"
                          className="form-control saas-input"
                          placeholder="Kasimedu Harbour, Chennai"
                          value={pmOrigin}
                          onChange={(e) => setPmOrigin(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-4">
                        <label className="saas-field-label" htmlFor="pmNetWeight">
                          Pack Weight Info
                        </label>
                        <input
                          id="pmNetWeight"
                          type="text"
                          className="form-control saas-input"
                          placeholder="Gross 1000g • Net ~700g cleaned"
                          value={pmNetWeight}
                          onChange={(e) => setPmNetWeight(e.target.value)}
                        />
                      </div>

                      <div className="col-12">
                        <label className="saas-field-label" htmlFor="pmDesc">
                          Short Description
                        </label>
                        <textarea
                          id="pmDesc"
                          rows="2"
                          className="form-control saas-input"
                          required
                          value={pmDesc}
                          onChange={(e) => setPmDesc(e.target.value)}
                        />
                      </div>
                      <div className="col-12">
                        <div className="form-check">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id="pmMostSold"
                            checked={pmMostSold}
                            onChange={(e) => setPmMostSold(e.target.checked)}
                          />
                          <label className="form-check-label small fw-semibold" htmlFor="pmMostSold">
                            Showcase inside &ldquo;Most Sold Fish&rdquo; on Home page
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="modal-footer bg-light border-0 flex-shrink-0">
                    <button
                      type="button"
                      className="btn btn-outline-secondary rounded-3 px-4"
                      onClick={closeProductModal}
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={prodSaving} className="saas-btn-purple px-4">
                      {prodSaving ? "Saving..." : "Save Product Changes →"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={closeProductModal} />
        </>
      )}

      {/* Individual Customer Details & Orders Modal */}
      {custDetailModal.open && (
        <>
          <div
            className="modal fade show d-block"
            id="adminCustomerModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeCustomerDetailModal();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
              <div
                className="modal-content rounded-4 border-0 shadow-lg overflow-hidden"
                style={{ maxHeight: "calc(100dvh - 2rem)" }}
              >
                <div
                  className="modal-header text-white flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #11151d 0%, var(--crimson-dark) 100%)" }}
                >
                  <h3 className="h5 fw-bold mb-0 text-white">
                    Customer: {(custDetailModal.customer && custDetailModal.customer.name) || "Member"}
                  </h3>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closeCustomerDetailModal}
                  />
                </div>
                <div className="modal-body p-4" style={{ overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}>
                  {custDetailModal.customer && (
                    <div className="row g-2 mb-3">
                      <div className="col-12 col-sm-6">
                        <div className="p-3 rounded-3 border" style={{ background: "var(--cream-card)" }}>
                          <div className="saas-field-label mb-1">Contact &amp; Delivery Address</div>
                          <div className="fw-bold text-dark">{custDetailModal.customer.name}</div>
                          <div className="small text-muted">{custDetailModal.customer.email}</div>
                          <div className="small text-muted">{custDetailModal.customer.phone || "No phone"}</div>
                          {custDetailModal.customer.address && (
                            <div className="small text-dark mt-1">
                              {custDetailModal.customer.address}
                            </div>
                          )}
                          <div className="mt-1 d-flex flex-wrap gap-1">
                            <span className="badge rounded-pill text-uppercase" style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}>
                              {custDetailModal.customer.role || "customer"}
                            </span>
                            {custDetailModal.customer.pincode && (
                              <span className="badge rounded-pill bg-white border text-dark">
                                PIN: {custDetailModal.customer.pincode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-sm-6">
                        <div className="p-3 rounded-3 border h-100 d-flex flex-column justify-content-between" style={{ background: "var(--cream-card)" }}>
                          <div>
                            <div className="saas-field-label mb-1">Customer Activity</div>
                            <div className="fw-bold fs-5" style={{ color: "var(--crimson)" }}>
                              {custDetailModal.orders.length} Order{custDetailModal.orders.length === 1 ? "" : "s"}
                            </div>
                            <div className="small fw-semibold text-dark">
                              Total Spent: ₹
                              {custDetailModal.orders
                                .reduce((s, o) => s + (Number(o.total) || 0), 0)
                                .toLocaleString("en-IN")}
                            </div>
                          </div>
                          <small className="text-muted">
                            Joined:{" "}
                            {formatShortDate(custDetailModal.customer.createdAt, "Registered Member")}
                          </small>
                        </div>
                      </div>
                    </div>
                  )}

                  {custDetailModal.customer && Array.isArray(custDetailModal.offers) && (
                    <div className="mb-3">
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <h4 className="h6 fw-bold mb-0">
                          Personal Offer Codes ({custDetailModal.offers.length})
                        </h4>
                        {canAccess("customers", "edit") && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-semibold"
                            onClick={() => {
                              const c = custDetailModal.customer;
                              closeCustomerDetailModal();
                              setOfferPresetCustomer({ id: c.id, name: c.name, email: c.email });
                            }}
                          >
                            + Assign Offer Code
                          </button>
                        )}
                      </div>
                      {custDetailModal.offers.length > 0 ? (
                        <div className="d-flex flex-wrap gap-2">
                          {custDetailModal.offers.map((of) => (
                            <span key={of.id} className="badge rounded-pill text-bg-danger px-3 py-2">
                              {of.code} &bull; {of.discountPercent}% OFF {of.active ? "" : "(Paused)"}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="small text-muted">
                          No personal offer codes assigned to this customer yet.
                        </div>
                      )}
                    </div>
                  )}

                  <h4 className="h6 fw-bold mb-2">Customer Orders ({custDetailModal.orders.length})</h4>
                  {custDetailModal.loading ? (
                    <div className="p-4 text-center rounded-3 border bg-light small text-muted">
                      Loading customer orders...
                    </div>
                  ) : !custDetailModal.orders.length ? (
                    <div className="p-4 text-center rounded-3 border bg-light small text-muted">
                      This customer has not placed any orders yet.
                    </div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-sm table-hover saas-table mb-0">
                        <thead>
                          <tr>
                            <th>Order ID</th>
                            <th>Items</th>
                            <th>Total</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {custDetailModal.orders.map((o) => (
                            <tr key={o.id}>
                              <td>
                                <div className="fw-bold" style={{ color: "var(--crimson)" }}>
                                  #{o.id}
                                </div>
                                <small className="text-muted">{formatOrderDate(o)}</small>
                              </td>
                              <td>
                                <small>
                                  {(o.items || []).map((it) => `${it.qty}× ${it.name}`).join(", ") || "Mixed catch"}
                                </small>
                              </td>
                              <td>
                                <div className="fw-bold">₹{Number(o.total) || 0}</div>
                                <small className="text-muted">{o.method || "UPI"}</small>
                              </td>
                              <td>
                                <select
                                  className="form-select form-select-sm rounded-pill fw-semibold"
                                  value={o.status}
                                  disabled={!canAccess("orders", "edit")}
                                  onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}
                                >
                                  {["Pending", "Packed on Ice", "Out for Delivery", "Delivered", "Cancelled"].map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                <div className="modal-footer bg-light border-0 flex-shrink-0 d-flex justify-content-between">
                  {custDetailModal.customer && canAccess("customers", "delete") ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger rounded-3 px-3 fw-semibold"
                      onClick={() => handleDeleteCustomer(custDetailModal.customer)}
                    >
                      Delete Customer
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    className="btn btn-outline-secondary rounded-3 px-4"
                    onClick={closeCustomerDetailModal}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={closeCustomerDetailModal} />
        </>
      )}

      {/* Create / Edit Portal User & Permissions Modal */}
      {userModalOpen && (
        <>
          <div
            className="modal fade show d-block"
            id="adminUserModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeUserModal();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
              <form className="modal-content rounded-4 border-0 shadow-lg overflow-hidden" onSubmit={handleSavePortalUser}>
                <div
                  className="modal-header text-white py-3"
                  style={{ background: "linear-gradient(135deg, #161b24 0%, #3d0a12 100%)" }}
                >
                  <h5 className="modal-title fw-bold mb-0">
                    {umId ? `Edit User Permissions — ${umName || "Portal User"}` : "Create Portal User & Permissions"}
                  </h5>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closeUserModal}
                  />
                </div>
                <div className="modal-body p-4" style={{ maxHeight: "74vh", overflowY: "auto" }}>
                  {userModalError && (
                    <div className="alert alert-danger py-2 small rounded-3 mb-3" role="alert">
                      {userModalError}
                    </div>
                  )}

                  <div className="row g-3 mb-4">
                    <div className="col-12 col-md-6">
                      <label className="saas-field-label" htmlFor="umNameInput">
                        Full Name *
                      </label>
                      <input
                        id="umNameInput"
                        type="text"
                        className="form-control saas-input"
                        placeholder="e.g., Arjun Kumar"
                        required
                        value={umName}
                        onChange={(e) => setUmName(e.target.value)}
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="saas-field-label" htmlFor="umEmailInput">
                        Login Email *
                      </label>
                      <input
                        id="umEmailInput"
                        name="kpk_portal_staff_field"
                        type="email"
                        className="form-control saas-input"
                        placeholder="staff@example.com"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-bwignore="true"
                        data-form-type="other"
                        required={!umId}
                        readOnly={Boolean(umId)}
                        value={umEmail}
                        onChange={(e) => setUmEmail(e.target.value)}
                      />
                      {umId && (
                        <small className="text-muted">Account email cannot be modified after creation.</small>
                      )}
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="saas-field-label" htmlFor="umPhoneInput">
                        Phone Number
                      </label>
                      <input
                        id="umPhoneInput"
                        type="tel"
                        className="form-control saas-input"
                        placeholder="+91 98..."
                        value={umPhone}
                        onChange={(e) => setUmPhone(e.target.value)}
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="saas-field-label" htmlFor="umPasswordInput">
                        {umId ? "Reset Password (Optional)" : "Portal Password *"}
                      </label>
                      <SecretInput
                        id="umPasswordInput"
                        className="form-control saas-input"
                        placeholder={umId ? "Leave blank to keep existing password" : "Minimum 6 characters"}
                        required={!umId}
                        value={umPassword}
                        onChange={(e) => setUmPassword(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                    <div>
                      <h6 className="fw-bold mb-0 text-dark">Section Access &amp; CRUD Restrictions</h6>
                      <small className="text-muted">
                        Choose which sections this user can open (Read) and modify (Create / Edit / Delete).
                      </small>
                    </div>
                    <div className="d-flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-1"
                        style={{ fontSize: "0.73rem" }}
                        onClick={() => applyUserPermPreset("read")}
                      >
                        Read-Only
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-dark rounded-pill px-2 py-1"
                        style={{ fontSize: "0.73rem" }}
                        onClick={() => applyUserPermPreset("max")}
                      >
                        Select Max Allowed
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger rounded-pill px-2 py-1"
                        style={{ fontSize: "0.73rem" }}
                        onClick={() => applyUserPermPreset("clear")}
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  {!isSuperAdmin && (
                    <div className="alert alert-warning py-2 px-3 small rounded-3 mb-3">
                      Permission Scope: You can only grant actions that your own account currently has enabled.
                    </div>
                  )}

                  {(umPermissions.users?.create || umPermissions.users?.edit || umPermissions.users?.delete) && (
                    <div
                      className="py-2 px-3 small rounded-3 mb-3 border"
                      style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}
                    >
                      <strong>User Delegation Active:</strong> This user can manage other portal accounts under Users &amp; Access within their granted permissions.
                    </div>
                  )}

                  <div className="table-responsive rounded-3 border">
                    <table className="table table-sm align-middle mb-0 saas-perm-matrix">
                      <thead>
                        <tr>
                          <th>Admin Section</th>
                          <th className="text-center">Read</th>
                          <th className="text-center">Create</th>
                          <th className="text-center">Edit</th>
                          <th className="text-center">Delete</th>
                          <th className="text-end">Row</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ADMIN_PERMISSION_MODULES.map((mod) => {
                          const rowPerms = umPermissions[mod.key] || {};
                          const granterHasAny = mod.actions.some((a) => canAccess(mod.key, a));
                          return (
                            <tr key={mod.key}>
                              <td className="fw-semibold small text-dark">{mod.label}</td>
                              {CRUD_KEYS.map((act) => {
                                const supported = mod.actions.includes(act);
                                if (!supported) {
                                  return (
                                    <td key={act} className="text-center">
                                      <span
                                        className="saas-perm-na"
                                        title={`No ${act} option in ${mod.label}`}
                                      >
                                        —
                                      </span>
                                    </td>
                                  );
                                }
                                const allowed = canAccess(mod.key, act);
                                return (
                                  <td key={act} className="text-center">
                                    <input
                                      type="checkbox"
                                      className="form-check-input saas-perm-check"
                                      aria-label={`${mod.label} ${act}`}
                                      disabled={!allowed}
                                      checked={Boolean(rowPerms[act])}
                                      onChange={() => handleToggleUserPerm(mod.key, act)}
                                    />
                                  </td>
                                );
                              })}
                              <td className="text-end">
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                                  style={{ fontSize: "0.75rem", color: granterHasAny ? "var(--crimson)" : "#9ca3af" }}
                                  disabled={!granterHasAny}
                                  onClick={() => handleToggleUserRow(mod.key)}
                                >
                                  All
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="modal-footer bg-light border-0 flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-outline-secondary rounded-3 px-4"
                    onClick={closeUserModal}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={userSaving} className="saas-btn-purple px-4" id="savePortalUserBtn">
                    {userSaving ? "Saving..." : umId ? "Update Permissions" : "Create Portal User"}
                  </button>
                </div>
              </form>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={closeUserModal} />
        </>
      )}

      {/* Confirm Removal Modal (Cancel / OK) */}
      {confirmDialog.open && (
        <>
          <div
            className="modal fade show d-block admin-confirm-modal"
            id="adminConfirmModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeConfirm();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-sm">
              <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
                <div
                  className="modal-header text-white py-3"
                  style={{ background: "linear-gradient(135deg, #11151d 0%, var(--crimson-dark) 100%)" }}
                >
                  <h4 className="h6 fw-bold mb-0 text-white">{confirmDialog.title}</h4>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Cancel"
                    onClick={closeConfirm}
                  />
                </div>
                <div className="modal-body p-4">
                  <p className="small mb-0 text-dark" style={{ lineHeight: 1.5 }}>
                    {confirmDialog.message}
                  </p>
                </div>
                <div className="modal-footer bg-light border-0 py-2 px-3 d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-3 px-3 fw-semibold"
                    id="adminConfirmCancelBtn"
                    onClick={closeConfirm}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="saas-btn-purple py-1 px-3"
                    style={{ fontSize: "0.82rem" }}
                    id="adminConfirmOkBtn"
                    onClick={async () => {
                      const fn = confirmDialog.onConfirm;
                      closeConfirm();
                      if (typeof fn === "function") await fn();
                    }}
                  >
                    {confirmDialog.confirmLabel || "OK"}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show admin-confirm-backdrop" onClick={closeConfirm} />
        </>
      )}

      {/* Blocked Action / Error Popover Modal */}
      {errorPopover.open && (
        <>
          <div
            className="modal fade show d-block saas-error-popover-modal"
            id="adminErrorPopoverModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeErrorPopover();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-md modal-dialog-scrollable">
              <div
                className="modal-content rounded-4 border-0 shadow-lg overflow-hidden"
                style={{ maxHeight: "calc(100dvh - 2rem)" }}
              >
                <div
                  className="modal-header text-white py-3 flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #4b0915 0%, var(--crimson) 100%)" }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <span className="saas-error-badge-icon" aria-hidden="true">!</span>
                    <h4 className="h6 fw-bold mb-0 text-white">{errorPopover.title}</h4>
                  </div>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closeErrorPopover}
                  />
                </div>
                <div className="modal-body p-4" style={{ overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}>
                  <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3 border-danger-subtle">
                    {errorPopover.message}
                  </div>

                  {errorPopover.items.length > 0 && (
                    <div>
                      <div className="saas-field-label mb-2">
                        Involved Products ({errorPopover.items.length})
                      </div>
                      <div className="d-flex flex-column gap-2" id="errorPopoverLinkedItems">
                        {errorPopover.items.map((item, idx) => (
                          <div
                            key={`${item.id || idx}-${idx}`}
                            className="saas-error-item-row"
                          >
                            <img
                              src={resolveAssetUrl(item.image || PLACEHOLDER_IMG)}
                              alt={item.name}
                              style={{
                                width: "38px",
                                height: "32px",
                                objectFit: "contain",
                                background: "var(--cream-card)",
                                borderRadius: "8px",
                                padding: "2px",
                                flexShrink: 0
                              }}
                            />
                            <div className="min-w-0 flex-grow-1">
                              <div className="fw-semibold text-dark small text-truncate">
                                {item.name}
                                {item.localName ? ` (${item.localName})` : ""}
                              </div>
                              <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                                {item.categoryName ? `${item.categoryName} • ` : ""}
                                ₹{Number(item.price || 0)} / {item.unit || "kg"}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="modal-footer bg-light border-0 py-2 px-3 flex-shrink-0 d-flex flex-wrap justify-content-end gap-2">
                  {errorPopover.filterCategoryId && canAccess("products", "read") && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger rounded-3 px-3 fw-semibold"
                      id="errorPopoverGoProductsBtn"
                      onClick={() => {
                        const targetCat = errorPopover.filterCategoryId;
                        closeErrorPopover();
                        setProdSearch("");
                        setProdCatFilter(targetCat);
                        setTablePage("products", 1);
                        switchTab("products");
                      }}
                    >
                      View Involved Products &rarr;
                    </button>
                  )}
                  <button
                    type="button"
                    className="saas-btn-purple py-1 px-4"
                    style={{ fontSize: "0.84rem" }}
                    id="errorPopoverOkBtn"
                    onClick={closeErrorPopover}
                  >
                    OK, Got It
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show saas-error-popover-backdrop" onClick={closeErrorPopover} />
        </>
      )}

      {/* Signed-in Admin / Staff Change Password Modal */}
      {pwdModalOpen && (
        <>
          <div
            className="modal fade show d-block"
            id="adminChangePasswordModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closePwdModal();
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-sm">
              <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
                <div
                  className="modal-header text-white py-3"
                  style={{ background: "linear-gradient(135deg, #11151d 0%, var(--crimson-dark) 100%)" }}
                >
                  <div>
                    <h4 className="h6 fw-bold mb-0 text-white">Change Password</h4>
                    <small style={{ color: "#e5d3b3", fontSize: "0.72rem" }}>
                      {adminSession.email}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    aria-label="Close"
                    onClick={closePwdModal}
                  />
                </div>
                <form autoComplete="off" onSubmit={handleAdminChangePasswordSubmit}>
                  <div className="modal-body p-4 d-flex flex-column gap-3">
                    <div>
                      <label className="form-label small fw-semibold mb-1" htmlFor="curAdminPassInput">
                        Current Password / Passcode
                      </label>
                      <SecretInput
                        id="curAdminPassInput"
                        className="form-control form-control-sm rounded-3"
                        placeholder="Enter current password"
                        required
                        value={curAdminPass}
                        onChange={(e) => setCurAdminPass(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label small fw-semibold mb-1" htmlFor="newAdminPassInput">
                        New Password
                      </label>
                      <SecretInput
                        id="newAdminPassInput"
                        className="form-control form-control-sm rounded-3"
                        placeholder="Min 6 characters"
                        minLength={6}
                        required
                        value={newAdminPass}
                        onChange={(e) => setNewAdminPass(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label small fw-semibold mb-1" htmlFor="confirmAdminPassInput">
                        Confirm New Password
                      </label>
                      <SecretInput
                        id="confirmAdminPassInput"
                        className="form-control form-control-sm rounded-3"
                        placeholder="Re-enter new password"
                        minLength={6}
                        required
                        value={confirmAdminPass}
                        onChange={(e) => setConfirmAdminPass(e.target.value)}
                      />
                    </div>
                    {adminChangeMismatch && (
                      <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.76rem" }}>
                        New password and confirm password do not match.
                      </small>
                    )}
                    {pwdError && (
                      <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.76rem" }}>
                        {pwdError}
                      </small>
                    )}
                  </div>
                  <div className="modal-footer bg-light border-0 py-2 px-3 d-flex justify-content-end gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-3 px-3 fw-semibold"
                      onClick={closePwdModal}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={pwdBusy || adminChangeMismatch}
                      className="saas-btn-purple py-1 px-3"
                      style={{ fontSize: "0.82rem" }}
                    >
                      {pwdBusy ? "Updating..." : "Update Password"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={closePwdModal} />
        </>
      )}
    </div>
  );
}

/* ==========================================================================
   Crisp SaaS Sidebar & Card SVG Icons
   ========================================================================== */
function GridIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function CubeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  );
}

function TagIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <line x1="7" y1="7" x2="7.01" y2="7" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3l1.9 5.8L20 10.5l-6.1 1.7L12 18l-1.9-5.8L4 10.5l6.1-1.7L12 3z" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

function MegaphoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 11l18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function StorefrontIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  );
}

function TruckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="1" y="3" width="15" height="13" />
      <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  );
}

function SaveIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function TablePaginationControls({ meta, onPageChange, onSizeChange }) {
  const { currentPage, totalPages, size, total, from, to } = meta;
  const pageNumbers = [];
  for (let i = 1; i <= totalPages; i += 1) {
    if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) {
      pageNumbers.push(i);
    } else if (pageNumbers[pageNumbers.length - 1] !== "...") {
      pageNumbers.push("...");
    }
  }

  return (
    <div className="saas-pagination-bar">
      <div className="d-flex flex-wrap align-items-center gap-2">
        <label className="saas-page-count-wrap mb-0">
          <span>Show</span>
          <select
            className="form-select form-select-sm saas-input saas-count-select"
            aria-label="Rows per page"
            value={size}
            onChange={(e) => onSizeChange(Number(e.target.value))}
          >
            {[5, 10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <span className="saas-pagination-summary">
          Showing {from}–{to} of {total}
        </span>
      </div>

      <div className="saas-pagination-buttons" role="navigation" aria-label="Table Pagination">
        <button
          type="button"
          className="saas-page-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="Previous page"
        >
          &lsaquo;
        </button>
        {pageNumbers.map((num, idx) =>
          num === "..." ? (
            <span key={`gap-${idx}`} className="px-1 text-muted small">
              &hellip;
            </span>
          ) : (
            <button
              key={num}
              type="button"
              className={`saas-page-btn${num === currentPage ? " active" : ""}`}
              onClick={() => onPageChange(num)}
            >
              {num}
            </button>
          )
        )}
        <button
          type="button"
          className="saas-page-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="Next page"
        >
          &rsaquo;
        </button>
      </div>
    </div>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

function UploadImageIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  );
}

function ImagePlaceholderIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function RefreshIcon({ spinning = false }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={spinning ? "saas-spin" : ""}
    >
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  );
}

function ShieldUsersIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M8.5 16c.8-1.5 2.1-2.2 3.5-2.2s2.7.7 3.5 2.2" />
    </svg>
  );
}

function KeyLockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
  );
}

function BulkSelectionBar({
  selectedCount,
  totalSelectableCount,
  itemLabel = "item",
  onSelectAllMatching,
  onClear,
  onDeleteSelected,
  busy = false
}) {
  if (!selectedCount) return null;
  const pluralMap = {
    category: "categories",
    inquiry: "inquiries"
  };
  const displayLabel =
    selectedCount === 1
      ? itemLabel
      : pluralMap[itemLabel] || `${itemLabel}s`;

  return (
    <div className="saas-bulk-bar mb-3">
      <div className="d-flex flex-wrap align-items-center gap-2">
        <span className="saas-bulk-count">
          {selectedCount} {displayLabel} selected
        </span>
        {totalSelectableCount > selectedCount && typeof onSelectAllMatching === "function" && (
          <button
            type="button"
            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
            style={{ color: "var(--crimson)", fontSize: "0.78rem" }}
            disabled={busy}
            onClick={onSelectAllMatching}
          >
            Select all {totalSelectableCount}
          </button>
        )}
        <button
          type="button"
          className="btn btn-link btn-sm p-0 text-decoration-none text-muted"
          style={{ fontSize: "0.78rem" }}
          disabled={busy}
          onClick={onClear}
        >
          Clear
        </button>
      </div>
      <button
        type="button"
        className="btn btn-sm btn-danger rounded-3 px-3 py-1 fw-semibold d-inline-flex align-items-center gap-1"
        disabled={busy}
        onClick={onDeleteSelected}
      >
        <TrashIcon />
        <span>{busy ? "Deleting..." : `Delete Selected (${selectedCount})`}</span>
      </button>
    </div>
  );
}
