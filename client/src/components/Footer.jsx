import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function Footer() {
  const { storefront, activePage } = useStore();
  const { brand } = storefront;
  const logoSrc = resolveAssetUrl(brand.logo || "/assets/images/kpk-logo.webp");

  return (
    <div id="siteFooterSlot">
      <section className="contact-footer-screen" id="contact-footer">
        <div
          className="footer-wave-top"
          style={activePage === "home" ? undefined : { background: "#fcf8f2" }}
        >
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0,36 C240,86 480,4 720,44 C960,84 1200,14 1440,42 L1440,80 L0,80 Z" fill="#151a22" />
          </svg>
        </div>

        <div className="get-in-touch-area reveal-target">
          <div className="container">
            <div className="row align-items-center g-4">
              <div className="col-12 col-md-6 col-lg-4">
                <h2 className="touch-heading mb-2">Get in Touch</h2>
                <p className="mb-4" style={{ color: "rgba(247,238,222,0.85)", fontSize: "0.94rem" }}>
                  We're here to help you with all your fresh seafood needs.
                </p>
                <a
                  className="btn-whatsapp"
                  href={`https://wa.me/${brand.whatsappNumber || "918608608292"}?text=Hello%20MarinaMarket%20Fish%20Market!`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.93.56 3.82 1.62 5.44L2 22l4.8-1.69a9.87 9.87 0 0 0 5.24 1.5h.01c5.45 0 9.9-4.45 9.9-9.91S17.5 2 12.04 2zm5.77 14.07c-.24.68-1.42 1.3-1.97 1.38-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.68-.62-2.96-1.28-4.9-4.27-5.05-4.47-.15-.2-1.2-1.6-1.2-3.06 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.28 1.67 2.08 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.73-.16 1.41z" />
                  </svg>
                  Chat on WhatsApp <span>&rarr;</span>
                </a>
              </div>

              <div className="d-none d-lg-flex col-lg-1 justify-content-center">
                <div className="touch-divider" aria-hidden="true" />
              </div>

              <div className="col-12 col-md-6 col-lg-4">
                <div className="d-flex flex-column gap-3" style={{ fontSize: "0.93rem", color: "#f9f3e7" }}>
                  <div className="d-flex align-items-start gap-3">
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#f0c975" strokeWidth="2" className="flex-shrink-0 mt-1">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    <span>{brand.phone}</span>
                  </div>
                  <div className="d-flex align-items-start gap-3">
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#f0c975" strokeWidth="2" className="flex-shrink-0 mt-1">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                      <polyline points="22,6 12,13 2,6" />
                    </svg>
                    <span>{brand.email}</span>
                  </div>
                  <div className="d-flex align-items-start gap-3">
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#f0c975" strokeWidth="2" className="flex-shrink-0 mt-1">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>{brand.address}</span>
                  </div>
                </div>
              </div>

              <div className="d-none d-lg-block col-lg-3 text-center">
                <div className="touch-script">
                  Freshness
                  <br />
                  in Every Bite
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer className="footer-main-area">
          <div className="container">
            <div className="row g-4 pb-4">
              <div className="col-12 col-sm-6 col-lg-4 footer-brand">
                <Link to="/home" className="d-inline-flex align-items-center gap-2 text-decoration-none">
                  <img
                    src={logoSrc}
                    alt="K.P.K Sea Foods Logo"
                    className="brand-logo-img"
                    onError={(e) => applyImageFallback(e, "/assets/images/kpk-logo.webp")}
                  />
                  <span className="d-flex flex-column">
                    <span className="brand-title">{brand.name || "MarinaMarket"}</span>
                    <span className="brand-subtitle">{brand.subname || "Fish Market"}</span>
                  </span>
                </Link>
                <p className="mt-2 mb-0" style={{ fontSize: "0.86rem", color: "rgba(245,236,220,0.78)" }}>
                  {brand.tagline}
                </p>
              </div>

              <div className="col-6 col-sm-6 col-lg-3 footer-col">
                <h4>Quick Links</h4>
                <ul className="list-unstyled footer-links d-flex flex-column gap-2 mb-0">
                  <li><Link to="/home">Home</Link></li>
                  <li><Link to="/shop">Shop</Link></li>
                  <li><Link to="/categories">Categories</Link></li>
                  <li><Link to="/about">About Us</Link></li>
                  <li><Link to="/blog">Blog</Link></li>
                  <li><Link to="/contact">Contact</Link></li>
                </ul>
              </div>

              <div className="col-6 col-sm-6 col-lg-3 footer-col">
                <h4>Our Policies</h4>
                <ul className="list-unstyled footer-links d-flex flex-column gap-2 mb-0">
                  <li><Link to="/contact#policies">Privacy Policy</Link></li>
                  <li><Link to="/contact#policies">Terms &amp; Conditions</Link></li>
                  <li><Link to="/contact#policies">Refund Policy</Link></li>
                  <li>
                    <Link to="/admin" style={{ color: "var(--gold-bright)" }}>
                      Admin Portal
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="col-12 col-sm-6 col-lg-2 footer-col">
                <h4>Follow Us</h4>
                <div className="d-flex align-items-center gap-2">
                  <a href="#contact-footer" className="social-btn" aria-label="Facebook">
                    f
                  </a>
                  <a href="#contact-footer" className="social-btn" aria-label="Instagram">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="2" width="20" height="20" rx="5" />
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    </svg>
                  </a>
                  <a href="#contact-footer" className="social-btn" aria-label="YouTube">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                      <path d="M22 12s0-4.2-.5-6.1a2.6 2.6 0 0 0-1.8-1.8C17.8 3.6 12 3.6 12 3.6s-5.8 0-7.7.5A2.6 2.6 0 0 0 2.5 5.9C2 7.8 2 12 2 12s0 4.2.5 6.1a2.6 2.6 0 0 0 1.8 1.8c1.9.5 7.7.5 7.7.5s5.8 0 7.7-.5a2.6 2.6 0 0 0 1.8-1.8c.5-1.9.5-6.1.5-6.1zM10 15.5v-7l6 3.5-6 3.5z" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>

            <div
              className="pt-3 d-flex flex-wrap justify-content-between align-items-center gap-2"
              style={{
                borderTop: "1px solid rgba(212,164,72,0.2)",
                fontSize: "0.78rem",
                color: "rgba(245,236,220,0.72)"
              }}
            >
              <span>
                &copy; 2025 {brand.name || "MarinaMarket"} {brand.subname || "Fish Market"}. All rights reserved.
              </span>
              <div className="d-flex gap-2">
                <Link to="/contact#policies">Privacy Policy</Link>
                <span>|</span>
                <Link to="/contact#policies">Terms &amp; Conditions</Link>
                <span>|</span>
                <Link to="/contact#policies">Refund Policy</Link>
              </div>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
