const gemini = require("./gemini");
const fake = require("./fake");
const { readEnvVar } = require("../../utils/envReader");

// Auto-uses Gemini whenever GEMINI_API_KEY is configured (or AI_PROVIDER=gemini).
// AI_PROVIDER=fake is for development/tests only and is refused in production.
function getProvider() {
  const name = readEnvVar("AI_PROVIDER").toLowerCase();
  if (name === "none" || name === "off" || name === "disabled") return null;
  if (name === "gemini") return gemini;
  if (name === "fake" && process.env.NODE_ENV !== "production" && !process.env.VERCEL) return fake;
  if (!name && gemini.isConfigured()) return gemini;
  return null;
}

module.exports = { getProvider };
