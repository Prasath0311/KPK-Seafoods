import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { getFallbackImage } from "../data/defaultStorefront";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function ProductCard({ product, extraClass = "reveal-stagger" }) {
  const { cart, wishlist, addToCart, toggleWishlist } = useStore();
  const [justAdded, setJustAdded] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const isLiked = wishlist.includes(product.id);
  const detailHref = `/product?id=${encodeURIComponent(product.id)}`;
  const inCartItem = cart.find((item) => item.id === product.id);
  const qtyNow = inCartItem ? inCartItem.qty : 1;

  const handleAdd = (e) => {
    addToCart(product.id, e.currentTarget, 1);
    setJustAdded(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setJustAdded(false);
    }, 1150);
  };

  return (
    <div className={`col ${extraClass}`}>
      <article
        className="product-card card-3d h-100 p-2 d-flex flex-column position-relative"
        data-product-id={product.id}
      >
        <button
          type="button"
          className={`wishlist-btn${isLiked ? " active" : ""}`}
          data-wishlist-id={product.id}
          aria-label={`Save ${product.name} to favourites`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id);
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>

        <Link
          to={detailHref}
          className="product-thumb mb-2 text-decoration-none"
          aria-label={`View full details for ${product.name}`}
        >
          <img
            src={resolveAssetUrl(product.image || getFallbackImage(product, "product"))}
            alt={product.name}
            loading="lazy"
            onError={(e) => applyImageFallback(e, getFallbackImage(product, "product"))}
          />
        </Link>

        <div className="px-1 pb-1 d-flex flex-column flex-grow-1">
          <Link to={detailHref} className="product-detail-link text-decoration-none">
            <h3 className="h6 fw-bold mb-1" style={{ color: "var(--obsidian)" }}>
              {product.name}
            </h3>
          </Link>

          <div
            className="d-flex align-items-center gap-1 mb-2"
            style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}
          >
            <span style={{ color: "var(--gold)" }}>&#9733;</span>
            <span>
              {product.rating} ({product.reviews})
            </span>
            <Link to={detailHref} className="product-detail-pill ms-auto text-decoration-none">
              Details &rsaquo;
            </Link>
          </div>

          <div className="mt-auto d-flex align-items-center justify-content-between gap-2">
            <div className="product-price">
              ₹{product.price}{" "}
              <span className="fw-normal" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                / {product.unit}
              </span>
            </div>
            <button
              type="button"
              className={`add-cart-btn${justAdded ? " is-added" : ""}`}
              data-add-cart={product.id}
              aria-label={`Add ${product.name} to cart`}
              onClick={handleAdd}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              <span>{justAdded ? `In Cart (${qtyNow}) ✓` : "Add to Cart"}</span>
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}
