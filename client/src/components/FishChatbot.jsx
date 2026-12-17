import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";
import { getVisitorId } from "../utils/tracker";

const CHAT_STORAGE_KEY = "MarinaMarket_chat_history_v1";

const DEFAULT_MESSAGES = [
  {
    sender: "bot",
    text: "Hi! I'm Finley, your seafood assistant. Ask me about live catches, offers, cuts, recipes, delivery pincodes, or tracking your order."
  }
];

function loadChatHistory() {
  try {
    const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) { }
  return [...DEFAULT_MESSAGES];
}

function FishMascotSvg({ idPrefix }) {
  return (
    <svg className="fish-mascot-svg" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id={`${idPrefix}BodyGrad`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#F87171" />
          <stop offset="55%" stopColor="#B91C1C" />
          <stop offset="100%" stopColor="#6E1010" />
        </radialGradient>
        <linearGradient id={`${idPrefix}BellyGrad`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF5DE" />
          <stop offset="100%" stopColor="#F0C975" />
        </linearGradient>
        <linearGradient id={`${idPrefix}FinGrad`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F0C975" />
          <stop offset="100%" stopColor="#B7791F" />
        </linearGradient>
      </defs>
      <g className="fish-tail">
        <path
          d="M74 52 C88 38, 96 42, 92 53 C96 64, 88 68, 74 54 Z"
          fill={`url(#${idPrefix}FinGrad)`}
          stroke="#18120B"
          strokeWidth="1.5"
        />
      </g>
      <path
        d="M35 23 C42 9, 58 10, 62 24 C53 23, 44 23, 35 23 Z"
        fill={`url(#${idPrefix}FinGrad)`}
        stroke="#18120B"
        strokeWidth="1.5"
      />
      <ellipse
        cx="47"
        cy="52"
        rx="31"
        ry="27"
        fill={`url(#${idPrefix}BodyGrad)`}
        stroke="#18120B"
        strokeWidth="1.6"
      />
      <path
        d="M22 57 C28 73, 56 76, 67 61 C56 67, 34 66, 22 57 Z"
        fill={`url(#${idPrefix}BellyGrad)`}
        opacity="0.95"
      />
      <path d="M56 54 C67 51, 71 60, 62 65 C57 65, 54 60, 56 54 Z" fill="#E5B95C" stroke="#18120B" strokeWidth="1.3" />
      <ellipse cx="38" cy="33" rx="12" ry="4.5" transform="rotate(-14 38 33)" fill="#FFFFFF" opacity="0.32" />
      <g>
        <ellipse cx="31" cy="45" rx="7.2" ry="8.4" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.4" />
        <circle cx="30" cy="45.5" r="4.5" fill="#0B0E12" />
        <circle cx="28.6" cy="43.5" r="1.7" fill="#FFFFFF" />
        <circle cx="31.8" cy="47.2" r="0.8" fill="#FFFFFF" />
        <rect className="fish-eyelid" x="23.5" y="36.2" width="15" height="17.5" rx="7.5" fill="#B91C1C" />
      </g>
      <g>
        <ellipse cx="49" cy="45" rx="7.2" ry="8.4" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.4" />
        <circle cx="48" cy="45.5" r="4.5" fill="#0B0E12" />
        <circle cx="46.6" cy="43.5" r="1.7" fill="#FFFFFF" />
        <circle cx="49.8" cy="47.2" r="0.8" fill="#FFFFFF" />
        <rect className="fish-eyelid" x="41.5" y="36.2" width="15" height="17.5" rx="7.5" fill="#B91C1C" />
      </g>
      <ellipse cx="22" cy="53" rx="3.4" ry="2" fill="#F0C975" opacity="0.8" />
      <ellipse cx="56" cy="53" rx="3.4" ry="2" fill="#F0C975" opacity="0.8" />
      <path d="M31 57 Q40 66 48 57 Z" fill="#18120B" stroke="#18120B" strokeWidth="1" />
      <path d="M35 60 Q40 63.5 44.5 60 C43 62.5 37 62.5 35 60 Z" fill="#F87171" />
    </svg>
  );
}

export default function FishChatbot() {
  const { storefront, cart, user, addToCart } = useStore();
  const { brand } = storefront;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(loadChatHistory);
  const [inputVal, setInputVal] = useState("");
  const [sending, setSending] = useState(false);
  const [aiPowered, setAiPowered] = useState(false);
  const msgEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api
      .getChatStatus()
      .then((s) => {
        if (s && typeof s.aiEnabled === "boolean") setAiPowered(s.aiEnabled);
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-24)));
    } catch (_) { }
    if (msgEndRef.current) {
      msgEndRef.current.scrollTop = msgEndRef.current.scrollHeight;
    }
  }, [messages, sending]);

  useEffect(() => {
    if (open) {
      if (msgEndRef.current) msgEndRef.current.scrollTop = msgEndRef.current.scrollHeight;
      setTimeout(() => inputRef.current && inputRef.current.focus(), 120);
    }
  }, [open]);

  const sendUserMessage = async (text) => {
    const clean = text.trim();
    if (!clean || sending) return;

    const recentHistory = messages
      .slice(-8)
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .map((m) => ({
        role: m.sender === "bot" ? "assistant" : "user",
        text: m.text
      }));

    setMessages((prev) => [...prev, { sender: "user", text: clean }]);
    setSending(true);

    try {
      const res = await api.sendChatMessage({
        message: clean,
        history: recentHistory,
        cart: cart.map((i) => ({ id: i.id, qty: i.qty })),
        pincode: (user && user.pincode) || "",
        visitorId: getVisitorId()
      });

      if (res && typeof res.aiPowered === "boolean") {
        setAiPowered(res.aiPowered);
      }

      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: (res && res.reply) || "Please explore our live catch on the Shop page.",
          products: Array.isArray(res && res.products) ? res.products : [],
          followUps: Array.isArray(res && res.followUps) ? res.followUps : []
        }
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: (err && err.message) || "Sorry, I couldn't reach the server right now. Please try again in a moment."
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (sending) return;
    const val = inputVal;
    setInputVal("");
    sendUserMessage(val);
  };

  const handleResetChat = () => {
    if (sending) return;
    const fresh = [...DEFAULT_MESSAGES];
    setMessages(fresh);
    try {
      sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(fresh));
    } catch (_) { }
  };

  const freeMin = Number((brand && brand.freeDeliveryMin) || 499);

  return (
    <>
      <div id="MarinaMarket-floating-dock" className="floating-support-dock">
        <a
          className="whatsapp-fab"
          href={`https://wa.me/${brand.whatsappNumber || "918925189720"}?text=Hello%20MarinaMarket%20Fish%20Market!%20I%20would%20like%20to%20order%20fresh%20seafood.`}
          target="_blank"
          rel="noopener noreferrer"
          title="Chat on WhatsApp"
          aria-label="Chat on WhatsApp"
        >
          <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.93.56 3.82 1.62 5.44L2 22l4.8-1.69a9.87 9.87 0 0 0 5.24 1.5h.01c5.45 0 9.9-4.45 9.9-9.91S17.5 2 12.04 2zm5.77 14.07c-.24.68-1.42 1.3-1.97 1.38-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.68-.62-2.96-1.28-4.9-4.27-5.05-4.47-.15-.2-1.2-1.6-1.2-3.06 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.28 1.67 2.08 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.73-.16 1.41z" />
          </svg>
        </a>

        <button
          type="button"
          className="fish-bot-launcher"
          id="fishBotToggle"
          aria-label="Open MarinaMarket Fish Chatbot"
          onClick={() => setOpen((v) => !v)}
        >
          <div className="fish-speech-bubble">
            <div>
              <span className="bubble-status-dot" />
              Need help?
            </div>
            <div>Chat with us!</div>
          </div>
          <div className="fish-mascot-wrap">
            <FishMascotSvg idPrefix="botDock" />
          </div>
        </button>
      </div>

      <aside
        id="fishChatWindow"
        className={`fish-chat-window${open ? " open" : ""}`}
        aria-label="MarinaMarket Fish Assistant Chat"
      >
        <div className="fish-chat-header d-flex align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center p-1"
              style={{ width: "36px", height: "36px", background: "rgba(255,255,255,0.14)" }}
            >
              <FishMascotSvg idPrefix="botHdr" />
            </div>
            <div>
              <h6 className="mb-0 fw-bold" style={{ color: "var(--gold-bright)", fontSize: "0.9rem" }}>
                Finley &bull; Seafood AI
              </h6>
              <span style={{ fontSize: "0.7rem", color: "#f5e6c8" }}>
                <span className="bubble-status-dot" />
                {aiPowered ? "Powered by Gemini AI" : "Online • Live Store Guide"}
              </span>
            </div>
          </div>
          <div className="d-flex align-items-center gap-1">
            <button
              type="button"
              className="btn btn-sm rounded-pill text-white border-0 px-2"
              style={{ height: "26px", fontSize: "0.68rem", background: "rgba(255,255,255,0.14)" }}
              title="Reset chat"
              aria-label="Reset chat"
              onClick={handleResetChat}
            >
              New
            </button>
            <button
              type="button"
              className="btn btn-sm rounded-circle text-white border-0"
              style={{ width: "28px", height: "28px", background: "rgba(255,255,255,0.18)" }}
              id="fishChatClose"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              &times;
            </button>
          </div>
        </div>

        <div className="fish-chat-messages" id="fishChatMessages" ref={msgEndRef}>
          {messages.map((m, i) => (
            <React.Fragment key={i}>
              <div className={`chat-msg ${m.sender === "user" ? "user" : "bot"}`}>
                {m.text}
              </div>

              {m.sender === "bot" && Array.isArray(m.products) && m.products.length > 0 && (
                <div className="d-flex flex-column gap-1" style={{ maxWidth: "92%" }}>
                  {m.products.map((prod) => {
                    const effective = getEffectivePrice(prod);
                    const onOffer = hasProductOffer(prod);
                    return (
                      <div key={prod.id} className="chat-prod-card">
                        <Link
                          to={`/product?id=${encodeURIComponent(prod.id)}`}
                          onClick={() => setOpen(false)}
                          className="d-flex align-items-center gap-2 text-decoration-none flex-grow-1 min-w-0"
                        >
                          <img
                            src={resolveAssetUrl(prod.image)}
                            alt={prod.name}
                            style={{ width: "38px", height: "30px", objectFit: "contain", flexShrink: 0 }}
                          />
                          <div className="min-w-0">
                            <div className="fw-bold text-truncate" style={{ fontSize: "0.78rem", color: "var(--obsidian)" }}>
                              {prod.name}
                            </div>
                            <div style={{ fontSize: "0.72rem", color: "var(--crimson-dark)" }}>
                              <strong>₹{effective}</strong>/{prod.unit || "kg"}
                              {onOffer && (
                                <span className="ms-1 badge bg-danger-subtle text-danger" style={{ fontSize: "0.6rem" }}>
                                  {prod.offerPercent}% OFF
                                </span>
                              )}
                            </div>
                          </div>
                        </Link>
                        {prod.available !== false && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger rounded-pill px-2 py-0 flex-shrink-0"
                            style={{ fontSize: "0.7rem", background: "var(--crimson)", borderColor: "var(--crimson)" }}
                            onClick={(e) => addToCart(prod.id, e.currentTarget, 1)}
                          >
                            + Add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {m.sender === "bot" &&
                i === messages.length - 1 &&
                Array.isArray(m.followUps) &&
                m.followUps.length > 0 &&
                !sending && (
                  <div className="d-flex flex-wrap gap-1" style={{ maxWidth: "94%" }}>
                    {m.followUps.map((fq, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="quick-chip chat-followup-chip"
                        onClick={() => sendUserMessage(fq)}
                      >
                        {fq}
                      </button>
                    ))}
                  </div>
                )}
            </React.Fragment>
          ))}

          {sending && (
            <div className="chat-msg bot chat-typing-dots" aria-live="polite">
              <span>Finley is thinking</span>
              <span className="dot" />
              <span className="dot" />
              <span className="dot" />
            </div>
          )}
        </div>

        <div className="p-2 bg-white border-top d-flex flex-wrap gap-1">
          <button
            type="button"
            className="quick-chip"
            disabled={sending}
            onClick={() => sendUserMessage("What are your best sellers today?")}
          >
            Best Sellers
          </button>
          <button
            type="button"
            className="quick-chip"
            disabled={sending}
            onClick={() => sendUserMessage("Are there any product offers right now?")}
          >
            Today&apos;s Offers
          </button>
          <button
            type="button"
            className="quick-chip"
            disabled={sending}
            onClick={() => sendUserMessage(`Tell me about free delivery above ₹${freeMin}`)}
          >
            Free Delivery
          </button>
          <button
            type="button"
            className="quick-chip"
            disabled={sending}
            onClick={() => sendUserMessage("Which fish is best for curry and tawa fry?")}
          >
            Cooking Tips
          </button>
        </div>

        <form className="p-2 bg-white border-top d-flex align-items-center gap-2" id="fishChatForm" onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            type="text"
            id="fishChatInput"
            className="form-control form-control-sm rounded-pill"
            placeholder={sending ? "Waiting for reply..." : "Ask anything about fresh seafood..."}
            autoComplete="off"
            value={inputVal}
            disabled={sending}
            onChange={(e) => setInputVal(e.target.value)}
          />
          <button
            type="submit"
            disabled={sending || !inputVal.trim()}
            className="btn btn-sm rounded-circle text-white d-inline-flex align-items-center justify-content-center flex-shrink-0"
            style={{ width: "34px", height: "34px", background: "var(--crimson)" }}
            aria-label="Send message"
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </form>
      </aside>
    </>
  );
}
