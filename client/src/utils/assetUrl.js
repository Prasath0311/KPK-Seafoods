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

/** Swap a broken image URL to a reliable built-in static image without looping. */
export function applyImageFallback(event, fallbackUrl = "/assets/images/fish-king.webp") {
  const img = event && event.currentTarget;
  if (!img) return;
  const resolved = resolveAssetUrl(fallbackUrl || "/assets/images/fish-king.webp");
  const current = img.getAttribute("src") || "";
  if (current === resolved || img.dataset.fallbackSrc === resolved) return;
  img.dataset.fallbackSrc = resolved;
  img.src = resolved;
}
