export function clampOfferPercent(value) {
  const n = Math.floor(Number(value) || 0);
  return Math.min(90, Math.max(0, n));
}

export function getEffectivePrice(product) {
  if (!product) return 0;
  const base = Number(product.price) || 0;
  const pct = clampOfferPercent(product.offerPercent);
  if (pct <= 0 || base <= 0) return base;
  return Number(product.offerPrice) > 0
    ? Number(product.offerPrice)
    : Math.max(1, Math.round((base * (100 - pct)) / 100));
}

export function hasProductOffer(product) {
  return Boolean(product && clampOfferPercent(product.offerPercent) > 0 && getEffectivePrice(product) < Number(product.price || 0));
}

export function isOfferActiveNow(offer, nowMs = Date.now()) {
  if (!offer || offer.active === false) return false;
  if (!offer.validUntil) return true; // valid anytime
  const ms = new Date(offer.validUntil).getTime();
  return Number.isFinite(ms) && ms >= nowMs;
}

export function formatOfferValidityLabel(offer) {
  if (!offer || !offer.validUntil) return "Valid Anytime";
  const d = new Date(offer.validUntil);
  if (Number.isNaN(d.getTime())) return "Valid Anytime";
  if (d.getTime() < Date.now()) return "Expired";
  const dateStr = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `Valid up to ${dateStr}`;
}
