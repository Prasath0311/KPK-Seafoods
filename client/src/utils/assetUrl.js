const RAW_BACKEND_URL = String(import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

export const BACKEND_ORIGIN = RAW_BACKEND_URL.replace(/\/api$/i, "");
export const API_BASE = BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/api` : "/api";

export function resolveAssetUrl(url) {
  if (!url) return "";
  const s = String(url).trim();
  if (!s) return "";
  if (
    s.startsWith("http://") ||
    s.startsWith("https://") ||
    s.startsWith("data:") ||
    s.startsWith("blob:")
  ) {
    return s;
  }
  const normalized = s.startsWith("/") ? s : `/${s}`;
  if (BACKEND_ORIGIN && (normalized.startsWith("/api/") || normalized.startsWith("/uploads/"))) {
    return `${BACKEND_ORIGIN}${normalized}`;
  }
  return normalized;
}

export function isUploadedMediaUrl(url) {
  if (typeof url !== "string") return false;
  const s = url.trim();
  return s.startsWith("/api/media/") || s.startsWith("/uploads/");
}
