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

export const api = {
  getStorefront: () => request("/storefront"),

  // Auth (Customer)
  register: (payload) => request("/auth/register", { method: "POST", body: payload }),
  login: (payload) => request("/auth/login", { method: "POST", body: payload }),
  sendOtp: (phone) => request("/auth/otp/send", { method: "POST", body: { phone } }),
  verifyOtp: (phone, otp) => request("/auth/otp/verify", { method: "POST", body: { phone, otp } }),
  googleAuth: (payload) => request("/auth/google", { method: "POST", body: payload }),
  getMe: () => request("/auth/me", { auth: true }),
  updateProfile: (payload) => request("/auth/me", { method: "PATCH", body: payload, auth: true }),

  // Auth (Admin Portal & User RBAC)
  adminLogin: (email, passcode) =>
    request("/auth/admin/login", { method: "POST", body: { email, passcode } }),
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
  getMyOrders: () => request("/orders/my", { auth: true }),
  getMyOrder: (orderId) => request(`/orders/my/${encodeURIComponent(orderId)}`, { auth: true }),
  trackOrder: (orderId) => request(`/orders/track/${encodeURIComponent(orderId)}`),
  placeOrder: (payload) => request("/orders", { method: "POST", body: payload }),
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

  // Chat
  sendChatMessage: (message) => request("/chat", { method: "POST", body: { message } }),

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
  deleteUploadedMedia: (url) =>
    request("/upload", { method: "DELETE", body: { url }, admin: true })
};
