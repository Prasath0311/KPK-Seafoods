import React, { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { getAuthToken } from "../api/client";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import ProductCard from "./ProductCard";

function pickRandomIds(items, count = 8) {
  const pool = items.map((p) => p.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export default function HomeCuratedSections({ products = [] }) {
  const { totalCartQty, user } = useStore();
  const isSignedIn = Boolean(user && getAuthToken());
  const selectionRef = useRef({ signature: "", ids: [] });

  const productSignature = Array.isArray(products) ? products.map((p) => p.id).join("|") : "";

  const featuredProducts = useMemo(() => {
    if (!Array.isArray(products) || !products.length) return [];
    if (selectionRef.current.signature !== productSignature) {
      selectionRef.current = {
        signature: productSignature,
        ids: pickRandomIds(products, 8)
      };
    }
    const byId = new Map(products.map((p) => [p.id, p]));
    return selectionRef.current.ids.map((id) => byId.get(id)).filter(Boolean);
  }, [products, productSignature]);

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [featuredProducts.length, productSignature]);

  if (!featuredProducts.length) return null;

  return (
    <section className="screen-section home-curated-section" id="home-collections">
      <div className="container">
        <div className="text-center mb-4 reveal-target">
          <div className="d-flex align-items-center justify-content-center gap-3">
            <span className="section-line d-none d-sm-block" />
            <h2 className="section-title mb-0">Pick Today&rsquo;s Fresh Catch</h2>
            <span className="section-line right d-none d-sm-block" />
          </div>
          <p className="mt-1 mb-0 mx-auto" style={{ color: "var(--text-muted)", fontSize: "0.94rem", maxWidth: "520px" }}>
            Freshly cleaned ocean and river seafood ready to add straight to your basket.
          </p>
        </div>

        <div className="row row-cols-2 row-cols-sm-3 row-cols-md-3 row-cols-lg-4 g-2 g-sm-3" id="homeQuickOrderGrid">
          {featuredProducts.map((p) => (
            <ProductCard key={p.id} product={p} showSuitability />
          ))}
        </div>

        <div className="d-flex flex-wrap align-items-center justify-content-center gap-3 mt-4 reveal-target">
          <Link to="/shop" className="btn btn-outline-dark rounded-pill px-4 py-2 fw-semibold" style={{ fontSize: "0.86rem" }}>
            Explore All Catch &rarr;
          </Link>
          {totalCartQty > 0 && (
            <Link
              to={isSignedIn ? "/checkout" : "/login?redirect=/checkout"}
              className="btn-primary-brand py-2 px-4"
              style={{ fontSize: "0.86rem" }}
            >
              {isSignedIn ? `Checkout Now (${totalCartQty})` : `Sign In to Checkout (${totalCartQty})`} &rarr;
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
