import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useStore } from "../context/StoreContext";
import { getFallbackImage } from "../data/defaultStorefront";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

export default function CheckoutPage() {
  const { storefront, cart, user, clearCart, showToast } = useStore();
  const { products, brand } = storefront;

  const [payName, setPayName] = useState("");
  const [payPhone, setPayPhone] = useState("");
  const [payAddress, setPayAddress] = useState("");
  const [payPin, setPayPin] = useState("600002");
  const [paySlot, setPaySlot] = useState("Express 90-Min Chilled Delivery");
  const [selectedMethod, setSelectedMethod] = useState("upi");
  const [upiId, setUpiId] = useState("");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [discountRate, setDiscountRate] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  useEffect(() => {
    document.title = "Proceed to Pay — MarinaMarket / K.P.K Sea Foods";
    refreshScrollReveals();
    bind3DTilt();
  }, []);

  useEffect(() => {
    if (user) {
      if (user.name) setPayName((prev) => prev || user.name);
      if (user.phone) setPayPhone((prev) => prev || user.phone);
      if (user.address) setPayAddress((prev) => prev || user.address);
      if (user.pincode) setPayPin((prev) => prev || user.pincode);
    }
  }, [user]);

  let subtotal = 0;
  const cartRows = cart
    .map((item) => {
      const p = products.find((prod) => prod.id === item.id);
      if (!p) return null;
      const line = p.price * item.qty;
      subtotal += line;
      return { item, p, line };
    })
    .filter(Boolean);

  const disc = Math.round(subtotal * discountRate);
  const afterDisc = subtotal - disc;
  const freeMin = Number((brand && brand.freeDeliveryMin) || 499);
  const delivery = cartRows.length ? (afterDisc >= freeMin ? 0 : 40) : 0;
  const total = cartRows.length ? afterDisc + delivery : 0;

  const handleApplyPromo = () => {
    const code = promoCodeInput.trim().toUpperCase();
    if (code === "FRESH10") {
      setDiscountRate(0.1);
      setAppliedPromo("FRESH10");
      showToast("FRESH10 applied — 10% off!");
    } else {
      setDiscountRate(0);
      setAppliedPromo("");
      showToast("Invalid code. Try FRESH10");
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!cartRows.length || submitting) return;

    setSubmitting(true);
    try {
      const payload = {
        customer: payName.trim(),
        phone: payPhone.trim(),
        address: payAddress.trim(),
        pincode: payPin.trim(),
        slot: paySlot,
        promoCode: appliedPromo,
        method: selectedMethod.toUpperCase(),
        items: cartRows.map(({ item, p }) => ({
          id: p.id,
          name: p.name,
          qty: item.qty,
          price: p.price
        }))
      };
      const created = await api.placeOrder(payload);
      clearCart();
      setConfirmedOrder(created);
    } catch (err) {
      showToast(err.message || "Failed to place order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <h1 className="fw-bold mb-1" style={{ color: "var(--obsidian)" }}>
            Secure Checkout &amp; Payment
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "560px", color: "var(--text-muted)", fontSize: "0.92rem" }}>
            Freshly cut, packed chilled on ice, and dispatched within 90 minutes across Chennai.
          </p>
        </div>
      </section>

      <section className="screen-section" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          {!confirmedOrder ? (
            <div id="checkoutFlowArea" className="row g-4 align-items-start">
              {/* Left: Delivery & Payment Details */}
              <div className="col-12 col-lg-7">
                <form id="checkoutPayForm" className="d-flex flex-column gap-4" onSubmit={handlePlaceOrder}>
                  <div className="surface-card p-4 reveal-target">
                    <h2 className="h4 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                      1. Delivery &amp; Cleaning Details
                    </h2>
                    <div className="row g-3">
                      <div className="col-12 col-sm-6">
                        <label className="form-label small fw-semibold" htmlFor="payName">
                          Full Name
                        </label>
                        <input
                          id="payName"
                          type="text"
                          className="form-control rounded-3"
                          placeholder="e.g., Ramesh Kumar"
                          required
                          value={payName}
                          onChange={(e) => setPayName(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-6">
                        <label className="form-label small fw-semibold" htmlFor="payPhone">
                          Mobile / WhatsApp
                        </label>
                        <input
                          id="payPhone"
                          type="tel"
                          className="form-control rounded-3"
                          placeholder="+91 86086 08292"
                          required
                          value={payPhone}
                          onChange={(e) => setPayPhone(e.target.value)}
                        />
                      </div>
                      <div className="col-12">
                        <label className="form-label small fw-semibold" htmlFor="payAddress">
                          Street Address &amp; Landmark
                        </label>
                        <input
                          id="payAddress"
                          type="text"
                          className="form-control rounded-3"
                          placeholder="Flat / Door No, Street, Chintadripet, Chennai"
                          required
                          value={payAddress}
                          onChange={(e) => setPayAddress(e.target.value)}
                        />
                      </div>
                      <div className="col-6">
                        <label className="form-label small fw-semibold" htmlFor="payPin">
                          Pincode
                        </label>
                        <input
                          id="payPin"
                          type="text"
                          className="form-control rounded-3"
                          required
                          value={payPin}
                          onChange={(e) => setPayPin(e.target.value)}
                        />
                      </div>
                      <div className="col-6">
                        <label className="form-label small fw-semibold" htmlFor="paySlot">
                          Delivery Slot
                        </label>
                        <select
                          id="paySlot"
                          className="form-select rounded-3"
                          value={paySlot}
                          onChange={(e) => setPaySlot(e.target.value)}
                        >
                          <option>Express 90-Min Chilled Delivery</option>
                          <option>Morning Dawn Slot (6:30 AM – 8:30 AM)</option>
                          <option>Evening Fresh Catch (5:00 PM – 7:00 PM)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="surface-card p-4 reveal-target">
                    <h2 className="h4 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                      2. Select Payment Method
                    </h2>
                    <div className="row g-2 mb-3" id="paymentMethodTabs">
                      {[
                        { id: "upi", title: "UPI / QR", sub: "GPay / PhonePe" },
                        { id: "card", title: "Card", sub: "Credit / Debit" },
                        { id: "netbanking", title: "NetBanking", sub: "All Indian Banks" },
                        { id: "cod", title: "Cash on Delivery", sub: "Pay at Doorstep" }
                      ].map((pm) => (
                        <div key={pm.id} className="col-6 col-sm-3">
                          <div
                            className={`pay-method-card text-center${selectedMethod === pm.id ? " active" : ""}`}
                            onClick={() => setSelectedMethod(pm.id)}
                          >
                            <div className="fw-bold small" style={{ color: "var(--obsidian)" }}>
                              {pm.title}
                            </div>
                            <small style={{ color: "var(--text-muted)", fontSize: "0.72rem" }}>{pm.sub}</small>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3 rounded-3 border" id="pmDetailsPanel" style={{ background: "var(--cream-card)" }}>
                      {selectedMethod === "upi" && (
                        <>
                          <label className="form-label small fw-semibold" htmlFor="upiIdInput">
                            Enter UPI ID
                          </label>
                          <input
                            id="upiIdInput"
                            type="text"
                            className="form-control rounded-3"
                            placeholder="yourname@okaxis / mobile@ybl"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                          />
                          <small className="d-block mt-1" style={{ color: "var(--text-muted)" }}>
                            Instant UPI collect request sent to your app on Pay Now.
                          </small>
                        </>
                      )}
                      {selectedMethod === "card" && (
                        <div className="row g-2">
                          <div className="col-12">
                            <input type="text" className="form-control rounded-3" placeholder="Card Number (16 digits)" maxLength={19} />
                          </div>
                          <div className="col-6">
                            <input type="text" className="form-control rounded-3" placeholder="MM / YY" maxLength={7} />
                          </div>
                          <div className="col-6">
                            <input type="password" className="form-control rounded-3" placeholder="CVV" maxLength={4} />
                          </div>
                        </div>
                      )}
                      {selectedMethod === "netbanking" && (
                        <select className="form-select rounded-3">
                          <option>HDFC Bank</option>
                          <option>ICICI Bank</option>
                          <option>State Bank of India (SBI)</option>
                          <option>Axis Bank</option>
                          <option>Kotak Mahindra Bank</option>
                        </select>
                      )}
                      {selectedMethod === "cod" && (
                        <div className="small fw-semibold" style={{ color: "var(--obsidian)" }}>
                          Pay via Cash or UPI QR directly at your doorstep upon delivery.
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn-primary-brand w-100 justify-content-center py-3 fs-6"
                    id="payNowBtn"
                    disabled={!cartRows.length || submitting}
                  >
                    {!cartRows.length
                      ? "Add Items to Pay"
                      : submitting
                      ? "Processing Order..."
                      : `Pay ₹${total} & Place Order →`}
                  </button>
                </form>
              </div>

              {/* Right: Order Summary */}
              <div className="col-12 col-lg-5 reveal-target">
                <div className="surface-card p-4">
                  <h2 className="h4 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                    Order Summary
                  </h2>
                  <div id="checkoutItemsList" className="d-flex flex-column gap-2 mb-3">
                    {!cartRows.length ? (
                      <div className="text-center py-3 small" style={{ color: "var(--text-muted)" }}>
                        Your cart is empty.{" "}
                        <Link to="/shop" className="fw-bold text-decoration-underline">
                          Add seafood
                        </Link>
                      </div>
                    ) : (
                      cartRows.map(({ item, p, line }) => (
                        <div key={p.id} className="d-flex align-items-center justify-content-between gap-2 p-2 rounded-3 border bg-white">
                          <div className="d-flex align-items-center gap-2">
                            <img
                              src={resolveAssetUrl(p.image || getFallbackImage(p, "product"))}
                              alt={p.name}
                              style={{ width: "48px", height: "38px", objectFit: "contain", mixBlendMode: "multiply" }}
                              onError={(e) => applyImageFallback(e, getFallbackImage(p, "product"))}
                            />
                            <div>
                              <div className="fw-semibold small" style={{ color: "var(--obsidian)" }}>
                                {p.name}
                              </div>
                              <small style={{ color: "var(--text-muted)" }}>
                                {item.qty} &times; ₹{p.price}
                              </small>
                            </div>
                          </div>
                          <strong className="small" style={{ color: "var(--crimson-dark)" }}>
                            ₹{line}
                          </strong>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="input-group input-group-sm mb-3">
                    <input
                      id="promoCodeInput"
                      type="text"
                      className="form-control rounded-start-pill px-3"
                      placeholder="Promo code (try FRESH10)"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-dark rounded-end-pill px-3 fw-semibold"
                      id="applyPromoBtn"
                      onClick={handleApplyPromo}
                    >
                      Apply
                    </button>
                  </div>

                  <div className="border-top pt-3 d-flex flex-column gap-2 small">
                    <div className="d-flex justify-content-between">
                      <span style={{ color: "var(--text-muted)" }}>Items Subtotal</span>
                      <strong id="coSubtotal">₹{subtotal}</strong>
                    </div>
                    {disc > 0 && (
                      <div className="d-flex justify-content-between text-success" id="coDiscountRow">
                        <span>Promo Discount (FRESH10)</span>
                        <strong id="coDiscount">-₹{disc}</strong>
                      </div>
                    )}
                    <div className="d-flex justify-content-between">
                      <span style={{ color: "var(--text-muted)" }}>Ice-Pack Delivery</span>
                      <strong id="coDelivery">
                        {!cartRows.length ? "₹0" : delivery === 0 ? "FREE" : `₹${delivery}`}
                      </strong>
                    </div>
                    <div className="d-flex justify-content-between border-top pt-2 fs-5" style={{ color: "var(--obsidian)" }}>
                      <strong>Total Payable</strong>
                      <strong id="coTotal" style={{ color: "var(--crimson-dark)" }}>
                        ₹{total}
                      </strong>
                    </div>
                  </div>

                  <div className="text-center mt-2 small" style={{ color: "var(--text-muted)" }}>
                    100% Freshness Guarantee &bull; Secure Encrypted Checkout
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div id="orderConfirmedBox" className="surface-card p-5 text-center mx-auto" style={{ maxWidth: "620px" }}>
              <div
                className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
                style={{ width: "68px", height: "68px", background: "#dcfce7", color: "#15803d", fontSize: "2rem" }}
              >
                &#10003;
              </div>
              <h2 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                Order Confirmed!
              </h2>
              <p className="mb-3" style={{ color: "var(--text-muted)" }} id="confirmedSummaryText">
                Thank you, {confirmedOrder.customer}! Order {confirmedOrder.id} (₹{confirmedOrder.total} via{" "}
                {confirmedOrder.method}) is confirmed and being packed on fresh ice.
              </p>
              <div
                className="p-3 rounded-3 mb-4 small"
                style={{ background: "var(--cream-card)", border: "1px solid var(--border-light)" }}
              >
                Need instant delivery updates? Message our hub on WhatsApp at <strong>{brand.phone}</strong>.
              </div>
              <div className="d-flex justify-content-center flex-wrap gap-2">
                <Link to="/shop" className="btn-primary-brand">
                  Order More Seafood &rarr;
                </Link>
                <Link to="/home" className="btn btn-outline-dark rounded-pill px-4 py-2 fw-semibold">
                  Back to Home
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
