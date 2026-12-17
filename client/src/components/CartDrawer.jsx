import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAuthToken } from "../api/client";
import { useStore } from "../context/StoreContext";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

export default function CartDrawer() {
  const navigate = useNavigate();
  const {
    storefront,
    cart,
    user,
    isCartOpen,
    setIsCartOpen,
    incrementCart,
    decrementCart,
    showToast
  } = useStore();

  const { products, brand } = storefront;
  const freeLimit = Number((brand && brand.freeDeliveryMin) || 499);

  let subtotal = 0;
  const cartRows = cart
    .map((item) => {
      const p = products.find((prod) => prod.id === item.id);
      if (!p) return null;
      const unitPrice = getEffectivePrice(p);
      subtotal += unitPrice * item.qty;
      return { item, p, unitPrice };
    })
    .filter(Boolean);

  const delivery = cartRows.length === 0 ? 0 : subtotal >= freeLimit ? 0 : 40;
  const total = subtotal + delivery;

  const noteText =
    cartRows.length === 0
      ? `Free home delivery above ₹${freeLimit}`
      : delivery === 0
      ? "Unlocked FREE Home Delivery!"
      : `Add ₹${freeLimit - subtotal} more for FREE Home Delivery`;

  const close = () => setIsCartOpen(false);

  const handleCheckout = () => {
    if (!cart.length) {
      showToast("Your cart is empty!");
      return;
    }
    close();
    if (!user || !getAuthToken()) {
      showToast("Please sign in to proceed to payment");
      navigate("/login?redirect=/checkout");
      return;
    }
    navigate("/checkout");
  };

  return (
    <>
      <div
        className={`offcanvas offcanvas-end${isCartOpen ? " show" : ""}`}
        tabIndex="-1"
        id="oceanfreshCartDrawer"
        aria-labelledby="cartDrawerTitle"
        aria-hidden={!isCartOpen}
        style={{
          background: "var(--cream-bg)",
          width: "min(410px,100vw)",
          visibility: isCartOpen ? "visible" : "hidden"
        }}
      >
        <div className="offcanvas-header bg-white border-bottom">
          <div>
            <h5 className="offcanvas-title fw-bold" id="cartDrawerTitle" style={{ color: "var(--obsidian)" }}>
              Your Seafood Cart
            </h5>
            <small style={{ color: "var(--text-muted)" }} id="cartFreeDeliveryNote">
              {noteText}
            </small>
          </div>
          <button type="button" className="btn-close" aria-label="Close Cart" onClick={close} />
        </div>

        <div className="offcanvas-body d-flex flex-column p-0">
          <div className="flex-grow-1 overflow-auto p-3 d-flex flex-column gap-2" id="cartItemsList">
            {cartRows.length === 0 ? (
              <div className="text-center py-5 px-3" style={{ color: "var(--text-muted)" }}>
                Your seafood basket is empty. Add fresh catches from the shop!
              </div>
            ) : (
              cartRows.map(({ item, p, unitPrice }) => (
                <div key={p.id} className="d-flex align-items-center gap-3 p-2 bg-white rounded-3 border">
                  <Link
                    to={`/product?id=${encodeURIComponent(p.id)}`}
                    onClick={close}
                    className="d-flex align-items-center gap-3 flex-grow-1 text-decoration-none"
                  >
                    <img
                      src={resolveAssetUrl(p.image)}
                      alt={p.name}
                      style={{ width: "58px", height: "46px", objectFit: "contain", mixBlendMode: "multiply" }}
                    />
                    <div>
                      <div className="fw-semibold" style={{ fontSize: "0.9rem", color: "var(--obsidian)" }}>
                        {p.name}
                        {hasProductOffer(p) && (
                          <span className="ms-1 badge bg-danger-subtle text-danger" style={{ fontSize: "0.62rem" }}>
                            {p.offerPercent}% OFF
                          </span>
                        )}
                      </div>
                      <small style={{ color: "var(--text-muted)" }}>
                        ₹{unitPrice}{" "}
                        {hasProductOffer(p) && (
                          <span className="text-decoration-line-through me-1">₹{p.price}</span>
                        )}
                        / {p.unit}
                      </small>
                    </div>
                  </Link>
                  <div className="d-inline-flex align-items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-circle px-2 py-0"
                      onClick={() => decrementCart(p.id)}
                    >
                      -
                    </button>
                    <strong style={{ minWidth: "18px", textAlign: "center", fontSize: "0.86rem" }}>
                      {item.qty}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-circle px-2 py-0"
                      onClick={() => incrementCart(p.id)}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-3 bg-white border-top">
            <div className="d-flex justify-content-between mb-1 small" style={{ color: "var(--text-muted)" }}>
              <span>Delivery</span>
              <strong id="cartDeliveryFee">
                {cartRows.length === 0 ? "₹0" : delivery === 0 ? "FREE" : `₹${delivery}`}
              </strong>
            </div>
            <div className="d-flex justify-content-between mb-3 fs-6" style={{ color: "var(--obsidian)" }}>
              <strong>Total</strong>
              <strong id="cartTotalAmount">₹{cartRows.length === 0 ? 0 : total}</strong>
            </div>
            <button type="button" className="btn-primary-brand w-100 justify-content-center" id="checkoutBtn" onClick={handleCheckout}>
              {user && getAuthToken() ? "Proceed to Pay" : "Sign In to Proceed to Pay"} &rarr;
            </button>
            {cartRows.length > 0 && (!user || !getAuthToken()) && (
              <div className="text-center mt-2" style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                Guest carts are saved — account sign-in is required at payment.
              </div>
            )}
          </div>
        </div>
      </div>
      {isCartOpen && <div className="offcanvas-backdrop fade show" onClick={close} />}
    </>
  );
}
