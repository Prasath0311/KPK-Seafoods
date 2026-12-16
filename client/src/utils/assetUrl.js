export function resolveAssetUrl(url) {
  if (!url) return "";
  const s = String(url);
  if (
    s.startsWith("/") ||
    s.startsWith("http://") ||
    s.startsWith("https://") ||
    s.startsWith("data:") ||
    s.startsWith("blob:")
  ) {
    return s;
  }
  return `/${s}`;
}

export function isUploadedMediaUrl(url) {
  if (typeof url !== "string") return false;
  const s = url.trim();
  return s.startsWith("/api/media/") || s.startsWith("/uploads/");
}
