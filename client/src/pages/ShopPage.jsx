import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, getAuthToken } from "../api/client";
import ProductCard from "../components/ProductCard";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { formatOfferValidityLabel, getEffectivePrice, isOfferActiveNow } from "../utils/pricing";

export default function ShopPage() {
  const { storefront, user, showToast } = useStore();
  const { categories, products } = storefront;
  const [searchParams] = useSearchParams();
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

  const activeNewUserOffers = useMemo(() => {
    if (!isNewUserEligible) return [];
    return (storefront.newUserOffers || []).filter((o) => isOfferActiveNow(o));
  }, [storefront.newUserOffers, isNewUserEligible]);

  const [activeCategory, setActiveCategory] = useState(searchParams.get("category") || "all");
  const [activeVariety, setActiveVariety] = useState(searchParams.get("variety") || "all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortMode, setSortMode] = useState(searchParams.get("sort") || "popular");

  useEffect(() => {
    document.title = "Shop Fresh Seafood — MarinaMarket Fish Market";
  }, []);

  useEffect(() => {
    setActiveCategory(searchParams.get("category") || "all");
    setActiveVariety(searchParams.get("variety") || "all");
    if (searchParams.get("sort")) setSortMode(searchParams.get("sort"));
  }, [searchParams]);

  const allCats = [{ id: "all", name: "All Catch" }, ...categories];

  const q = searchTerm.trim().toLowerCase();
  const filtered = products
    .filter((p) => {
      const catMatch = activeCategory === "all" || p.category === activeCategory;
      const varMatch = activeVariety === "all" || p.variety === activeVariety;
      const txtMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q);
      return catMatch && varMatch && txtMatch;
    })
    .slice();

  if (sortMode === "price-asc") filtered.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
  else if (sortMode === "price-desc") filtered.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
  else if (sortMode === "rating") filtered.sort((a, b) => b.rating - a.rating);
  else filtered.sort((a, b) => (b.mostSold ? 1 : 0) - (a.mostSold ? 1 : 0));

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [activeCategory, activeVariety, searchTerm, sortMode, products.length]);

  const handleReset = () => {
    setActiveCategory("all");
    setActiveVariety("all");
    setSearchTerm("");
  };

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <h1 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
            Fresh Catch Market
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "600px", color: "var(--text-muted)", fontSize: "0.94rem" }}>
            Handpicked ocean and river seafood cleaned hygienically, packed on ice, and delivered fast to your kitchen.
          </p>
        </div>
      </section>

      <section className="screen-section" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3 reveal-target">
            <div className="d-flex flex-wrap gap-2" id="categoryFilterPills">
              {allCats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`filter-pill${activeCategory === c.id ? " active" : ""}`}
                  onClick={() => {
                    setActiveCategory(c.id);
                    setActiveVariety("all");
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2">
              <input
                type="text"
                id="shopSearchInput"
                className="form-control form-control-sm rounded-pill px-3"
                style={{ width: "190px", height: "38px" }}
                placeholder="Filter by fish name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <select
                id="shopSortSelect"
                className="form-select form-select-sm rounded-pill px-3"
                style={{ width: "185px", height: "38px" }}
                aria-label="Sort products"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
              >
                <option value="popular">Sort: Most Popular</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Highest Rated</option>
              </select>
            </div>
          </div>

          {activeNewUserOffers.length > 0 && (
            <div
              className="p-3 rounded-4 border mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
              style={{
                background: "linear-gradient(135deg, #fffaf0 0%, #fff1f2 100%)",
                borderColor: "rgba(212, 164, 72, 0.55)"
              }}
            >
              {activeNewUserOffers.slice(0, 1).map((o) => (
                <React.Fragment key={o.id || o.code}>
                  <div>
                    <span className="badge rounded-pill text-bg-danger me-2">
                      NEW USER &bull; {o.discountPercent}% OFF
                    </span>
                    <strong className="small text-dark">{o.title}</strong>{" "}
                    <span className="small text-muted">
                      &bull; Use code <strong>{o.code}</strong> ({formatOfferValidityLabel(o)})
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold"
                    onClick={() => {
                      if (navigator.clipboard) navigator.clipboard.writeText(o.code).catch(() => {});
                      showToast(`Copied ${o.code} (${o.discountPercent}% OFF) — apply at checkout!`);
                    }}
                  >
                    Copy {o.code}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="small mb-3" style={{ color: "var(--text-muted)" }} id="shopResultsCount">
            Showing {filtered.length} fresh seafood {filtered.length === 1 ? "item" : "items"}
          </div>

          <div className="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-xl-4 g-3 g-lg-4" id="shopProductsGrid">
            {!filtered.length ? (
              <div className="col-12">
                <div className="surface-card p-5 text-center">
                  No seafood matched your filter.{" "}
                  <button
                    type="button"
                    className="btn-primary-brand ms-2 py-2 px-3"
                    id="resetShopFilters"
                    onClick={handleReset}
                  >
                    Reset Filters
                  </button>
                </div>
              </div>
            ) : (
              filtered.map((p) => <ProductCard key={p.id} product={p} />)
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
