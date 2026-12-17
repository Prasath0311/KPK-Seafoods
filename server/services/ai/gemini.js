// Gemini adapter. Reads GEMINI_API_KEY (and optional model overrides) from environment / .env dynamically.
const { readEnvVar } = require("../../utils/envReader");

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_TEXT_MODEL = "gemini-3.1-flash-lite";
const FALLBACK_TEXT_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-latest", "gemini-2.5-flash-lite"];
const DEFAULT_IMAGE_MODEL = "gemini-2.5-flash-image";
const FALLBACK_IMAGE_MODELS = [
  "gemini-2.5-flash-image",
  "gemini-2.0-flash-preview-image-generation",
  "gemini-2.0-flash-exp-image-generation"
];

function getApiKey() {
  return readEnvVar("GEMINI_API_KEY");
}

function getConfiguredTextModel() {
  return readEnvVar("GEMINI_TEXT_MODEL") || DEFAULT_TEXT_MODEL;
}

function getConfiguredImageModel() {
  return readEnvVar("GEMINI_IMAGE_MODEL") || DEFAULT_IMAGE_MODEL;
}

function headers() {
  const h = { "content-type": "application/json" };
  const key = getApiKey();
  if (key) h["x-goog-api-key"] = key;
  return h;
}

async function call(model, body, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${BASE}/${model}:generateContent`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const text = await r.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (_) {}
    if (!r.ok) {
      const err = new Error((data.error && data.error.message) || `AI provider error (${r.status})`);
      err.providerStatus = r.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

async function callWithFallback(body, timeoutMs, explicitModel, fallbackList) {
  const candidates = explicitModel ? [explicitModel] : [...new Set(fallbackList)];

  let lastErr = null;
  for (const model of candidates) {
    try {
      const data = await call(model, body, timeoutMs);
      return { data, model };
    } catch (err) {
      lastErr = err;
      // Retry alternative alias only on 404 model-not-found errors.
      if (err && err.providerStatus === 404 && !explicitModel) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error("AI call failed");
}

function stripFences(s) {
  return String(s).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
}

function buildContents({ history, prompt }) {
  const contents = [];
  if (Array.isArray(history)) {
    for (const m of history) {
      if (!m || typeof m.text !== "string" || !m.text.trim()) continue;
      const role = m.role === "assistant" || m.role === "model" ? "model" : "user";
      const prev = contents[contents.length - 1];
      const textPart = { text: m.text.slice(0, 800) };
      if (prev && prev.role === role) {
        prev.parts.push(textPart);
      } else {
        contents.push({ role, parts: [textPart] });
      }
    }
  }
  // Gemini requires first turn to be 'user'
  while (contents.length && contents[0].role !== "user") {
    contents.shift();
  }
  const promptPart = { text: String(prompt || "") };
  const last = contents[contents.length - 1];
  if (last && last.role === "user") {
    last.parts.push(promptPart);
  } else {
    contents.push({ role: "user", parts: [promptPart] });
  }
  return contents;
}

module.exports = {
  name: "gemini",
  isConfigured: () => Boolean(getApiKey()),
  textModel: () => getConfiguredTextModel(),
  imageModel: () => getConfiguredImageModel(),
  supportsImages: () => true,

  async generateJson({ system, prompt, history = [], temperature = 0.4, timeoutMs = 45000 }) {
    const body = {
      contents: buildContents({ history, prompt }),
      generationConfig: { temperature, responseMimeType: "application/json" }
    };
    if (system) {
      body.systemInstruction = { parts: [{ text: system }] };
    }
    const explicitTextModel = readEnvVar("GEMINI_TEXT_MODEL");
    const { data, model } = await callWithFallback(body, timeoutMs, explicitTextModel, FALLBACK_TEXT_MODELS);
    const parts =
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts;
    const text = parts ? parts.map((p) => p.text || "").join("") : "";
    if (!text) throw new Error("AI returned no content");
    try {
      const parsed = JSON.parse(stripFences(text));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && !parsed._model) {
        Object.defineProperty(parsed, "_model", { value: model, enumerable: false });
      }
      return parsed;
    } catch (_) {
      throw new Error("AI returned malformed content");
    }
  },

  // Returns {buffer, mime} or throws. One image per call; callers fan out.
  async editImage({ image, mime, prompt }) {
    const body = {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mime, data: image.toString("base64") } }
          ]
        }
      ],
      // Gemini image generation models require BOTH TEXT and IMAGE modalities.
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
    };
    const explicitImgModel = readEnvVar("GEMINI_IMAGE_MODEL");
    const { data, model } = await callWithFallback(body, 90000, explicitImgModel, FALLBACK_IMAGE_MODELS);
    const parts =
      (data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts) ||
      [];
    const img = parts.find((p) => p.inlineData || p.inline_data);
    if (!img) {
      const textNote = parts.map((p) => p.text || "").join(" ").trim();
      throw new Error(textNote || "AI did not return an image for this prompt");
    }
    const d = img.inlineData || img.inline_data;
    return {
      buffer: Buffer.from(d.data, "base64"),
      mime: d.mimeType || d.mime_type || "image/png",
      model
    };
  }
};
