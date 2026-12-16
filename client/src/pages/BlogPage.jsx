import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { getFallbackImage } from "../data/defaultStorefront";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function BlogPage() {
  const { storefront } = useStore();
  const { blogPosts } = storefront;

  const [activeCat, setActiveCat] = useState("All");
  const [selectedPost, setSelectedPost] = useState(null);

  useEffect(() => {
    document.title = "Seafood Blog & Recipes — MarinaMarket / K.P.K Sea Foods";
  }, []);

  const cats = ["All", ...Array.from(new Set(blogPosts.map((b) => b.category)))];
  const list = activeCat === "All" ? blogPosts : blogPosts.filter((b) => b.category === activeCat);

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [activeCat, blogPosts.length]);

  useEffect(() => {
    if (!selectedPost) return;
    const onKey = (e) => {
      if (e.key === "Escape") setSelectedPost(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedPost]);

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <div className="hero-ornament mb-2 justify-content-center">
            <span
              className="small fw-semibold text-uppercase"
              style={{ letterSpacing: "0.14em", color: "var(--crimson)" }}
            >
              Coastal Journal
            </span>
          </div>
          <h1 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
            Seafood Stories, Guides &amp; Recipes
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "600px", color: "var(--text-muted)", fontSize: "0.94rem" }}>
            Freshness checklists, Chennai kitchen recipes, and nutrition tips from our fishmongers.
          </p>
        </div>
      </section>

      <section className="screen-section" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          <div className="d-flex flex-wrap justify-content-center gap-2 mb-4 reveal-target" id="blogFilterPills">
            {cats.map((c) => (
              <button
                key={c}
                type="button"
                className={`filter-pill${activeCat === c ? " active" : ""}`}
                onClick={() => setActiveCat(c)}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="row row-cols-1 row-cols-md-2 g-4" id="blogPostsGrid">
            {list.map((b) => (
              <div key={b.id} className="col reveal-stagger">
                <article className="surface-card card-3d h-100 p-3 p-sm-4 d-flex flex-column">
                  <div className="product-thumb mb-3" style={{ height: "210px" }}>
                    <img
                      src={resolveAssetUrl(b.image || getFallbackImage(b, "blog"))}
                      alt={b.title}
                      loading="lazy"
                      onError={(e) => applyImageFallback(e, getFallbackImage(b, "blog"))}
                    />
                  </div>
                  <div className="d-flex align-items-center justify-content-between small mb-2">
                    <span
                      className="badge rounded-pill"
                      style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}
                    >
                      {b.category}
                    </span>
                    <span style={{ color: "var(--text-muted)" }}>
                      {b.date} &bull; {b.readTime}
                    </span>
                  </div>
                  <h2 className="h5 fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                    {b.title}
                  </h2>
                  <p className="small mb-3 flex-grow-1" style={{ color: "var(--text-muted)" }}>
                    {b.excerpt}
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn-primary-brand py-2 px-3"
                      style={{ fontSize: "0.82rem" }}
                      onClick={() => setSelectedPost(b)}
                    >
                      Read Article &rarr;
                    </button>
                  </div>
                </article>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Blog Article Reader Modal */}
      {selectedPost && (
        <>
          <div
            className="modal fade show d-block"
            id="blogArticleModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedPost(null);
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-lg">
              <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
                <div className="modal-header border-0 pb-0">
                  <span
                    className="badge rounded-pill px-3 py-1"
                    id="modalPostCat"
                    style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)" }}
                  >
                    {selectedPost.category}
                  </span>
                  <button
                    type="button"
                    className="btn-close"
                    aria-label="Close"
                    onClick={() => setSelectedPost(null)}
                  />
                </div>
                <div className="modal-body p-4">
                  <img
                    id="modalPostImg"
                    src={resolveAssetUrl(selectedPost.image || getFallbackImage(selectedPost, "blog"))}
                    alt={selectedPost.title}
                    className="img-fluid rounded-4 mb-3 w-100"
                    style={{ maxHeight: "280px", objectFit: "contain", background: "var(--cream-card)" }}
                    onError={(e) => applyImageFallback(e, getFallbackImage(selectedPost, "blog"))}
                  />
                  <h3 className="fw-bold mb-2" id="modalPostTitle" style={{ color: "var(--obsidian)" }}>
                    {selectedPost.title}
                  </h3>
                  <div className="small mb-3" id="modalPostMeta" style={{ color: "var(--text-muted)" }}>
                    {selectedPost.date} • {selectedPost.readTime}
                  </div>
                  <p className="mb-4" id="modalPostBody" style={{ lineHeight: 1.7, color: "var(--text-dark)" }}>
                    {selectedPost.body}
                  </p>
                  <Link
                    to="/shop"
                    className="btn-primary-brand py-2 px-4"
                    onClick={() => setSelectedPost(null)}
                  >
                    Shop Fresh Catch &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={() => setSelectedPost(null)} />
        </>
      )}
    </main>
  );
}
