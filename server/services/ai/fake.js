// Deterministic offline provider for local development and tests. Never available in production.
const sharp = require("sharp");

module.exports = {
  name: "fake",
  simulated: true,
  textModel: () => "fake-text",
  imageModel: () => "fake-image",
  supportsImages: () => true,
  async generateJson({ prompt }) {
    const get = (k) => (prompt.match(new RegExp(`${k}: (.*)`)) || [])[1] || "";
    const name = get("Product name") || "Seafood";
    // Test hook: lets tests exercise the risky-claim guardrail.
    const risky = prompt.includes("TRIGGER_CLAIM") ? " Rich in omega-3, caught this morning." : "";
    return {
      title: `${name}`,
      shortDescription: `${name} sold by the kilogram.`,
      description: `${name}.${risky} Available as ${get("Cut / preparation") || "whole"}. Priced at ${get("Price")}.`,
      seoTitle: `Buy ${name} Online | KPK Seafoods`,
      metaDescription: `Order ${name} online from KPK Seafoods.`,
      seoKeywords: [name.toLowerCase(), "seafood", "buy fish online"],
      imageAlt: `${name} product photo`,
      faqs: [{ question: `How is ${name} sold?`, answer: `It is sold per ${get("Weight or quantity") || "kg"}.` }],
      tags: [name.toLowerCase(), "seafood"]
    };
  },
  async editImage({ image, prompt }) {
    // Simulated: a recoloured copy of the SAME photo (no new content), enough to exercise the pipeline.
    const hue = (prompt.length * 37) % 360;
    const buffer = await sharp(image).modulate({ hue, brightness: 1.05 }).png().toBuffer();
    return { buffer, mime: "image/png" };
  }
};
