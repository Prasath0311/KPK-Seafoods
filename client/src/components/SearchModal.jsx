import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

export default function SearchModal() {
  const { storefront, isSearchOpen, setIsSearchOpen, addToCart } = useStore();
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (isSearchOpen) {
      setTimeout(() => inputRef.current && inputRef.current.focus(), 120);
    } else {
      setQuery("");
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") setIsSearchOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isSearchOpen, setIsSearchOpen]);

  if (!isSearchOpen) return null;

  const q = query.trim().toLowerCase();
  const matches = storefront.products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q) ||
      (p.category || "").includes(q)
  );

  const close = () => setIsSearchOpen(false);

  return (
    <>
      <div
        className="modal fade show d-block"
        tabIndex="-1"
        id="oceanfreshSearchModal"
        aria-label="Search Seafood"
        role="dialog"
        aria-modal="true"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content rounded-4 border-0 shadow-lg p-3">
            <div className="d-flex align-items-center gap-2 mb-3">
              <input
                ref={inputRef}
                type="text"
                id="globalSearchInput"
                className="form-control rounded-pill"
                placeholder="Search King Fish, Prawns, Salmon, Crabs..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="button" className="btn-close" aria-label="Close Search" onClick={close} />
            </div>

            <div
              id="globalSearchResults"
              className="d-flex flex-column gap-2"
              style={{ maxHeight: "310px", overflowY: "auto" }}
            >
              {!matches.length ? (
                <p className="text-center py-3 mb-0" style={{ color: "var(--text-muted)" }}>
                  No seafood found matching &ldquo;{query}&rdquo;.
                </p>
              ) : (
                matches.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className="d-flex align-items-center justify-content-between gap-2 p-2 rounded-3 border bg-light"
                  >
                    <Link
                      to={`/product?id=${encodeURIComponent(p.id)}`}
                      onClick={close}
                      className="d-flex align-items-center gap-2 text-decoration-none"
                    >
                      <img
                        src={resolveAssetUrl(p.image)}
                        alt={p.name}
                        style={{ width: "54px", height: "42px", objectFit: "contain", mixBlendMode: "multiply" }}
                      />
                      <div>
                        <div className="fw-semibold" style={{ fontSize: "0.9rem", color: "var(--obsidian)" }}>
                          {p.name}
                        </div>
                        <small style={{ color: "var(--text-muted)" }}>
                          ₹{getEffectivePrice(p)}{" "}
                          {hasProductOffer(p) && (
                            <span className="text-decoration-line-through me-1">₹{p.price}</span>
                          )}
                          / {p.unit} • ★ {p.rating}
                        </small>
                      </div>
                    </Link>
                    <button
                      type="button"
                      className="btn-primary-brand py-1 px-3"
                      style={{ fontSize: "0.78rem" }}
                      onClick={(e) => addToCart(p.id, e.currentTarget, 1)}
                    >
                      Add +
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show" onClick={close} />
    </>
  );
}
