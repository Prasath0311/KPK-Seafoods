import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import ProductCard from "../components/ProductCard";
import SeafoodLifestyleSection from "../components/SeafoodLifestyleSection";
import { useStore } from "../context/StoreContext";
import { getFallbackImage } from "../data/defaultStorefront";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function HomePage() {
  const { storefront, user, reloadStorefront, showToast } = useStore();
  const { categories, products, testimonials, varieties } = storefront;

  const [startIndex, setStartIndex] = useState(0);
  const [selectedRating, setSelectedRating] = useState(5);
  const [reviewName, setReviewName] = useState("");
  const [reviewQuote, setReviewQuote] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    document.title = "MarinaMarket Fish Market — Premium Seafood at Your Doorstep";
  }, []);

  useEffect(() => {
    if (user && user.name) {
      setReviewName((prev) => prev || user.name);
    }
  }, [user]);

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [categories, products, testimonials, varieties, startIndex]);

  const bestSellers = products.filter((p) => p.mostSold).slice(0, 4);

  const visibleTestimonials = [];
  if (testimonials.length > 0) {
    const count = Math.min(3, testimonials.length);
    for (let i = 0; i < count; i++) {
      visibleTestimonials.push(testimonials[(startIndex + i) % testimonials.length]);
    }
  }

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    const name = reviewName.trim();
    const quote = reviewQuote.trim();
    if (!name || !quote || submittingReview) return;

    setSubmittingReview(true);
    try {
      await api.submitReview({ name, quote, rating: selectedRating });
      await reloadStorefront();
      setStartIndex(0);
      setReviewQuote("");
      showToast("✓ Thank you! Your review has been published.");
    } catch (err) {
      showToast(err.message || "Could not publish review right now.");
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <>
      {/* Full-Screen Fold: Editorial 3D Hero + Bottom Trust Strip */}
      <div className="hero-fold-screen">
        <span className="hero-ambient-orb orb-1" aria-hidden="true" />
        <span className="hero-ambient-orb orb-2" aria-hidden="true" />

        <section className="hero-stage" id="hero">
          <div className="container">
            <div className="row align-items-center g-4">
              {/* Copy Column */}
              <div className="col-12 col-md-5 order-2 order-md-1 text-center text-md-start hero-copy-3d">
                <div className="hero-ornament mb-2">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </div>

                <h1 className="hero-title mb-3">
                  Premium Seafood
                  <span>at Your Doorstep!</span>
                </h1>
                <p
                  className="hero-desc mb-4 mx-auto mx-md-0"
                  style={{ fontSize: "0.98rem", color: "var(--text-muted)", maxWidth: "430px" }}
                >
                  Get the freshest ocean &amp; river catches — cleaned hygienically and delivered chilled to your home.
                </p>

                <div className="d-flex flex-wrap align-items-center justify-content-center justify-content-md-start gap-3 gap-lg-4">
                  <Link to="/shop" className="btn-primary-brand">
                    Explore Fresh Catch <span aria-hidden="true">&rarr;</span>
                  </Link>
                  <Link to="/categories" className="hero-secondary-link">
                    Shop Categories
                  </Link>
                </div>
              </div>

              {/* Single Crisp 3D Hero Platter */}
              <div className="col-12 col-md-7 order-1 order-md-2">
                <div className="hero-showcase-frame p-2 p-md-3">
                  <div className="hero-platter-halo" aria-hidden="true" />
                  <div className="hero-platter-3d">
                    <img
                      src="/assets/images/hero-platter.webp"
                      alt="Fresh mackerel, salmon steaks, jumbo prawns, and squid on ice"
                      className="hero-showcase-img d-block mx-auto"
                    />
                    <div className="hero-float-badge badge-top" aria-hidden="true">
                      <span className="hero-float-dot" />
                      Fresh Harbour Catch
                    </div>
                    <div className="hero-float-badge badge-bottom" aria-hidden="true">
                      <span className="hero-float-dot" />
                      Ice-Chilled 0–4&deg;C
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Anchored Bottom Trust Strip inside Hero Fold */}
        <div className="hero-trust-bar">
          <div className="container">
            <div className="row row-cols-3 row-cols-md-4 g-0">
              <div className="col hero-trust-cell">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <circle cx="12" cy="8" r="7" />
                  <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
                </svg>
                <span>Daily Boat Catch</span>
              </div>
              <div className="col hero-trust-cell">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
                  <line x1="16" y1="8" x2="2" y2="22" />
                </svg>
                <span>Hygienic Cuts</span>
              </div>
              <div className="col hero-trust-cell">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <polyline points="9 12 11 14 15 10" />
                </svg>
                <span>Secure Payments</span>
              </div>
              <div className="col d-none d-md-flex hero-trust-cell">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="1" y="3" width="15" height="13" />
                  <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                  <circle cx="5.5" cy="18.5" r="2.5" />
                  <circle cx="18.5" cy="18.5" r="2.5" />
                </svg>
                <span>90-Min Delivery</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <main>
        {/* SCREEN 2: SHOP BY CATEGORIES */}
        <section className="screen-section categories-section" id="categories">
          <div className="container">
            <div className="text-center mb-4 reveal-target">
              <div className="d-flex align-items-center justify-content-center gap-3">
                <span className="section-line d-none d-sm-block" />
                <h2 className="section-title mb-0">Shop by Categories</h2>
                <span className="section-line right d-none d-sm-block" />
              </div>
              <p className="mt-1 mb-0" style={{ color: "var(--text-muted)", fontSize: "0.95rem" }}>
                Explore a wide variety of seafood
              </p>
            </div>

            <div className="row row-cols-2 row-cols-sm-3 row-cols-md-3 row-cols-xl-6 g-3" id="homeCategoriesGrid">
              {categories.map((c) => (
                <div key={c.id} className="col reveal-stagger">
                  <Link
                    to={`/shop?category=${encodeURIComponent(c.id)}`}
                    className="category-card card-3d h-100 p-2 pb-3 d-flex flex-column align-items-center text-center"
                  >
                    <div className="category-thumb mb-2">
                      <img
                        src={resolveAssetUrl(c.image || getFallbackImage(c, "category"))}
                        alt={c.name}
                        loading="lazy"
                        onError={(e) => applyImageFallback(e, getFallbackImage(c, "category"))}
                      />
                    </div>
                    <span className="fw-semibold" style={{ fontSize: "0.88rem", color: "var(--obsidian)" }}>
                      {c.name}
                    </span>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SCREEN 3: MOST SOLD FISH */}
        <section className="screen-section most-sold-section" id="most-sold">
          <div className="container">
            <div className="most-sold-panel p-4 p-lg-5 reveal-target">
              <div className="row align-items-center g-4">
                <div className="col-12 col-xl-3 text-center text-xl-start">
                  <div className="mb-2 d-inline-block">
                    <svg viewBox="0 0 64 64" width="46" height="46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                      <path
                        d="M8 46 L4 18 L20 31 L32 13 L44 31 L60 18 L56 46 Z"
                        fill="#F0C975"
                        stroke="#B7791F"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      <rect x="8" y="46" width="48" height="7" rx="3.5" fill="#D4A448" stroke="#B7791F" strokeWidth="2" />
                      <circle cx="32" cy="11" r="3.5" fill="#FFF2CC" stroke="#B7791F" strokeWidth="1.5" />
                    </svg>
                  </div>
                  <h2 className="most-sold-title h2 fw-bold mb-1">Most Sold Fish</h2>
                  <p className="mb-3" style={{ color: "#dcd3c2", fontSize: "0.9rem" }}>
                    Loved by our customers
                  </p>
                  <Link to="/shop" className="btn-primary-brand py-2 px-4" style={{ fontSize: "0.84rem" }}>
                    View All Products <span aria-hidden="true">&rarr;</span>
                  </Link>
                </div>

                <div className="col-12 col-xl-9">
                  <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-4 g-3" id="mostSoldGrid">
                    {bestSellers.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* NEW SECTION: OUR SEAFOOD LIFESTYLE (From Our Market to Your Table) */}
        <SeafoodLifestyleSection />

        {/* SCREEN 4: WHAT OUR CUSTOMERS SAY */}
        <section className="screen-section testimonials-section" id="testimonials">
          <div className="container">
            <div className="text-center mb-4 reveal-target">
              <div className="d-flex align-items-center justify-content-center gap-3">
                <span className="section-line d-none d-sm-block" />
                <h2 className="section-title mb-0">What Our Customers Say</h2>
                <span className="section-line right d-none d-sm-block" />
              </div>
              <p className="mt-1 mb-0" style={{ color: "var(--text-muted)", fontSize: "0.95rem" }}>
                Trusted by thousands of seafood lovers
              </p>
            </div>

            <div className="d-flex align-items-center gap-2 gap-md-3 reveal-target">
              <button
                type="button"
                className="carousel-arrow d-inline-flex align-items-center justify-content-center"
                id="prevTestimonialBtn"
                aria-label="Previous testimonials"
                onClick={() =>
                  testimonials.length &&
                  setStartIndex((prev) => (prev - 1 + testimonials.length) % testimonials.length)
                }
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>

              <div className="row row-cols-1 row-cols-md-3 g-3 flex-grow-1" id="testimonialsGrid">
                {visibleTestimonials.map((t, idx) => {
                  const rating = Math.min(5, Math.max(1, Number(t.rating) || 5));
                  return (
                    <div key={`${t._id || t.name}-${idx}`} className="col">
                      <article className="testimonial-card card-3d h-100 p-3 d-flex align-items-center gap-3">
                        {t.avatar ? (
                          <img
                            src={resolveAssetUrl(t.avatar)}
                            alt={t.name}
                            className="testimonial-avatar"
                            onError={(e) => applyImageFallback(e, "/assets/images/avatar-priya.webp")}
                          />
                        ) : (
                          <div className="testimonial-initial-avatar">
                            {(t.name || "M").trim().charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="mb-2" style={{ fontSize: "0.86rem", color: "#362f26" }}>
                            &ldquo;{t.quote}&rdquo;
                          </p>
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <span className="fw-bold" style={{ fontSize: "0.88rem", color: "var(--obsidian)" }}>
                              {t.name}
                            </span>
                            <span style={{ color: "var(--gold)", fontSize: "0.85rem" }}>
                              {"★".repeat(rating)}
                            </span>
                          </div>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="carousel-arrow d-inline-flex align-items-center justify-content-center"
                id="nextTestimonialBtn"
                aria-label="Next testimonials"
                onClick={() =>
                  testimonials.length && setStartIndex((prev) => (prev + 1) % testimonials.length)
                }
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>

            <div className="d-flex justify-content-center gap-2 mt-4" id="testimonialDots">
              {testimonials.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`carousel-dot${idx === startIndex ? " active" : ""}`}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setStartIndex(idx)}
                />
              ))}
            </div>

            {/* Customer Review Input Card */}
            <div className="review-submit-card p-3 p-md-4 mx-auto mt-4 reveal-target">
              <form id="customerReviewForm" className="row g-2 align-items-center" onSubmit={handleReviewSubmit}>
                <div className="col-12 d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                  <h3
                    className="h6 fw-bold mb-0"
                    style={{ color: "var(--crimson-dark)", fontFamily: "'Playfair Display',serif" }}
                  >
                    Share Your Experience
                  </h3>
                  <div className="d-inline-flex align-items-center gap-1" id="reviewStarPicker" aria-label="Select rating">
                    <span className="me-1 fw-semibold" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      Rating:
                    </span>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className={`star-rate-btn${star <= selectedRating ? " active" : ""}`}
                        aria-label={`${star} star${star > 1 ? "s" : ""}`}
                        onClick={() => setSelectedRating(star)}
                      >
                        &#9733;
                      </button>
                    ))}
                  </div>
                </div>

                <div className="col-12 col-sm-4">
                  <input
                    id="reviewNameInput"
                    type="text"
                    className="form-control rounded-pill px-3"
                    style={{
                      height: "40px",
                      fontSize: "0.86rem",
                      borderColor: "#e2d4bd",
                      background: "#fcfaf6"
                    }}
                    placeholder="Your Name"
                    maxLength={40}
                    required
                    value={reviewName}
                    onChange={(e) => setReviewName(e.target.value)}
                  />
                </div>
                <div className="col-12 col-sm-5">
                  <input
                    id="reviewQuoteInput"
                    type="text"
                    className="form-control rounded-pill px-3"
                    style={{
                      height: "40px",
                      fontSize: "0.86rem",
                      borderColor: "#e2d4bd",
                      background: "#fcfaf6"
                    }}
                    placeholder="How was your seafood & delivery?"
                    maxLength={160}
                    required
                    value={reviewQuote}
                    onChange={(e) => setReviewQuote(e.target.value)}
                  />
                </div>
                <div className="col-12 col-sm-3">
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="btn-primary-brand w-100 justify-content-center"
                    style={{ height: "40px", padding: "0 16px", fontSize: "0.84rem" }}
                  >
                    {submittingReview ? "Publishing..." : "Post Review →"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        {/* SCREEN 5: OUR VARIETIES */}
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

            <div className="row row-cols-1 row-cols-sm-2 row-cols-md-2 row-cols-xl-4 g-3" id="varietiesGrid">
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
                      <span className="variety-arrow" aria-hidden="true">
                        &rarr;
                      </span>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
