import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

function CartIconSvg() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
}

export default function ProductCard({ product, extraClass = "reveal-stagger", showSuitability = false }) {
  const { cart, wishlist, addToCart, decrementCart, toggleWishlist } = useStore();

  const isLiked = wishlist.includes(product.id);
  const detailHref = `/product?id=${encodeURIComponent(product.id)}`;
  const inCartItem = cart.find((item) => item.id === product.id);
  const qtyNow = inCartItem ? inCartItem.qty : 0;
  const effectivePrice = getEffectivePrice(product);
  const onOffer = hasProductOffer(product);
  const bestForLine =
    Array.isArray(product.cookingBest) && product.cookingBest.length
      ? product.cookingBest.slice(0, 2).join(" • ")
      : "";

  return (
    <div className={`col ${extraClass}`}>
      <article
        className={`product-card card-3d h-100 p-2 d-flex flex-column position-relative${
          showSuitability ? " product-card--home" : ""
        }`}
        data-product-id={product.id}
      >
        {showSuitability && product.badge && (
          <span className="product-card-badge">{product.badge}</span>
        )}
        {onOffer && (
          <span
            className="product-offer-badge"
            aria-label={`${product.offerPercent}% OFF offer`}
          >
            {product.offerPercent}% OFF
          </span>
        )}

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
          <img src={resolveAssetUrl(product.image)} alt={product.name} loading="lazy" decoding="async" />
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

          {showSuitability && (product.localName || bestForLine) && (
            <p className="product-quick-suit mb-2 text-truncate" title={bestForLine || product.localName}>
              {bestForLine ? `Ideal for ${bestForLine}` : product.localName}
            </p>
          )}

          <div className="mt-auto d-flex align-items-center justify-content-between gap-2">
            <div className="product-price">
              ₹{effectivePrice}{" "}
              {onOffer && (
                <span
                  className="text-decoration-line-through fw-normal me-1"
                  style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}
                >
                  ₹{product.price}
                </span>
              )}
              <span className="fw-normal product-unit-label" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                / {product.unit}
              </span>
            </div>
            {showSuitability ? (
              qtyNow > 0 ? (
                <div className="product-qty-stepper" aria-label={`Adjust ${product.name} quantity`}>
                  <button
                    type="button"
                    className="qty-step-btn"
                    aria-label={`Remove one ${product.name}`}
                    onClick={() => decrementCart(product.id)}
                  >
                    &minus;
                  </button>
                  <span className="qty-step-val">{qtyNow}</span>
                  <button
                    type="button"
                    className="qty-step-btn"
                    aria-label={`Add one more ${product.name}`}
                    onClick={(e) => addToCart(product.id, e.currentTarget, 1, { silent: true })}
                  >
                    +
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="add-cart-btn add-cart-icon-btn"
                  data-add-cart={product.id}
                  title={`Add ${product.name} to cart`}
                  aria-label={`Add ${product.name} to cart`}
                  onClick={(e) => addToCart(product.id, e.currentTarget, 1)}
                >
                  <CartIconSvg />
                  <span className="d-none d-lg-inline">Add to Cart</span>
                </button>
              )
            ) : (
              <button
                type="button"
                className="add-cart-btn"
                data-add-cart={product.id}
                aria-label={`Add ${product.name} to cart`}
                onClick={(e) => addToCart(product.id, e.currentTarget, 1)}
              >
                <CartIconSvg />
                <span>Add to Cart</span>
              </button>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}
