const express = require("express");
const { query } = require("../config/db");
const { mapBrand, mapProduct } = require("../models/mappers");
const { DEFAULT_BRAND } = require("../seed/defaultData");

const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const q = String((req.body && req.body.message) || "").toLowerCase();
    const [brandRes, prodRes] = await Promise.all([
      query("SELECT * FROM brand_settings WHERE key = 'default' LIMIT 1"),
      query("SELECT * FROM products ORDER BY most_sold DESC, rating DESC")
    ]);

    const brand = mapBrand(brandRes.rows[0]) || DEFAULT_BRAND;
    const products = prodRes.rows.map(mapProduct);
    const freeMin = Number(brand.freeDeliveryMin || 499);
    const phone = brand.phone || "+91 86086 08292";
    const email = brand.email || "support@MarinaMarket.in";
    const address =
      brand.address ||
      "89/20, Arunachallam St, Chintadripet, Chennai, Greater Chennai, Tamil Nadu 600002";

    let reply = "";

    if (q.includes("delivery") || q.includes("free") || q.includes("shipping") || q.includes("499")) {
      reply = `We offer FREE Home Delivery on all orders above ₹${freeMin}! Orders below ₹${freeMin} carry a small ₹40 cold-chain delivery fee, delivered within 90–120 minutes.`;
    } else if (q.includes("best") || q.includes("popular") || q.includes("most sold") || q.includes("recommend")) {
      const top = products.filter((p) => p.mostSold).slice(0, 4);
      const listTxt = (top.length ? top : products.slice(0, 4))
        .map((p) => `${p.name} (₹${p.price}/${p.unit}, ★${p.rating})`)
        .join(", ");
      reply = `Our most-loved catches today: ${listTxt}. Want to browse the Shop page?`;
    } else if (q.includes("prawn") || q.includes("shrimp")) {
      const prawn = products.find((p) => p.id.includes("prawn") || p.name.toLowerCase().includes("prawn"));
      reply = prawn
        ? `${prawn.name} is ₹${prawn.price}/${prawn.unit} — freshly caught, hygienically cleaned, and deveined on request!`
        : "Jumbo Tiger Prawns are ₹599/kg — freshly caught, hygienically cleaned, and deveined on request!";
    } else if (q.includes("king") || q.includes("seer") || q.includes("vanjaram")) {
      const kf = products.find((p) => p.id.includes("king") || p.name.toLowerCase().includes("king"));
      reply = kf
        ? `${kf.name} (Seer / Vanjaram) is ₹${kf.price}/${kf.unit} today with a ${kf.rating}★ rating from ${kf.reviews}+ orders. Ideal for steaks and tawa fry!`
        : "King Fish (Seer / Vanjaram) is ₹299/kg today with a 4.8★ rating from 12k+ orders. Ideal for steaks and tawa fry!";
    } else if (q.includes("salmon") || q.includes("crab") || q.includes("squid")) {
      reply =
        "We stock Atlantic Salmon Steaks (₹1299/kg), Blue Swimmer Crabs (₹449/kg), and Whole Cleaned Squid (₹389/kg).";
    } else if (q.includes("clean") || q.includes("hygien") || q.includes("fresh") || q.includes("cut")) {
      reply =
        "100% chemical-free & antibiotic-free! Every order is descaled, gutted, washed in RO water, and vacuum-sealed on ice before dispatch.";
    } else if (q.includes("contact") || q.includes("phone") || q.includes("address") || q.includes("where") || q.includes("whatsapp")) {
      reply = `Reach us at ${phone}, email ${email}, or visit ${address}. You can also tap the green WhatsApp icon above me!`;
    } else if (q.includes("order") || q.includes("track")) {
      reply = `Your catch is packed chilled right after checkout! Share your order ID on WhatsApp (${phone}) for instant live rider tracking.`;
    } else if (q.includes("hello") || q.includes("hi") || q.includes("hey")) {
      reply = `Splashy hello! Ask me about today's fish prices, free ₹${freeMin}+ delivery, custom cuts, or our Chennai store.`;
    } else {
      reply = `Great question! You can explore all fresh catches on our Shop page, enjoy free delivery above ₹${freeMin}, or message our team anytime at ${phone}.`;
    }

    res.json({ reply });
  } catch (err) {
    res.status(500).json({
      reply:
        "Great question! You can explore all fresh catches on our Shop page, enjoy free delivery above ₹499, or message our team anytime at +91 86086 08292."
    });
  }
});

module.exports = router;
