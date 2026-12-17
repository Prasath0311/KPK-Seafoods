import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, getAuthToken } from "../api/client";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import {
  formatOfferValidityLabel,
  getEffectivePrice,
  hasProductOffer,
  isOfferActiveNow
} from "../utils/pricing";

export default function HomeOfferPopover() {
  const { storefront, user, addToCart, showToast } = useStore();
  const products = storefront.products || [];
  const storefrontNewUserOffers = storefront.newUserOffers || [];

  const [isNewUserEligible, setIsNewUserEligible] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!user || !getAuthToken()) {
      setIsNewUserEligible(true);
      return undefined;
    }
    api
      .getNewUserOffers()
      .then((res) => {
        if (!cancelled) setIsNewUserEligible(Boolean(res && res.eligible !== false));
      })
      .catch(() => {
        if (!cancelled) setIsNewUserEligible(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const offerProducts = useMemo(
    () =>
      products
        .filter((p) => hasProductOffer(p))
        .slice()
        .sort((a, b) => Number(b.offerPercent || 0) - Number(a.offerPercent || 0)),
    [products]
  );

  const validNewUserOffers = useMemo(() => {
    if (!isNewUserEligible) return [];
    return storefrontNewUserOffers.filter((o) => isOfferActiveNow(o));
  }, [storefrontNewUserOffers, isNewUserEligible]);

  const signature = useMemo(() => {
    const prodSig = offerProducts.map((p) => `${p.id}:${p.offerPercent}`).join("|");
    const newSig = validNewUserOffers.map((o) => `${o.code}:${o.discountPercent}:${o.validUntil || "any"}`).join("|");
    return `${prodSig}__${newSig}`;
  }, [offerProducts, validNewUserOffers]);

  const [open, setOpen] = useState(false);
  const [dismissedSig, setDismissedSig] = useState("");

  const hasAnyOffer = offerProducts.length > 0 || validNewUserOffers.length > 0;

  useEffect(() => {
    if (!hasAnyOffer || !signature) {
      setOpen(false);
      return undefined;
    }
    if (dismissedSig === signature) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setOpen(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [hasAnyOffer, signature, dismissedSig]);

  if (!hasAnyOffer) return null;

  const dismiss = () => {
    setOpen(false);
    setDismissedSig(signature);
  };

  const maxPct = Math.max(
    0,
    ...offerProducts.map((p) => Number(p.offerPercent) || 0),
    ...validNewUserOffers.map((o) => Number(o.discountPercent) || 0)
  );
  const totalDealsCount = offerProducts.length + validNewUserOffers.length;

  return (
    <>
      {open && (
        <div
          className="kpk-offer-popover-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kpkOfferPopoverTitle"
          onClick={dismiss}
        >
          <div className="kpk-offer-popover-card" onClick={(e) => e.stopPropagation()}>
            <div className="kpk-offer-popover-head">
              <div>
                <span className="kpk-offer-eyebrow">
                  {validNewUserOffers.length && !offerProducts.length
                    ? "New User Exclusive Welcome Deal"
                    : "Limited Time Fresh Catch Deals"}
                </span>
                <h3
                  className="h4 fw-bold mb-0 text-white"
                  id="kpkOfferPopoverTitle"
                  style={{ fontFamily: "'Playfair Display', serif" }}
                >
                  Up to {maxPct}% OFF Today
                </h3>
              </div>
              <button
                type="button"
                className="kpk-offer-close"
                aria-label="Close offers popover"
                onClick={dismiss}
              >
                &times;
              </button>
            </div>

            <div className="kpk-offer-popover-body">
              {/* Valid New User Offers (Only shown up to expiry date or Valid Anytime) */}
              {validNewUserOffers.map((o) => (
                <div
                  key={o.id || o.code}
                  className="p-3 rounded-4 border"
                  style={{
                    background: "linear-gradient(135deg, #fffaf0 0%, #fff1f2 100%)",
                    borderColor: "rgba(212, 164, 72, 0.65)"
                  }}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                    <span className="badge rounded-pill text-bg-danger">
                      NEW USER &bull; {o.discountPercent}% OFF
                    </span>
                    <span className="badge rounded-pill bg-white text-dark border" style={{ fontSize: "0.68rem" }}>
                      {formatOfferValidityLabel(o)}
                    </span>
                  </div>
                  <div className="fw-bold text-dark" style={{ fontSize: "0.95rem" }}>
                    {o.title || `Flat ${o.discountPercent}% OFF Your First Order`}
                  </div>
                  <div className="d-flex align-items-center justify-content-between gap-2 mt-2">
                    <span
                      className="px-2 py-1 rounded-2 fw-bold small"
                      style={{ background: "#11151d", color: "var(--gold-bright)", letterSpacing: "0.06em" }}
                    >
                      CODE: {o.code}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-dark rounded-pill px-3 fw-semibold"
                      style={{ fontSize: "0.75rem" }}
                      onClick={() => {
                        if (navigator.clipboard) navigator.clipboard.writeText(o.code).catch(() => {});
                        showToast(`Copied new user code ${o.code} (${o.discountPercent}% OFF) — apply at checkout!`);
                      }}
                    >
                      Copy Code
                    </button>
                  </div>
                </div>
              ))}

              {/* Discounted Product Offers */}
              {offerProducts.slice(0, 5).map((p) => {
                const effective = getEffectivePrice(p);
                return (
                  <div key={p.id} className="kpk-offer-item">
                    <Link
                      to={`/product?id=${encodeURIComponent(p.id)}`}
                      onClick={dismiss}
                      className="d-flex align-items-center gap-2 text-decoration-none flex-grow-1 min-w-0"
                    >
                      <img
                        src={resolveAssetUrl(p.image)}
                        alt={p.name}
                        className="kpk-offer-thumb"
                      />
                      <div className="min-w-0">
                        <div className="d-flex align-items-center gap-1 flex-wrap">
                          <span className="kpk-offer-pct-pill">{p.offerPercent}% OFF</span>
                          <span className="fw-bold text-truncate" style={{ color: "var(--obsidian)", fontSize: "0.9rem" }}>
                            {p.name}
                          </span>
                        </div>
                        <div className="d-flex align-items-baseline gap-2 mt-1">
                          <strong style={{ color: "var(--crimson-dark)", fontSize: "0.95rem" }}>
                            ₹{effective}
                          </strong>
                          <span className="text-decoration-line-through small" style={{ color: "var(--text-muted)" }}>
                            ₹{p.price}
                          </span>
                          <span className="small" style={{ color: "var(--text-muted)" }}>
                            / {p.unit}
                          </span>
                        </div>
                      </div>
                    </Link>

                    <div className="d-flex align-items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        className="btn btn-sm btn-danger rounded-pill px-3 fw-semibold"
                        style={{ background: "var(--crimson)", borderColor: "var(--crimson)", fontSize: "0.75rem" }}
                        onClick={(e) => addToCart(p.id, e.currentTarget, 1)}
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="kpk-offer-popover-foot">
              <Link
                to="/shop"
                onClick={dismiss}
                className="btn-primary-brand flex-grow-1 justify-content-center py-2"
                style={{ fontSize: "0.86rem" }}
              >
                Shop All Offers ({totalDealsCount}) &rarr;
              </Link>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3 fw-semibold"
                onClick={dismiss}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {!open && (
        <button
          type="button"
          className="kpk-offer-reopen-pill"
          onClick={() => setOpen(true)}
          aria-label={`View ${totalDealsCount} active offers`}
        >
          <span className="badge rounded-pill bg-warning text-dark">{maxPct}% OFF</span>
          <span>
            {totalDealsCount} Special {totalDealsCount === 1 ? "Offer" : "Offers"}
          </span>
        </button>
      )}
    </>
  );
}
