import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

function SwimmingFishMiniSvg() {
  return (
    <svg viewBox="0 0 44 26" width="26" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path className="mini-tail" d="M31 13 L42 5 L39 13 L42 21 Z" fill="#F0C975" />
      <ellipse cx="19" cy="13" rx="14" ry="9" fill="#DC2626" />
      <path d="M8 14 C12 20, 24 20, 29 14 C23 17, 13 17, 8 14 Z" fill="#FCA5A5" />
      <circle cx="12" cy="11" r="2.1" fill="#FFFFFF" />
      <circle cx="11.6" cy="11" r="1.1" fill="#0B0E12" />
      <path d="M10 15.5 Q13 18 16 15.5" stroke="#0B0E12" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const TICKER_ICONS = [
  <svg key="truck" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="1" y="3" width="15" height="13" />
    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
    <circle cx="5.5" cy="18.5" r="2.5" />
    <circle cx="18.5" cy="18.5" r="2.5" />
  </svg>,
  <svg key="shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <polyline points="9 12 11 14 15 10" />
  </svg>,
  <svg key="medal" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="8" r="7" />
    <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
  </svg>
];

export default function Header() {
  const {
    storefront,
    activePage,
    totalCartQty,
    wishlist,
    user,
    openCart,
    openFavs,
    openMobileMenu,
    openSearch
  } = useStore();

  const { brand, tickerSlides } = storefront;
  const logoSrc = resolveAssetUrl(brand.logo || "/assets/images/kpk-logo.webp");
  const slides =
    tickerSlides && tickerSlides.length
      ? tickerSlides
      : ["Free Home Delivery above ₹499", "Fresh & Hygienic Seafood", "100% Quality Guarantee"];

  const [slideIdx, setSlideIdx] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    setSlideIdx(0);
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [slides.length]);

  useEffect(() => {
    let ticking = false;
    const checkScroll = () => {
      const next = window.scrollY > 34;
      setIsScrolled(next);
    };
    checkScroll();
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        checkScroll();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const currentSlideText = slides[slideIdx % slides.length] || slides[0];
  const currentSlideIcon = TICKER_ICONS[slideIdx % TICKER_ICONS.length];

  return (
    <div id="siteHeaderSlot">
      <div className="top-utility-bar d-flex align-items-center justify-content-center">
        <div className="d-flex align-items-center justify-content-center gap-3 px-3">
          <span
            className="swimming-fish-badge d-inline-flex align-items-center justify-content-center flex-shrink-0"
            aria-hidden="true"
          >
            <SwimmingFishMiniSvg />
          </span>
          <div className="utility-ticker-stage text-center d-flex align-items-center justify-content-center" id="utilityTickerStage">
            <span className="utility-item" key={slideIdx}>
              {currentSlideIcon}
              <span>{currentSlideText}</span>
            </span>
          </div>
          <span
            className="swimming-fish-badge right d-inline-flex align-items-center justify-content-center flex-shrink-0"
            aria-hidden="true"
          >
            <SwimmingFishMiniSvg />
          </span>
        </div>
      </div>

      <header className={`site-header${isScrolled ? " is-scrolled" : ""}`}>
        <nav className="navbar navbar-expand-lg site-navbar">
          <div className="container">
            <div className="d-flex align-items-center gap-2 order-1">
              <button
                className="navbar-toggler border-0 shadow-none p-1 d-lg-none"
                type="button"
                aria-controls="mobileMenuDrawer"
                aria-label="Open Menu"
                onClick={openMobileMenu}
              >
                <span className="navbar-toggler-icon" style={{ width: "1.15em", height: "1.15em" }} />
              </button>
              <Link
                to="/home"
                className="navbar-brand-link d-inline-flex align-items-center gap-2 text-decoration-none"
                aria-label={`${brand.name || "MarinaMarket"} Home`}
              >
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
            </div>

            <div className="d-flex align-items-center gap-2 order-2 order-lg-3">
              <button
                type="button"
                className="icon-btn"
                id="openSearchBtn"
                title="Search Seafood"
                aria-label="Search"
                onClick={openSearch}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </button>

              <button
                type="button"
                className="icon-btn d-none d-lg-inline-flex"
                id="openWishlistBtn"
                title="My Favourites"
                aria-label="My Favourites"
                onClick={openFavs}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <span
                  className="badge-count"
                  id="wishlistBadge"
                  style={{ display: wishlist.length > 0 ? "inline-flex" : "none" }}
                >
                  {wishlist.length}
                </span>
              </button>

              <Link
                to="/login"
                className={`icon-btn${activePage === "login" ? " active-icon" : ""}`}
                id="openProfileBtn"
                title={user && user.name ? `My Profile (${user.name})` : "Login / My Account"}
                aria-label={user && user.name ? "My Profile & Orders" : "User Login"}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                {user && user.name && <span className="profile-dot-badge" aria-hidden="true" />}
              </Link>

              <button
                type="button"
                className="nav-cart-pill d-none d-lg-inline-flex"
                id="openCartBtnDesktop"
                aria-label="Shopping Cart"
                onClick={openCart}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>
                <span>Cart</span>
                <span
                  className="badge-count cart-pill-badge"
                  id="cartBadgeDesktop"
                  style={{ display: totalCartQty > 0 ? "inline-flex" : "none" }}
                >
                  {totalCartQty}
                </span>
              </button>
            </div>

            <div className="d-none d-lg-flex justify-content-center order-lg-2">
              <ul className="navbar-nav flex-row gap-4 text-center">
                <li className="nav-item">
                  <Link to="/home" data-nav-page="home" className={`nav-link-custom${activePage === "home" ? " active" : ""}`}>
                    Home
                  </Link>
                </li>
                <li className="nav-item">
                  <Link to="/shop" data-nav-page="shop" className={`nav-link-custom${activePage === "shop" ? " active" : ""}`}>
                    Shop
                  </Link>
                </li>
                <li className="nav-item">
                  <Link
                    to="/categories"
                    data-nav-page="categories"
                    className={`nav-link-custom${activePage === "categories" ? " active" : ""}`}
                  >
                    Categories
                  </Link>
                </li>
                <li className="nav-item">
                  <Link to="/about" data-nav-page="about" className={`nav-link-custom${activePage === "about" ? " active" : ""}`}>
                    About Us
                  </Link>
                </li>
                <li className="nav-item">
                  <Link to="/blog" data-nav-page="blog" className={`nav-link-custom${activePage === "blog" ? " active" : ""}`}>
                    Blog
                  </Link>
                </li>
                <li className="nav-item">
                  <Link
                    to="/contact"
                    data-nav-page="contact"
                    className={`nav-link-custom${activePage === "contact" ? " active" : ""}`}
                  >
                    Contact
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </nav>
      </header>
    </div>
  );
}
