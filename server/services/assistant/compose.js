// Rule-based planner and deterministic composer. Used when no AI provider is configured, when the
// provider fails or times out, and whenever the output guard rejects the model's wording.
// Everything here is built only from tool results.

const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const money = (p) => `${inr(p.price)}/${p.unit}`;

function extract(text) {
  const t = String(text || "");
  const orderId = (t.match(/\bKPK-[A-Z0-9]{6,}\b/i) || [])[0];
  const phone = (t.match(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/) || [])[0];
  const pincode = (t.replace(/\d{10,}/g, " ").match(/\b\d{6}\b/) || [])[0];
  const budgetM = t.match(/(?:₹|rs\.?|rupees?|budget(?:\s+of|\s+is)?|under|within)\s*(\d[\d,]*)/i) || t.match(/(\d[\d,]*)\s*(?:₹|rs\b|rupees?)/i);
  const budget = budgetM ? Number(budgetM[1].replace(/,/g, "")) : null;
  const guestsM = t.match(/(\d{1,4})\s*(?:guests?|people|persons?|members?|pax)/i);
  const placeM = t.match(/\b(?:in|to|at|near|from)\s+([A-Za-z][A-Za-z ]{2,28}?)(?=[?.,!]|\s+(?:what|can|do|is|and|for|i)\b|$)/i);
  return {
    orderId: orderId && orderId.toUpperCase(),
    phone,
    pincode,
    budget,
    guests: guestsM ? Number(guestsM[1]) : null,
    place: placeM ? placeM[1].trim() : null
  };
}

function plan(message, ctx = {}) {
  const q = String(message || "").toLowerCase();
  const x = extract(message);
  const tools = [];
  const add = (name, args = {}) => { if (!tools.some((t) => t.name === name)) tools.push({ name, args }); };

  if (x.orderId || /\b(order status|track|where is my order|my order)\b/.test(q)) add("order_status", { orderId: x.orderId, phone: x.phone });
  if (x.pincode || /deliver|serviceable|ship|do you .*(in|to)\b/.test(q)) add("delivery_check", { pincode: x.pincode, place: x.place });
  const asksStore = /contact|phone number|your (phone|number)|call you|address|whatsapp|email|where are you|your store|free delivery|delivery (fee|charge)|minimum order/.test(q);
  if (asksStore && !(x.orderId && !/contact|address|whatsapp|email/.test(q))) add("store_info");
  if (/\b(compare|difference|vs|versus)\b/.test(q)) {
    const names = String(message).split(/\bvs\.?\b|\bversus\b|\band\b|,|\bcompare\b|\bwith\b/i).map((s) => s.trim()).filter((s) => s.length > 2);
    add("compare_products", { names });
  }
  if (/my cart|in my cart|cart total|checkout/.test(q) && ctx.cart && ctx.cart.length) add("cart_quote");
  if (x.budget && /function|party|wedding|gathering|family|festival|guests|people|occasion|dinner|lunch|budget|under/.test(q)) {
    add("budget_plan", { budget: x.budget, guests: x.guests });
  }
  if (/for you|recommend for me|my usual|based on my/.test(q)) add("for_you");
  if (/best ?seller|popular|most (sold|loved)|top|trending/.test(q)) add("popular_now");
  if (/categor|what (do you|all)|types|variet/.test(q) && !tools.length) add("list_categories");

  if (!tools.length) {
    const priceCap = q.match(/(?:under|below|less than|within)\s*(?:₹|rs\.?)?\s*(\d+)/);
    add("search_products", { query: message, maxPrice: priceCap ? Number(priceCap[1]) : undefined });
  }
  return { tools: tools.slice(0, 3), clarify: needsClarify(q, x) };
}

function needsClarify(q, x) {
  if (/function|party|wedding|gathering|celebration|festival|occasion/.test(q) && !x.budget) {
    return "Happy to help. How many guests are you planning for, and what is your approximate budget? I'll suggest combinations from what is available right now.";
  }
  return null;
}

function productLine(p) {
  return `${p.name} (${money(p)}${p.lowStock ? ", limited stock" : ""})`;
}

function compose(results, { clarify, message } = {}) {
  const parts = [];
  const rs = (results || []).filter(Boolean);
  if (clarify && !rs.some((r) => r.tool === "budget_plan" && r.lines && r.lines.length)) {
    return { reply: clarify, followUps: [] };
  }
  for (const r of rs) {
    if (r.error) { parts.push("I couldn't fetch that information just now. Please try again in a moment."); continue; }
    switch (r.tool) {
      case "search_products":
      case "popular_now":
      case "for_you":
        if (!r.products.length) {
          parts.push(r.tool === "for_you"
            ? "I don't have enough of your order history to personalise yet. Ask me for popular items or tell me what you're looking for."
            : "I couldn't find an available product matching that right now.");
        } else {
          const lead = r.tool === "popular_now" ? "Popular right now" : r.tool === "for_you" ? "Based on your past orders" : r.matched === false ? "I couldn't find that exactly. Available now" : "Available now";
          parts.push(`${lead}: ${r.products.map(productLine).join("; ")}.`);
        }
        break;
      case "list_categories":
        parts.push(r.categories.length
          ? `We currently have: ${r.categories.map((c) => `${c.category} (from ${inr(c.fromPrice)})`).join(", ")}.`
          : "The catalogue is empty right now.");
        break;
      case "compare_products":
        if (r.products.length < 2) parts.push("I need two available products to compare. Tell me which two you have in mind.");
        else parts.push(r.products.map((p) => `${p.name}: ${money(p)}${p.rating ? `, rated ${p.rating}/5` : ""}${p.cuts.length ? `, cuts: ${p.cuts.join(" / ")}` : ""}${p.cookingBest.length ? `, suggested for: ${p.cookingBest.join(", ")}` : ""}`).join(". ") + ".");
        break;
      case "delivery_check":
        if (!r.configured) parts.push(`We haven't published a delivery-area list yet, so I can't confirm your location. Please check at checkout or call us. Orders above ${inr(r.freeDeliveryMin)} have free delivery; otherwise the fee is ${inr(r.standardFee)} unless your area has its own fee.`);
        else if (r.needsLocation) parts.push("Share your 6-digit pincode or area and I'll check whether we deliver there.");
        else if (r.pincode) parts.push(r.serviceable
          ? `Yes, we deliver to ${r.pincode}${r.area ? ` (${r.area})` : ""}.${r.minOrder ? ` Minimum order there is ${inr(r.minOrder)}.` : ""}`
          : `Sorry, ${r.pincode} isn't in our delivery list at the moment.`);
        else parts.push(r.serviceable
          ? `We deliver in ${r.areas.map((a) => `${a.area || a.city} (${a.pincode})`).join(", ")}. Share your exact pincode to confirm.`
          : `I don't see "${r.place}" in our delivery list at the moment. If you share your pincode I can double-check.`);
        break;
      case "budget_plan":
        if (r.needsBudget) parts.push("Tell me your budget and I'll suggest a combination.");
        else if (!r.lines.length) parts.push("I couldn't build a combination within that budget from the available products.");
        else parts.push(`Within ${inr(r.budget)}: ${r.lines.map((l) => `${l.qty} ${l.unit} ${l.name} (${inr(l.lineTotal)})`).join(", ")}. Total ${inr(r.total)}. ${r.note}`);
        break;
      case "order_status":
        if (r.needsOrderId) parts.push("Please share your order ID (it starts with KPK-).");
        else if (r.needsPhone) parts.push(`To check ${r.orderId}, please also tell me the phone number used for the order, or log in.`);
        else if (!r.found) parts.push("I couldn't find an order matching those details.");
        else parts.push(`Order ${r.orderId} is currently "${r.status}"${r.slot ? ` for the ${r.slot} slot` : ""}.`);
        break;
      case "store_info":
        parts.push(`Contact us on ${r.phone || "our phone line"}${r.email ? ` or ${r.email}` : ""}${r.address ? `. Store: ${r.address}` : ""}. Delivery is free above ${inr(r.freeDeliveryMin)}; below that the standard fee is ${inr(r.standardFee)}.`);
        break;
      case "cart_quote":
        if (r.empty) parts.push("Your cart is empty.");
        else if (r.problems && r.problems.length) parts.push(`Cart issues: ${r.problems.join("; ")}.`);
        else parts.push(`Your cart: ${r.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}. Subtotal ${inr(r.subtotal)}, delivery ${r.deliveryFee ? inr(r.deliveryFee) : "free"}, total ${inr(r.total)}.${r.amountToFreeDelivery ? ` Add ${inr(r.amountToFreeDelivery)} more for free delivery.` : ""}`);
        break;
      default:
        break;
    }
  }
  return { reply: parts.join(" ") || "Tell me what you're looking for, such as a fish, a budget, or your delivery pincode.", followUps: [] };
}

module.exports = { plan, compose, extract, inr };
