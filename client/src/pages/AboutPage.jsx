import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";

export default function AboutPage() {
  useEffect(() => {
    document.title = "About Us — MarinaMarket / K.P.K Sea Foods";
    refreshScrollReveals();
    bind3DTilt();
  }, []);

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <div className="hero-ornament mb-2 justify-content-center">
            <span
              className="small fw-semibold text-uppercase"
              style={{ letterSpacing: "0.14em", color: "var(--crimson)" }}
            >
              Our Heritage
            </span>
          </div>
          <h1 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
            About K.P.K Sea Foods &amp; MarinaMarket
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "640px", color: "var(--text-muted)", fontSize: "0.95rem" }}>
            From Chennai's dawn coastal auctions straight to your kitchen — chemical-free, hygienically cleaned, and chilled on ice from boat to doorstep.
          </p>
        </div>
      </section>

      <section className="screen-section" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          <div className="row align-items-center g-4 g-lg-5 mb-5">
            <div className="col-12 col-lg-6 reveal-target">
              <div className="surface-card p-3 p-lg-4 text-center">
                <img
                  src="/assets/images/hero-platter.webp"
                  alt="Fresh coastal platter from K.P.K Sea Foods"
                  className="img-fluid rounded-4"
                />
              </div>
            </div>
            <div className="col-12 col-lg-6 reveal-target">
              <span
                className="badge rounded-pill mb-3 px-3 py-2"
                style={{ background: "var(--gold-soft)", color: "var(--crimson-dark)", fontSize: "0.78rem" }}
              >
                Trusted Since Dawn Auctions
              </span>
              <h2 className="h2 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                Zero Ammonia. Zero Formalin. Pure Ocean Freshness.
              </h2>
              <p className="mb-3" style={{ color: "var(--text-muted)" }}>
                Operating from <strong>89/20, Arunachallam St, Chintadripet, Chennai</strong>, our seafood experts hand-select each morning's catch directly from local coastal boats before sunrise.
              </p>
              <p className="mb-4" style={{ color: "var(--text-muted)" }}>
                Every order is custom-cut to your preference, washed in RO-purified water, vacuum-sealed in food-grade packs, and delivered chilled within 90 minutes.
              </p>
              <div className="d-flex flex-wrap gap-3">
                <Link to="/shop" className="btn-primary-brand">
                  Explore Fresh Catch &rarr;
                </Link>
                <Link to="/contact" className="btn btn-outline-dark rounded-pill px-4 py-2 fw-semibold">
                  Contact Our Team
                </Link>
              </div>
            </div>
          </div>

          <div className="row row-cols-1 row-cols-md-3 g-4">
            <div className="col reveal-stagger">
              <div className="surface-card card-3d h-100 p-4 text-center">
                <div className="fs-2 fw-bold mb-1" style={{ color: "var(--crimson)", fontFamily: "'Playfair Display',serif" }}>
                  5:00 AM
                </div>
                <h3 className="h5 fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                  Direct Harbour Sourcing
                </h3>
                <p className="small mb-0" style={{ color: "var(--text-muted)" }}>
                  Selected daily from morning coastal landings with strict eye, gill, and firmness checks.
                </p>
              </div>
            </div>
            <div className="col reveal-stagger">
              <div className="surface-card card-3d h-100 p-4 text-center">
                <div className="fs-2 fw-bold mb-1" style={{ color: "var(--crimson)", fontFamily: "'Playfair Display',serif" }}>
                  0–4°C
                </div>
                <h3 className="h5 fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                  Unbroken Cold Chain
                </h3>
                <p className="small mb-0" style={{ color: "var(--text-muted)" }}>
                  Packed in insulated ice boxes so natural coastal flavour and texture stay locked in.
                </p>
              </div>
            </div>
            <div className="col reveal-stagger">
              <div className="surface-card card-3d h-100 p-4 text-center">
                <div className="fs-2 fw-bold mb-1" style={{ color: "var(--crimson)", fontFamily: "'Playfair Display',serif" }}>
                  100%
                </div>
                <h3 className="h5 fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                  Custom Hygienic Cuts
                </h3>
                <p className="small mb-0" style={{ color: "var(--text-muted)" }}>
                  Descaled, gutted, deveined, and portioned cleanly — ready straight for the pan or curry pot.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
