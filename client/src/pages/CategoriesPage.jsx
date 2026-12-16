import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { getFallbackImage } from "../data/defaultStorefront";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function CategoriesPage() {
  const { storefront } = useStore();
  const { categories, varieties } = storefront;

  useEffect(() => {
    document.title = "Seafood Categories — MarinaMarket Fish Market";
  }, []);

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [categories, varieties]);

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <h1 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
            Explore Seafood Categories
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "600px", color: "var(--text-muted)", fontSize: "0.94rem" }}>
            From tender marine steaks and jumbo tiger prawns to clean river fish, crabs, and whole squid.
          </p>
        </div>
      </section>

      <section className="screen-section" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          <div className="row row-cols-1 row-cols-lg-2 g-4" id="categoriesShowcaseGrid">
            {categories.map((c) => (
              <div key={c.id} className="col reveal-stagger">
                <article className="surface-card card-3d h-100 p-3 p-sm-4">
                  <div className="row align-items-center g-3">
                    <div className="col-12 col-sm-5">
                      <div className="category-thumb mb-0">
                        <img
                          src={resolveAssetUrl(c.image || getFallbackImage(c, "category"))}
                          alt={c.name}
                          loading="lazy"
                          onError={(e) => applyImageFallback(e, getFallbackImage(c, "category"))}
                        />
                      </div>
                    </div>
                    <div className="col-12 col-sm-7">
                      <span
                        className="badge rounded-pill mb-2"
                        style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)", fontSize: "0.74rem" }}
                      >
                        {c.count}
                      </span>
                      <h2 className="h4 fw-bold mb-1" style={{ color: "var(--obsidian)" }}>
                        {c.name}
                      </h2>
                      <p className="mb-3" style={{ fontSize: "0.88rem", color: "var(--text-muted)" }}>
                        {c.description}
                      </p>
                      <Link
                        to={`/shop?category=${encodeURIComponent(c.id)}`}
                        className="btn-primary-brand py-2 px-3"
                        style={{ fontSize: "0.82rem" }}
                      >
                        Browse {c.name} &rarr;
                      </Link>
                    </div>
                  </div>
                </article>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="screen-section varieties-section" id="varieties">
        <div className="container">
          <div className="text-center mb-4 reveal-target">
            <div className="d-flex align-items-center justify-content-center gap-3">
              <span className="section-line d-none d-sm-block" />
              <h2 className="section-title mb-0">Our Varieties</h2>
              <span className="section-line right d-none d-sm-block" />
            </div>
            <p className="mt-1 mb-0" style={{ color: "var(--text-muted)", fontSize: "0.95rem" }}>
              Discover the best seafood collection
            </p>
          </div>
          <div className="row row-cols-1 row-cols-sm-2 row-cols-md-2 row-cols-xl-4 g-3" id="catVarietiesGrid">
            {varieties.map((v) => (
              <div key={v.id} className="col reveal-stagger">
                <Link to={v.link} className="variety-card card-3d h-100 d-flex flex-column overflow-hidden">
                  <div className="variety-thumb">
                    <img
                      src={resolveAssetUrl(v.image || getFallbackImage(v, "variety"))}
                      alt={v.name}
                      loading="lazy"
                      onError={(e) => applyImageFallback(e, getFallbackImage(v, "variety"))}
                    />
                  </div>
                  <div className="p-3 bg-white d-flex align-items-center justify-content-between gap-2 mt-auto">
                    <span className="fw-bold" style={{ fontSize: "0.9rem", color: "var(--obsidian)" }}>
                      {v.name}
                    </span>
                    <span className="variety-arrow">&rarr;</span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
