// Consent-aware behaviour tracking. Nothing is sent, and no visitor id exists,
// until the shopper opts in through the consent banner.
import { api, getAuthToken } from "../api/client";

const KEY = "kpk_consent_v1";
const RECENT_KEY = "kpk_recent_v1";
let queue = [];
let timer = null;
let lastCartSig = "";

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch (_) {
    return null;
  }
}

function newVisitorId() {
  const bytes = new Uint8Array(16);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return "v_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const getConsent = () => read();
export const hasDecided = () => Boolean(read() && read().decided);
export const analyticsAllowed = () => Boolean(read() && read().analytics && read().visitorId);
export const getVisitorId = () => (analyticsAllowed() ? read().visitorId : undefined);

export async function saveConsent({ analytics, marketing }) {
  const prev = read() || {};
  const visitorId = prev.visitorId || (analytics ? newVisitorId() : null);
  const next = { decided: true, analytics: Boolean(analytics), marketing: Boolean(analytics && marketing), visitorId, at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(next));
  if (!analytics) {
    queue = [];
    lastCartSig = "";
  }
  if (visitorId) {
    try {
      await api.intelConsent({ visitorId, analytics: next.analytics, marketing: next.marketing });
    } catch (_) {
      /* the choice is stored locally; tracking simply stays quiet if the server is unreachable */
    }
  }
  window.dispatchEvent(new Event("kpk-consent-changed"));
  return next;
}

export function openConsentSettings() {
  window.dispatchEvent(new Event("kpk-open-consent"));
}

function flush() {
  timer = null;
  if (!queue.length || !analyticsAllowed()) {
    queue = [];
    return;
  }
  const events = queue.splice(0, 20);
  api.intelEvents({ visitorId: read().visitorId, events }).catch(() => {});
  if (queue.length) timer = setTimeout(flush, 1500);
}

export function track(name, fields = {}) {
  if (!analyticsAllowed()) return;
  queue.push({ name, ...fields });
  if (!timer) timer = setTimeout(flush, 1500);
}

// Server stores one live cart per customer. Allowed for logged-in customers or with analytics consent.
export function syncCart(cart) {
  const loggedIn = Boolean(getAuthToken());
  if (!loggedIn && !analyticsAllowed()) return;
  const items = (cart || []).map((i) => ({ id: i.id, qty: i.qty }));
  const sig = JSON.stringify(items);
  if (sig === lastCartSig || (!lastCartSig && !items.length)) return;
  lastCartSig = sig;
  api.intelCartSync({ visitorId: getVisitorId(), items }).catch(() => {});
}

// Recently viewed is device-local only (never sent unless the shopper asks for recommendations).
export function rememberViewed(productId) {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter((x) => x !== productId);
    list.unshift(productId);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12)));
  } catch (_) {}
}

export function getRecentlyViewed() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch (_) {
    return [];
  }
}
