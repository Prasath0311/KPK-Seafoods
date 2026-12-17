import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

export default function FavDrawer() {
  const {
    storefront,
    wishlist,
    isFavOpen,
    setIsFavOpen,
    addToCart,
    toggleWishlist,
    moveAllWishlistToCart,
    clearWishlist
  } = useStore();

  const { products } = storefront;
  const favProducts = wishlist.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const close = () => setIsFavOpen(false);

  return (
    <>
      <div
        className={`offcanvas offcanvas-end${isFavOpen ? " show" : ""}`}
        tabIndex="-1"
        id="oceanfreshFavDrawer"
        aria-labelledby="favDrawerTitle"
        aria-hidden={!isFavOpen}
        style={{
          background: "var(--cream-bg)",
          width: "min(410px,100vw)",
          visibility: isFavOpen ? "visible" : "hidden"
        }}
      >
        <div className="offcanvas-header bg-white border-bottom">
          <div>
            <h5 className="offcanvas-title fw-bold" id="favDrawerTitle" style={{ color: "var(--obsidian)" }}>
              My Favourite Seafood
            </h5>
            <small style={{ color: "var(--text-muted)" }} id="favDrawerSubtitle">
              {favProducts.length} saved {favProducts.length === 1 ? "catch" : "catches"}
            </small>
          </div>
          <button type="button" className="btn-close" aria-label="Close Favourites" onClick={close} />
        </div>

        <div className="offcanvas-body d-flex flex-column p-0">
          <div className="flex-grow-1 overflow-auto p-3 d-flex flex-column gap-2" id="favDrawerList">
            {!favProducts.length ? (
              <div className="text-center py-5 px-3" style={{ color: "var(--text-muted)" }}>
                No favourites yet! Tap the heart icon on any seafood card to save it here.
              </div>
            ) : (
              favProducts.map((p) => (
                <div
                  key={p.id}
                  className="d-flex align-items-center justify-content-between gap-2 p-2 bg-white rounded-3 border"
                >
                  <Link
                    to={`/product?id=${encodeURIComponent(p.id)}`}
                    onClick={close}
                    className="d-flex align-items-center gap-2 text-decoration-none"
                  >
                    <img
                      src={resolveAssetUrl(p.image)}
                      alt={p.name}
                      style={{ width: "58px", height: "46px", objectFit: "contain", mixBlendMode: "multiply" }}
                    />
                    <div>
                      <div className="fw-semibold" style={{ fontSize: "0.9rem", color: "var(--obsidian)" }}>
                        {p.name}
                      </div>
                      <small style={{ color: "var(--text-muted)" }}>
                        ₹{getEffectivePrice(p)}{" "}
                        {hasProductOffer(p) && (
                          <span className="text-decoration-line-through me-1">₹{p.price}</span>
                        )}
                        / {p.unit} • ★ {p.rating}
                      </small>
                    </div>
                  </Link>
                  <div className="d-flex align-items-center gap-1">
                    <button
                      type="button"
                      className="add-cart-btn py-1 px-2"
                      style={{ fontSize: "0.7rem" }}
                      onClick={(e) => addToCart(p.id, e.currentTarget, 1)}
                    >
                      <span>+ Cart</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger rounded-circle px-2 py-0"
                      aria-label="Remove"
                      onClick={() => toggleWishlist(p.id)}
                    >
                      &times;
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-3 bg-white border-top d-flex flex-column gap-2">
            {favProducts.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn-primary-brand w-100 justify-content-center"
                  id="addAllFavDrawerBtn"
                  onClick={moveAllWishlistToCart}
                >
                  Move All to Cart &rarr;
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger rounded-pill w-100"
                  id="clearFavDrawerBtn"
                  onClick={clearWishlist}
                >
                  Clear Favourites
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {isFavOpen && <div className="offcanvas-backdrop fade show" onClick={close} />}
    </>
  );
}
