// Output guard: whatever the language model writes is checked against the tool results.
// If it states a number, price, percentage or claim that the data does not support, the model's
// text is discarded and a deterministic answer is used instead.

const BANNED = [
  /caught\s+(today|this\s+morning|fresh)/i,
  /\bfreshest\b/i,
  /\bomega\b/i,
  /\b(protein|calorie|cholesterol|vitamin)s?\b/i,
  /\b(heart|health|healthy|healthier|immunity|diabetic|pregnan)/i,
  /\b(certified|organic|antibiotic|chemical[- ]free|preservative)/i,
  /\b(lowest|cheapest|best)\s+price\b/i,
  /\bguarantee/i,
  /\bdeliver(y|ed|s)?\b[^.]{0,40}\b(in|within|by)\s+\d+\s*(min|hour|hr)/i,
  /\b(100|99)\s*%/,
  /\bdiscount|\boffer\b|\bpromo/i,
  // Tamil: health/nutrition, freshness/catch-time, certification, discount/offer, guarantee
  /ஆரோக்கிய|புரதம்|ஒமேகா|கொழுப்பு|சத்து|இன்று பிடித்த|இன்றே பிடித்த|புத்தம் புதிய|சான்றிதழ்|தள்ளுபடி|சலுகை|உத்தரவாத/
];

function numbersIn(text) {
  const out = [];
  const re = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|kg|g|gm|grams?|pcs?|pieces?)?/gi;
  let m;
  const s = String(text);
  while ((m = re.exec(s))) {
    const raw = m[1].replace(/,/g, "");
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    out.push({ n, currency: /₹|rs\.?|inr/i.test(m[0]), pct: m[2] === "%", text: m[0] });
  }
  return out;
}

function allowedNumbers(...sources) {
  const set = new Set();
  for (const src of sources) {
    const s = typeof src === "string" ? src : JSON.stringify(src || "");
    for (const m of s.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
      const n = Number(m[0].replace(/,/g, ""));
      if (Number.isFinite(n)) set.add(n);
    }
  }
  return set;
}

/**
 * @returns {{ok:boolean, reason?:string}}
 */
function checkReply(reply, { results, userText }) {
  const text = String(reply || "");
  if (!text.trim()) return { ok: false, reason: "empty" };
  if (text.length > 900) return { ok: false, reason: "too-long" };
  for (const re of BANNED) if (re.test(text)) return { ok: false, reason: `claim:${re.source.slice(0, 24)}` };
  const allowed = allowedNumbers(results, userText);
  for (const x of numbersIn(text)) {
    if (x.pct) return { ok: false, reason: "percent" };
    const strict = x.currency || x.n >= 20;
    if (strict && !allowed.has(x.n)) return { ok: false, reason: `number:${x.n}` };
  }
  return { ok: true };
}

function filterProductIds(ids, results) {
  const known = new Set();
  const collect = (r) => {
    for (const p of (r && (r.products || r.lines)) || []) known.add(p.id);
  };
  (results || []).forEach(collect);
  return (Array.isArray(ids) ? ids : []).map(String).filter((id) => known.has(id)).slice(0, 5);
}

const phoneRe = /(?:\+?\d{1,3}[\s-]?)?\d{10,12}/g;
const redact = (t) => String(t || "").replace(phoneRe, (m) => (/^\d{6}$/.test(m) ? m : "[phone]"));

module.exports = { checkReply, filterProductIds, redact, numbersIn };
