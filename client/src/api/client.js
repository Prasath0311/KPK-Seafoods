import { API_BASE } from "../utils/assetUrl";

export const TOKEN_KEY = "oceanfresh_auth_token_v1";
export const ADMIN_TOKEN_KEY = "kpk_admin_token_v1";

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch (_) {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (_) {}
}

export function getAdminToken() {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || "";
  } catch (_) {
    return "";
  }
}

export function setAdminToken(token) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch (_) {}
}

async function request(path, options = {}) {
  const { method = "GET", body, admin = false, auth = false, isFormData = false } = options;
  const headers = {};
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  const token = admin ? getAdminToken() : auth ? getAuthToken() : getAuthToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined
  });

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const text = await res.text();
  if (!contentType.includes("application/json") && /^\s*<!doctype|^\s*<html/i.test(text)) {
    const err = new Error("Backend API endpoint unreachable (received HTML instead of JSON)");
    err.status = res.status || 502;
    throw err;
  }

  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { error: text };
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

let prefetchedStorefront =
  typeof window !== "undefined" ? request("/storefront").catch(() => null) : null;

export const api = {
  getStorefront: async ({ fresh = false } = {}) => {
    const isAdmin = Boolean(getAdminToken());
    if (isAdmin) {
      return request("/storefront?admin=1", { admin: true });
    }
    if (!fresh && prefetchedStorefront) {
      const pending = prefetchedStorefront;
      prefetchedStorefront = null;
      const result = await pending;
      if (result) return result;
    }
    prefetchedStorefront = null;
    return request(fresh ? "/storefront?fresh=1" : "/storefront");
  },
  quoteCart: (payload) => request("/cart/quote", { method: "POST", body: payload, auth: Boolean(getAuthToken()) }),
  checkDelivery: (pincode) => request(`/delivery/check?pincode=${encodeURIComponent(pincode)}`),
  getPaymentConfig: () => request("/payments/config"),
  initiatePayment: (orderId, phone) =>
    request("/payments/initiate", { method: "POST", body: { orderId, phone }, auth: Boolean(getAuthToken()) }),
  verifyPayment: (id, phone) =>
    request(`/payments/${id}/verify`, { method: "POST", body: { phone }, auth: Boolean(getAuthToken()) }),
  simulatePayment: (id, phone, outcome) =>
    request(`/payments/mock/${id}/simulate`, { method: "POST", body: { phone, outcome }, auth: Boolean(getAuthToken()) }),
  getDeliveryAreas: () => request("/delivery/areas", { admin: true }),
  saveDeliveryArea: (pincode, payload) =>
    request(`/delivery/areas/${encodeURIComponent(pincode)}`, { method: "PUT", body: payload, admin: true }),
  deleteDeliveryArea: (pincode) =>
    request(`/delivery/areas/${encodeURIComponent(pincode)}`, { method: "DELETE", admin: true }),

  // Auth (Customer)
  register: (payload) => request("/auth/register", { method: "POST", body: payload }),
  login: (payload) => request("/auth/login", { method: "POST", body: payload }),
  sendEmailOtp: (email, purpose) =>
    request("/auth/email-otp/send", { method: "POST", body: { email, purpose } }),
  emailOtpLogin: (email, otp) =>
    request("/auth/email-otp/login", { method: "POST", body: { email, otp } }),
  resetCustomerPassword: (payload) =>
    request("/auth/password/reset", { method: "POST", body: payload }),
  changeCustomerPassword: (payload) =>
    request("/auth/change-password", { method: "POST", body: payload, auth: true }),
  getMe: () => request("/auth/me", { auth: true }),
  updateProfile: (payload) => request("/auth/me", { method: "PATCH", body: payload, auth: true }),

  // Cart & Favourites (DB-backed per customer)
  getCart: () => request("/cart", { auth: true }),
  saveCart: (items) => request("/cart", { method: "PUT", body: { items }, auth: true }),
  mergeCart: (items) => request("/cart/merge", { method: "POST", body: { items }, auth: true }),
  clearServerCart: () => request("/cart", { method: "DELETE", auth: true }),
  getWishlist: () => request("/wishlist", { auth: true }),
  saveWishlist: (items) => request("/wishlist", { method: "PUT", body: { items }, auth: true }),
  mergeWishlist: (items) => request("/wishlist/merge", { method: "POST", body: { items }, auth: true }),
  clearServerWishlist: () => request("/wishlist", { method: "DELETE", auth: true }),

  // Auth (Admin Portal & User RBAC)
  adminLogin: (email, passcode) =>
    request("/auth/admin/login", { method: "POST", body: { email, passcode } }),
  adminEmailOtpLogin: (email, otp) =>
    request("/auth/admin/email-otp/login", { method: "POST", body: { email, otp } }),
  adminResetPassword: (payload) =>
    request("/auth/admin/password/reset", { method: "POST", body: payload }),
  changeAdminPassword: (payload) =>
    request("/admin/change-password", { method: "POST", body: payload, admin: true }),
  getAdminMe: () => request("/admin/me", { admin: true }),
  getAdminUsers: () => request("/admin/users", { admin: true }),
  createAdminUser: (payload) =>
    request("/admin/users", { method: "POST", body: payload, admin: true }),
  updateAdminUser: (id, payload) =>
    request(`/admin/users/${encodeURIComponent(id)}`, { method: "PUT", body: payload, admin: true }),
  deleteAdminUser: (id) =>
    request(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Categories
  createCategory: (payload) =>
    request("/categories", { method: "POST", body: payload, admin: true }),
  updateCategory: (id, payload) =>
    request(`/categories/${encodeURIComponent(id)}`, { method: "PUT", body: payload, admin: true }),
  deleteCategory: (id) =>
    request(`/categories/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Products
  createProduct: (payload) =>
    request("/products", { method: "POST", body: payload, admin: true }),
  updateProduct: (id, payload) =>
    request(`/products/${encodeURIComponent(id)}`, { method: "PUT", body: payload, admin: true }),
  toggleBestSeller: (id) =>
    request(`/products/${encodeURIComponent(id)}/bestseller`, { method: "PATCH", admin: true }),
  deleteProduct: (id) =>
    request(`/products/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Orders
  getOrders: () => request("/orders", { admin: true }),
  getOrderHistory: (id) => request(`/orders/${encodeURIComponent(id)}/history`, { admin: true }),
  getMyOrders: () => request("/orders/my", { auth: true }),
  getMyOrder: (orderId) => request(`/orders/my/${encodeURIComponent(orderId)}`, { auth: true }),
  trackOrder: (orderId) => request(`/orders/track/${encodeURIComponent(orderId)}`, { auth: Boolean(getAuthToken()) }),
  placeOrder: (payload) => request("/orders", { method: "POST", body: payload, auth: true }),
  updateOrderStatus: (id, status) =>
    request(`/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: { status },
      admin: true
    }),
  deleteOrder: (id) =>
    request(`/orders/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Reviews
  submitReview: (payload) => request("/reviews", { method: "POST", body: payload }),
  createAdminReview: (payload) => request("/reviews", { method: "POST", body: payload, admin: true }),
  deleteReview: (id) =>
    request(`/reviews/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Blog
  createBlogPost: (payload) =>
    request("/blogs", { method: "POST", body: payload, admin: true }),
  deleteBlogPost: (id) =>
    request(`/blogs/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Settings
  updateSettings: (payload) =>
    request("/settings", { method: "PUT", body: payload, admin: true }),
  resetStorefront: () =>
    request("/settings/reset", { method: "POST", admin: true }),

  // Contact Inquiry
  submitInquiry: (payload) => request("/inquiries", { method: "POST", body: payload }),
  getInquiries: () => request("/inquiries", { admin: true }),
  deleteInquiry: (id) =>
    request(`/inquiries/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Customers (Admin)
  getCustomers: () => request("/auth/customers", { admin: true }),
  getCustomerDetails: (id) => request(`/auth/customers/${encodeURIComponent(id)}`, { admin: true }),
  deleteCustomer: (id) =>
    request(`/auth/customers/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // Chat (Gemini AI + DB Context)
  getChatStatus: () => request("/chat/status"),
  sendChatMessage: (payload) =>
    request("/chat", {
      method: "POST",
      body: typeof payload === "string" ? { message: payload } : payload,
      auth: Boolean(getAuthToken())
    }),

  // Media Uploads
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("/upload/image", { method: "POST", body: fd, admin: true, isFormData: true });
  },
  uploadImages: (files) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    return request("/upload/images", { method: "POST", body: fd, admin: true, isFormData: true });
  },
  uploadVideo: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("/upload/video", { method: "POST", body: fd, admin: true, isFormData: true });
  },
  uploadVideos: (files) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    return request("/upload/videos", { method: "POST", body: fd, admin: true, isFormData: true });
  },
  deleteUploadedMedia: (url) =>
    request("/upload", { method: "DELETE", body: { url }, admin: true }),

  // Customer Intelligence, Comms, Analytics & AI Tools
  intelConsent: (body) => request("/intel/consent", { method: "POST", body }),
  intelEvents: (body) => request("/intel/events", { method: "POST", body }),
  intelCartSync: (body) => request("/intel/cart/sync", { method: "POST", body }),
  intelRecover: (token) => request(`/intel/cart/recover/${encodeURIComponent(token)}`),
  intelRecs: (params) => request(`/intel/recommendations?${new URLSearchParams(params).toString()}`),
  intelMyReorder: () => request("/intel/my/reorder", { auth: true }),
  intelOverview: (days) => request(`/admin/intel/overview?days=${days}`, { admin: true }),
  intelSegments: () => request("/admin/intel/segments", { admin: true }),
  intelSegmentMembers: (key, category) =>
    request(`/admin/intel/segments/${encodeURIComponent(key)}${category ? `?category=${encodeURIComponent(category)}` : ""}`, {
      admin: true
    }),
  intelCarts: (status) => request(`/admin/intel/carts${status ? `?status=${status}` : ""}`, { admin: true }),
  intelReorderDue: () => request("/admin/intel/reorder-due", { admin: true }),
  intelSettings: () => request("/admin/intel/settings", { admin: true }),
  intelSaveSettings: (body) => request("/admin/intel/settings", { method: "PUT", body, admin: true }),
  intelRunJobs: () => request("/admin/intel/jobs/run", { method: "POST", admin: true }),
  commsPushConfig: () => request("/comms/push/config"),
  commsPushSubscribe: (body) => request("/comms/push/subscribe", { method: "POST", body, auth: true }),
  commsPushUnsubscribe: (endpoint) => request("/comms/push/unsubscribe", { method: "POST", body: { endpoint }, auth: true }),
  commsClick: (token) => request("/comms/click", { method: "POST", body: { token } }),
  commsPrefs: () => request("/comms/preferences", { auth: true }),
  commsSavePrefs: (body) => request("/comms/preferences", { method: "PUT", body, auth: true }),
  analytics: (p) => request(`/admin/analytics?${new URLSearchParams(p).toString()}`, { admin: true }),
  analyticsSpend: (from, to) =>
    request(`/admin/analytics/spend?${new URLSearchParams({ from, to }).toString()}`, { admin: true }),
  analyticsAddSpend: (body) => request("/admin/analytics/spend", { method: "POST", body, admin: true }),
  analyticsDeleteSpend: (id) => request(`/admin/analytics/spend/${id}`, { method: "DELETE", admin: true }),
  commsStatus: () => request("/admin/comms/status", { admin: true }),
  commsSaveSettings: (body) => request("/admin/comms/settings", { method: "PUT", body, admin: true }),
  commsTemplates: () => request("/admin/comms/templates", { admin: true }),
  commsSaveTemplate: (key, channel, body) =>
    request(`/admin/comms/templates/${key}/${channel}`, { method: "PUT", body, admin: true }),
  commsRules: () => request("/admin/comms/rules", { admin: true }),
  commsSaveRule: (id, body) =>
    request(id ? `/admin/comms/rules/${id}` : "/admin/comms/rules", {
      method: id ? "PUT" : "POST",
      body,
      admin: true
    }),
  commsDeleteRule: (id) => request(`/admin/comms/rules/${id}`, { method: "DELETE", admin: true }),
  commsJobs: (q = "") => request(`/admin/comms/jobs${q}`, { admin: true }),
  commsPerformance: (days) => request(`/admin/comms/performance?days=${days}`, { admin: true }),
  commsCampaigns: () => request("/admin/comms/campaigns", { admin: true }),
  commsPreviewCampaign: (body) => request("/admin/comms/campaigns/preview", { method: "POST", body, admin: true }),
  commsCreateCampaign: (body) => request("/admin/comms/campaigns", { method: "POST", body, admin: true }),
  commsTestSend: (body) => request("/admin/comms/test-send", { method: "POST", body, admin: true }),
  commsRunQueue: () => request("/admin/comms/queue/run", { method: "POST", admin: true }),
  // Customer Offers & Admin Promo Rules
  getNewUserOffers: () => request("/offers/new-user", { auth: Boolean(getAuthToken()) }),
  getMyOffers: () => request("/offers/my", { auth: true }),
  getAdminOffers: () => request("/admin/offers", { admin: true }),
  createAdminOffer: (payload) => request("/admin/offers", { method: "POST", body: payload, admin: true }),
  updateAdminOffer: (id, payload) =>
    request(`/admin/offers/${encodeURIComponent(id)}`, { method: "PUT", body: payload, admin: true }),
  deleteAdminOffer: (id) =>
    request(`/admin/offers/${encodeURIComponent(id)}`, { method: "DELETE", admin: true }),

  // AI Tools
  aiStatus: () => request("/admin/ai/status", { admin: true }),
  aiProductContent: (payload) => request("/admin/ai/product-content", { method: "POST", body: payload, admin: true }),
  aiApprove: (id, payload) => request(`/admin/ai/generations/${id}/approve`, { method: "POST", body: payload, admin: true }),
  aiProductImages: (url, count = 4, styles = []) =>
    request("/admin/ai/product-images", { method: "POST", body: { url, count, styles }, admin: true })
};
