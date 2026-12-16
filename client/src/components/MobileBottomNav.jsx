import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";

export default function MobileBottomNav() {
  const { activePage, totalCartQty, openCart, openFavs } = useStore();

  return (
    <nav id="mobileBottomNav" className="mobile-bottom-nav d-lg-none" aria-label="Mobile Navigation">
      <Link to="/home" data-nav-page="home" className={`mob-nav-btn${activePage === "home" ? " active" : ""}`}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
        <span>Home</span>
      </Link>

      <Link to="/shop" data-nav-page="shop" className={`mob-nav-btn${activePage === "shop" ? " active" : ""}`}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
        </svg>
        <span>Shop</span>
      </Link>

      <Link to="/categories" data-nav-page="categories" className="mob-center-fab">
        <span className="mob-center-circle">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 2L15 8.5L22 9.3L17 14L18.2 21L12 17.6L5.8 21L7 14L2 9.3L9 8.5L12 2Z" />
          </svg>
        </span>
        <span>Categories</span>
      </Link>

      <button type="button" className="mob-nav-btn" id="openCartBtnBottom" onClick={openCart}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
        <span
          className="badge-count"
          id="cartBadgeMobile"
          style={{ top: "2px", right: "4px", display: totalCartQty > 0 ? "inline-flex" : "none" }}
        >
          {totalCartQty}
        </span>
        <span>Cart</span>
      </button>

      <button type="button" className="mob-nav-btn" id="openFavBtnBottom" onClick={openFavs}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
        <span>Saved</span>
      </button>
    </nav>
  );
}
