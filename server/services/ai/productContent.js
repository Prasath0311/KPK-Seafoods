// Product content generation for a food product: facts come ONLY from the admin's input.
const LANGS = { en: "English", ta: "Tamil", both: "English followed by Tamil (each text field: English first, then a Tamil version after ' / ')" };

const SYSTEM = `You write product listings for an online seafood store.
STRICT RULES:
- Use ONLY the facts given in the input. Never invent or imply: origin or catch location, catch time/date, "fresh today", freshness certification, nutrition values, health benefits or medical claims, sustainability or organic claims, certifications, awards, ratings, quantities or sizes not given.
- Do not describe the product as "fresh", "premium", "high-quality", "finest" or "best" unless the input says so; describe only what it is (species, cut, weight, price, how it is sold).
- Do not say the fish was "freshly caught", "caught this morning", "from the sea/harbour", "wild-caught", "farm-raised", "chemical-free" or similar unless the input explicitly says so.
- Do not mention other seafood species than the one given.
- Plain, honest, concise copy. No emojis, no ALL CAPS, no exaggeration.
- Cooking suggestions are allowed only if generic and commonly accepted for the given species/cut (e.g. "suits curry or fry"); keep them modest.
Return ONLY a JSON object with keys: title, shortDescription, description, seoTitle, metaDescription, seoKeywords (array), imageAlt, faqs (array of {question, answer}), tags (array).
FAQ answers must only restate the provided facts or give generic handling advice that makes no safety/health promise; if unsure, write the FAQ about delivery units, cut options or ordering.`;

const LIMITS = { title: 90, shortDescription: 160, description: 1200, seoTitle: 60, metaDescription: 160, imageAlt: 125 };

function clean(v, max) {
  return String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
}

function validateInput(b = {}) {
  const name = clean(b.name, 80);
  if (!name) return { error: "Product name is required" };
  const price = b.price === undefined || b.price === "" ? "" : Number(b.price);
  if (price !== "" && (!Number.isFinite(price) || price < 0)) return { error: "Price must be a number" };
  const language = ["en", "ta", "both"].includes(b.language) ? b.language : "en";
  return {
    input: {
      name,
      species: clean(b.species, 80),
      category: clean(b.category, 60),
      weight: clean(b.weight, 60),
      cut: clean(b.cut, 120),
      price,
      characteristics: clean(b.characteristics, 500),
      language
    }
  };
}

function buildPrompt(i) {
  return `Write the listing in: ${LANGS[i.language]}.
Facts (use nothing else):
Product name: ${i.name}
Fish species: ${i.species || "(not provided)"}
Category: ${i.category || "(not provided)"}
Weight or quantity: ${i.weight || "(not provided)"}
Cut / preparation: ${i.cut || "(not provided)"}
Price: ${i.price === "" ? "(not provided)" : "INR " + i.price}
Characteristics provided by the store: ${i.characteristics || "(none)"}
Limits: title<=${LIMITS.title}, shortDescription<=${LIMITS.shortDescription}, seoTitle<=${LIMITS.seoTitle}, metaDescription<=${LIMITS.metaDescription}, imageAlt<=${LIMITS.imageAlt} characters; 3-5 FAQs; up to 8 seoKeywords and tags.`;
}

const strList = (a, n, max) => (Array.isArray(a) ? a : []).map((x) => clean(x, max)).filter(Boolean).slice(0, n);

function normalize(raw) {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    title: clean(o.title, LIMITS.title),
    shortDescription: clean(o.shortDescription, LIMITS.shortDescription),
    description: String(o.description || "").replace(/[ \t]+/g, " ").trim().slice(0, LIMITS.description),
    seoTitle: clean(o.seoTitle, LIMITS.seoTitle),
    metaDescription: clean(o.metaDescription, LIMITS.metaDescription),
    seoKeywords: strList(o.seoKeywords, 10, 40),
    imageAlt: clean(o.imageAlt, LIMITS.imageAlt),
    faqs: (Array.isArray(o.faqs) ? o.faqs : [])
      .map((f) => ({ question: clean(f && f.question, 140), answer: clean(f && f.answer, 320) }))
      .filter((f) => f.question && f.answer)
      .slice(0, 5),
    tags: strList(o.tags, 10, 30)
  };
}

// Claims a food retailer must not make up. Matches are warnings the admin must resolve or acknowledge.
const RISKY = [
  [/omega|protein|calorie|vitamin|mineral|nutri|cholesterol|antioxidant/i, "nutrition claim"],
  [/\bhealth|healthy|heart|immun|cure|boost|detox|diet\b|medicinal/i, "health claim"],
  [/chemical[- ]free|antibiotic|formalin|preservative[- ]free|additive|pesticide|hormone/i, "purity claim"],
  [/organic|sustainab|eco[- ]friendly|ethically/i, "sourcing claim"],
  [/certified|fssai|iso\s?\d|haccp|guarantee|award|best in/i, "certification / guarantee"],
  [/freshly caught|caught (today|this morning|daily|fresh)|straight from|from the (sea|ocean|boat|harbou?r|coast)|same[- ]day|this morning|today'?s catch|never frozen|just landed|wild[- ]caught|farm[- ]raised/i, "freshness or origin claim"],
  [/\bfresh(ly|est)?\b/i, "unverified freshness wording"],
  [/high[- ]quality|premium|finest|top[- ]quality|best quality|superior/i, "quality claim"],
  [/\b\d+(\.\d+)?\s?%/, "percentage figure"],
  [/\b(kasimedu|chennai|tamil nadu|bay of bengal|indian ocean|arabian sea|kerala|mumbai|goa|norway|scotland)\b/i, "place / origin"]
];

function findRiskyClaims(content, input) {
  const facts = JSON.stringify(input || {}).toLowerCase();
  const warnings = [];
  const fields = {
    title: content.title, shortDescription: content.shortDescription, description: content.description,
    seoTitle: content.seoTitle, metaDescription: content.metaDescription, imageAlt: content.imageAlt,
    faqs: (content.faqs || []).map((f) => `${f.question} ${f.answer}`).join(" \n "),
    tags: (content.tags || []).join(" ")
  };
  for (const [field, text] of Object.entries(fields)) {
    for (const [re, reason] of RISKY) {
      const m = String(text || "").match(re);
      // A term the admin supplied themselves is theirs to claim.
      if (m && !facts.includes(m[0].toLowerCase())) warnings.push({ field, match: m[0], reason });
    }
  }
  return warnings;
}

module.exports = { validateInput, buildPrompt, SYSTEM, normalize, findRiskyClaims, LIMITS };
