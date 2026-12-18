import React, { useEffect } from "react";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";

function formatWhatsappDisplay(rawDigits) {
  const digits = String(rawDigits || "918925189720").replace(/\D+/g, "") || "918925189720";
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `+${digits}`;
}

function getNormalizedWhatsappDigits(brand) {
  const digits = String((brand && brand.whatsappNumber) || "").replace(/\D+/g, "");
  if (!digits) return "918925189720";
  return digits.length === 10 ? `91${digits}` : digits;
}

/**
 * Wraps any WhatsApp CTA link so clicking it displays a Bootstrap confirmation
 * modal before navigating outside the site to WhatsApp.
 */
export function WhatsAppLink({
  text = "Hello MarinaMarket Fish Market!",
  contextLabel = "Chat on WhatsApp",
  className = "",
  style,
  title,
  ariaLabel,
  onClick,
  children
}) {
  const { storefront, openWhatsAppConfirm } = useStore();
  const waDigits = getNormalizedWhatsappDigits(storefront && storefront.brand);
  const href = `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;

  const handleClick = (e) => {
    if (onClick) onClick(e);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openWhatsAppConfirm({
      url: href,
      label: contextLabel,
      number: waDigits,
      message: text
    });
  };

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={style}
      title={title}
      aria-label={ariaLabel}
      onClick={handleClick}
    >
      {children}
    </a>
  );
}

/**
 * Bootstrap 5 confirmation modal styled with MarinaMarket coastal crimson/gold
 * and WhatsApp emerald accents before navigating out to WhatsApp.
 */
export function WhatsAppConfirmModal() {
  const { storefront, whatsappPrompt, closeWhatsAppConfirm } = useStore();
  const brand = (storefront && storefront.brand) || {};
  const brandName = brand.name || "MarinaMarket";
  const logoSrc = resolveAssetUrl(brand.logo || "/assets/images/kpk-logo.webp");

  useEffect(() => {
    if (!whatsappPrompt) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeWhatsAppConfirm();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [whatsappPrompt, closeWhatsAppConfirm]);

  if (!whatsappPrompt) return null;

  const handleContinue = () => {
    const targetUrl = whatsappPrompt.url;
    closeWhatsAppConfirm();
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <div
        className="modal fade show d-block wa-confirm-modal"
        tabIndex="-1"
        role="dialog"
        aria-modal="true"
        aria-labelledby="waConfirmTitle"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeWhatsAppConfirm();
        }}
      >
        <div className="modal-dialog modal-dialog-centered mx-auto wa-confirm-dialog">
          <div className="modal-content wa-confirm-card border-0 rounded-4 overflow-hidden shadow-lg">
            {/* Bootstrap Modal Header: Coastal Obsidian/Crimson -> WhatsApp Emerald */}
            <div className="modal-header wa-confirm-banner border-0 text-white px-3 py-2 px-lg-4 py-lg-3">
              <div className="d-flex align-items-center gap-2 gap-lg-3">
                <div className="d-flex align-items-center gap-1 gap-lg-2">
                  <span className="wa-confirm-avatar bg-white p-1 rounded-3 d-inline-flex align-items-center justify-content-center">
                    <img src={logoSrc} alt={brandName} className="w-100 h-100 object-fit-contain" />
                  </span>
                  <span className="small fw-bold text-warning" aria-hidden="true">&rarr;</span>
                  <span
                    className="wa-confirm-avatar wa-confirm-avatar-green rounded-3 d-inline-flex align-items-center justify-content-center text-white"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.93.56 3.82 1.62 5.44L2 22l4.8-1.69a9.87 9.87 0 0 0 5.24 1.5h.01c5.45 0 9.9-4.45 9.9-9.91S17.5 2 12.04 2zm5.77 14.07c-.24.68-1.42 1.3-1.97 1.38-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.68-.62-2.96-1.28-4.9-4.27-5.05-4.47-.15-.2-1.2-1.6-1.2-3.06 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.28 1.67 2.08 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.73-.16 1.41z" />
                    </svg>
                  </span>
                </div>
                <div>
                  <h5 id="waConfirmTitle" className="modal-title fw-bold mb-0 wa-confirm-heading">
                    Opening WhatsApp
                  </h5>
                  <small className="text-white-50 d-block wa-confirm-subtext">
                    Leaving {brandName} to an external app
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="btn-close btn-close-white"
                aria-label="Close"
                onClick={closeWhatsAppConfirm}
              />
            </div>

            {/* Bootstrap Modal Body */}
            <div className="modal-body p-3 p-lg-4" style={{ background: "var(--cream-bg, #fcf8f2)" }}>
              <p className="mb-2 mb-lg-3 wa-confirm-copy">
                This action will navigate outside <strong>{brandName}</strong> to open the{" "}
                <strong className="text-success">WhatsApp</strong> app so you can chat directly with our seafood desk.
              </p>

              <div className="card border-0 shadow-sm rounded-3 overflow-hidden wa-confirm-preview">
                <div className="card-body p-2 p-sm-3">
                  <div className="d-flex align-items-start justify-content-between flex-wrap gap-1 gap-lg-2">
                    <div>
                      <div className="d-flex align-items-center gap-1 gap-lg-2">
                        <span className="fw-bold wa-confirm-support-name">
                          {brandName} Support
                        </span>
                        <span className="badge rounded-pill text-bg-success" style={{ fontSize: "0.6rem" }}>
                          WhatsApp
                        </span>
                      </div>
                      <div className="fw-bold wa-confirm-phone-text mt-1">
                        {formatWhatsappDisplay(whatsappPrompt.number)}
                      </div>
                    </div>
                    {whatsappPrompt.label && (
                      <span className="badge rounded-pill wa-confirm-topic-badge">{whatsappPrompt.label}</span>
                    )}
                  </div>

                  {whatsappPrompt.message && (
                    <div className="mt-2 p-2 rounded-3 wa-confirm-bubble">
                      <span className="d-block fw-bold text-uppercase mb-1" style={{ fontSize: "0.6rem", color: "#15803d" }}>
                        Message Preview
                      </span>
                      <div className="wa-confirm-bubble-text">{whatsappPrompt.message}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bootstrap Modal Footer */}
            <div
              className="modal-footer border-0 px-3 pb-3 pt-0 px-lg-4 pb-lg-4 d-flex justify-content-end gap-2"
              style={{ background: "var(--cream-bg, #fcf8f2)" }}
            >
              <button
                type="button"
                className="btn btn-outline-secondary rounded-pill px-3 px-lg-4 fw-semibold wa-confirm-btn"
                onClick={closeWhatsAppConfirm}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-success btn-whatsapp border-0 rounded-pill px-3 px-lg-4 py-2 fw-semibold d-inline-flex align-items-center gap-2 wa-confirm-btn"
                onClick={handleContinue}
                autoFocus
              >
                <span>Continue to WhatsApp</span>
                <span aria-hidden="true">&rarr;</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show wa-confirm-backdrop" />
    </>
  );
}
