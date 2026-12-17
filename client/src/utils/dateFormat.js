/**
 * Format an order timestamp dynamically relative to the user's current calendar day:
 * - Today, HH:MM AM/PM
 * - Yesterday, HH:MM AM/PM
 * - DD MMM YYYY, HH:MM AM/PM
 */
export function formatOrderDate(orderOrDate, { includeTime = true } = {}) {
  const raw =
    orderOrDate && typeof orderOrDate === "object"
      ? orderOrDate.createdAt || orderOrDate.created_at || orderOrDate.createdAtLabel
      : orderOrDate;

  if (!raw) return "Recent Order";
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return typeof raw === "string" && raw.trim() ? raw.trim() : "Recent Order";
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86400000);

  const timeStr = includeTime
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "";

  if (dayDiff === 0) {
    return includeTime ? `Today, ${timeStr}` : "Today";
  }
  if (dayDiff === 1) {
    return includeTime ? `Yesterday, ${timeStr}` : "Yesterday";
  }

  const dateStr = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
  return includeTime ? `${dateStr}, ${timeStr}` : dateStr;
}

export function formatShortDate(rawDate, fallback = "") {
  if (!rawDate) return fallback;
  const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
  if (Number.isNaN(d.getTime())) return fallback || String(rawDate);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}
