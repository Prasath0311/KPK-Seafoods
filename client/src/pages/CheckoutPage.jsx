import React, { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api, getAuthToken } from "../api/client";
import { useStore } from "../context/StoreContext";
import { WhatsAppLink } from "../components/WhatsAppConfirmModal";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { resolveAssetUrl } from "../utils/assetUrl";
import { formatOrderDate } from "../utils/dateFormat";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";
import { getVisitorId, track } from "../utils/tracker";

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { storefront, cart, user, clearCart, showToast } = useStore();
  const { products, brand } = storefront;
  const isAuthenticatedCustomer = Boolean(user && getAuthToken());

  const [payName, setPayName] = useState("");
  const [optUpdates, setOptUpdates] = useState(false);
  const [optOffers, setOptOffers] = useState(false);
  const [payPhone, setPayPhone] = useState("");
  const [payAddress, setPayAddress] = useState("");
  const [payPin, setPayPin] = useState("600002");
  const [paySlot, setPaySlot] = useState("Express 90-Min Chilled Delivery");
  const [selectedMethod, setSelectedMethod] = useState("cod");
  const [payConfig, setPayConfig] = useState({ onlineEnabled: false, sandbox: false });
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [payment, setPayment] = useState(null);
  const quoteSeq = useRef(0);
  const [upiId, setUpiId] = useState("");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoFeedback, setPromoFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  useEffect(() => {
    document.title = "Proceed to Pay — MarinaMarket / K.P.K Sea Foods";
    refreshScrollReveals();
    bind3DTilt();
  }, []);

  useEffect(() => {
    if (!isAuthenticatedCustomer) return;
    api
      .getPaymentConfig()
      .then((cfg) => {
        setPayConfig(cfg || { onlineEnabled: false, sandbox: false });
      })
      .catch(() => {});
    track("checkout_initiated");
  }, [isAuthenticatedCustomer]);

  const cartKey = JSON.stringify(cart.map((i) => [i.id, i.qty]));
  useEffect(() => {
    if (!isAuthenticatedCustomer || !cart.length) {
      setQuote(null);
      return undefined;
    }
    const seq = ++quoteSeq.current;
    setQuoting(true);
    const t = setTimeout(() => {
      api
        .quoteCart({
          items: cart.map((i) => ({ id: i.id, qty: i.qty })),
          pincode: /^\d{6}$/.test(payPin.trim()) ? payPin.trim() : undefined,
          promoCode: appliedPromo
        })
        .then((q) => {
          if (seq !== quoteSeq.current) return;
          setQuote(q);
          const promoErr = q.errors && q.errors.find((e) => e.code === "PROMO_INVALID");
          if (promoErr) {
            setAppliedPromo("");
            setPromoFeedback(promoErr.message || "Promo code is not valid");
            showToast(promoErr.message || "Promo code is not valid");
          } else {
            setPromoFeedback("");
          }
        })
        .catch(() => seq === quoteSeq.current && setQuote(null))
        .finally(() => seq === quoteSeq.current && setQuoting(false));
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticatedCustomer, cartKey, payPin, appliedPromo]);

  useEffect(() => {
    if (user) {
      if (user.name) setPayName((prev) => prev || user.name);
      if (user.phone) setPayPhone((prev) => prev || user.phone);
      if (user.address) setPayAddress((prev) => prev || user.address);
      if (user.pincode) setPayPin((prev) => prev || user.pincode);
    }
  }, [user]);

  let subtotal = 0;
  let productSavings = 0;
  const cartRows = cart
    .map((item) => {
      const p = products.find((prod) => prod.id === item.id);
      if (!p) return null;
      const unitPrice = getEffectivePrice(p);
      const line = unitPrice * item.qty;
      subtotal += line;
      productSavings += Math.max(0, Number(p.price || 0) - unitPrice) * item.qty;
      return { item, p, unitPrice, line };
    })
    .filter(Boolean);

  const freeMin = Number((brand && brand.freeDeliveryMin) || 499);
  const useQuote = Boolean(quote && quote.lines);
  const disc = useQuote ? quote.discount : 0;
  const effectiveProductSavings =
    useQuote && Number.isFinite(Number(quote.productSavings)) ? Number(quote.productSavings) : productSavings;
  const delivery = !cartRows.length ? 0 : useQuote ? quote.deliveryFee : subtotal >= freeMin ? 0 : 40;
  const total = !cartRows.length ? 0 : useQuote ? quote.total : subtotal + delivery;
  const quoteErrors = (quote && quote.errors) || [];
  const blockingErrors = quoteErrors.filter((e) => e.code !== "PROMO_INVALID");
  const eligibleOffers = quote && Array.isArray(quote.eligibleOffers) ? quote.eligibleOffers : [];
  const lockedOffers = quote && Array.isArray(quote.lockedOffers) ? quote.lockedOffers : [];
  const canSubmit = cartRows.length > 0 && !submitting && !quoting && blockingErrors.length === 0;

  const handleApplyPromo = (overrideCode) => {
    const code = String(overrideCode !== undefined ? overrideCode : promoCodeInput).trim().toUpperCase();
    if (!code) return;
    setPromoCodeInput(code);
    setPromoFeedback("");
    setAppliedPromo(code);
    showToast(`Checking ${code}…`);
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!isAuthenticatedCustomer) {
      showToast("Please sign in to proceed to payment");
      navigate("/login?redirect=/checkout");
      return;
    }
    if (!canSubmit) return;

    setSubmitting(true);
    try {
      const payload = {
        customer: payName.trim(),
        phone: payPhone.trim(),
        address: payAddress.trim(),
        pincode: payPin.trim(),
        slot: paySlot,
        promoCode: appliedPromo,
        visitorId: getVisitorId(),
        notify: { whatsappOrderUpdates: optUpdates, whatsappOffers: optOffers },
        messageToken: (() => {
          try {
            return sessionStorage.getItem("kpk_mt") || undefined;
          } catch (_) {
            return undefined;
          }
        })(),
        method: selectedMethod.toUpperCase(),
        items: cartRows.map(({ item, p, unitPrice }) => ({
          id: p.id,
          name: p.name,
          qty: item.qty,
          price: unitPrice
        }))
      };
      const created = await api.placeOrder(payload);
      clearCart();
      setConfirmedOrder(created);
      if (created.method !== "COD") {
        try {
          setPayment(await api.initiatePayment(created.id, created.phone));
        } catch (_) {
          showToast("Order placed. We could not start the payment; please contact us.");
        }
      }
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        showToast("Please sign in to complete payment");
        navigate("/login?redirect=/checkout");
        return;
      }
      showToast(err.message || "Failed to place order. Please try again.");
      setQuote(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticatedCustomer && !confirmedOrder) {
    return <Navigate to="/login?redirect=/checkout" replace />;
  }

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
                          placeholder="+91 89251 89720"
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
                        { id: "upi", title: "UPI / QR", sub: "GPay / PhonePe", online: true },
                        { id: "card", title: "Card", sub: "Credit / Debit", online: true },
                        { id: "netbanking", title: "NetBanking", sub: "All Indian Banks", online: true },
                        { id: "cod", title: "Cash / UPI on Delivery", sub: "Pay at Doorstep" }
                      ]
                        .filter((pm) => !pm.online || payConfig.onlineEnabled)
                        .map((pm) => (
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
                            Enter UPI ID (optional)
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
                            You will complete the payment securely after placing the order.
                          </small>
                        </>
                      )}
                      {selectedMethod === "card" && (
                        <div className="small fw-semibold" style={{ color: "var(--obsidian)" }}>
                          You will complete card payment securely with our payment partner after placing the order. We never store your card details.
                        </div>
                      )}
                      {selectedMethod === "netbanking" && (
                        <div className="small fw-semibold" style={{ color: "var(--obsidian)" }}>
                          You will complete NetBanking securely with our payment partner after placing the order.
                        </div>
                      )}
                      {selectedMethod === "cod" && (
                        <div className="small fw-semibold" style={{ color: "var(--obsidian)" }}>
                          Pay via Cash or UPI QR directly at your doorstep upon delivery.
                          {!payConfig.onlineEnabled && (
                            <span className="d-block mt-1 fw-normal" style={{ color: "var(--text-muted)" }}>
                              Online payment is coming soon.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mb-1 small" id="notifyOptIns">
                    <label className="d-flex gap-2 align-items-start mb-1">
                      <input
                        type="checkbox"
                        className="form-check-input mt-1"
                        checked={optUpdates}
                        onChange={(e) => setOptUpdates(e.target.checked)}
                      />
                      <span>Send me WhatsApp updates about this order (optional)</span>
                    </label>
                    <label className="d-flex gap-2 align-items-start">
                      <input
                        type="checkbox"
                        className="form-check-input mt-1"
                        checked={optOffers}
                        onChange={(e) => setOptOffers(e.target.checked)}
                      />
                      <span>Send me offers and reorder reminders on WhatsApp (optional). Reply STOP any time.</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="btn-primary-brand w-100 justify-content-center py-3 fs-6"
                    id="payNowBtn"
                    disabled={!canSubmit}
                  >
                    {!cartRows.length
                      ? "Add Items to Pay"
                      : submitting
                      ? "Processing Order..."
                      : selectedMethod === "cod"
                      ? `Place Order · ₹${total} on delivery →`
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
                      cartRows.map(({ item, p, unitPrice, line }) => (
                        <div key={p.id} className="d-flex align-items-center justify-content-between gap-2 p-2 rounded-3 border bg-white">
                          <div className="d-flex align-items-center gap-2">
                            <img
                              src={resolveAssetUrl(p.image)}
                              alt={p.name}
                              style={{ width: "48px", height: "38px", objectFit: "contain", mixBlendMode: "multiply" }}
                            />
                            <div>
                              <div className="fw-semibold small" style={{ color: "var(--obsidian)" }}>
                                {p.name}
                                {hasProductOffer(p) && (
                                  <span className="ms-1 badge bg-danger-subtle text-danger" style={{ fontSize: "0.62rem" }}>
                                    {p.offerPercent}% OFF
                                  </span>
                                )}
                              </div>
                              <small style={{ color: "var(--text-muted)" }}>
                                {item.qty} &times; ₹{unitPrice}
                                {hasProductOffer(p) && (
                                  <span className="text-decoration-line-through ms-1">₹{p.price}</span>
                                )}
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

                  {blockingErrors.length > 0 && (
                    <div className="alert alert-warning small py-2 mb-3" role="alert">
                      {blockingErrors.map((e, i) => (
                        <div key={i}>{e.message}</div>
                      ))}
                    </div>
                  )}

                  <div className="input-group input-group-sm mb-2">
                    <input
                      id="promoCodeInput"
                      type="text"
                      className="form-control rounded-start-pill px-3"
                      placeholder="Enter offer or promo code"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value)}
                    />
                    {appliedPromo && (
                      <button
                        type="button"
                        className="btn btn-outline-secondary px-2"
                        onClick={() => {
                          setAppliedPromo("");
                          setPromoCodeInput("");
                          setPromoFeedback("");
                        }}
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-dark rounded-end-pill px-3 fw-semibold"
                      id="applyPromoBtn"
                      onClick={() => handleApplyPromo()}
                    >
                      Apply
                    </button>
                  </div>

                  {promoFeedback && (
                    <div className="alert alert-danger py-2 px-3 small mb-2" role="alert">
                      {promoFeedback}
                    </div>
                  )}

                  {eligibleOffers.length > 0 && (
                    <div className="mb-2">
                      <div className="small fw-semibold mb-1" style={{ color: "var(--obsidian)", fontSize: "0.75rem" }}>
                        Your Eligible Offer Codes:
                      </div>
                      <div className="d-flex flex-wrap gap-1">
                        {eligibleOffers.map((of) => {
                          const isApplied = appliedPromo === of.code;
                          return (
                            <button
                              key={of.id || of.code}
                              type="button"
                              onClick={() => handleApplyPromo(of.code)}
                              className={`btn btn-sm rounded-pill px-2 py-1 ${
                                isApplied ? "btn-success" : "btn-outline-danger"
                              }`}
                              style={{ fontSize: "0.72rem" }}
                              title={of.title}
                            >
                              <strong>{of.code}</strong> &bull; {of.discountPercent}% OFF
                              {of.scope === "customer"
                                ? " (Exclusive)"
                                : of.scope === "new_user"
                                ? " (New User)"
                                : ""}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {lockedOffers.length > 0 && (
                    <div
                      className="p-2 rounded-3 mb-3 border"
                      style={{ background: "#fffbeb", borderColor: "rgba(217, 119, 6, 0.35)", fontSize: "0.76rem" }}
                    >
                      <div className="fw-bold" style={{ color: "#92400e" }}>
                        Unlock More Offer Codes:
                      </div>
                      {lockedOffers.slice(0, 2).map((lo) => (
                        <div key={lo.id} className="mt-1" style={{ color: "#78350f" }}>
                          {lo.hint}{" "}
                          <Link to="/shop" className="fw-bold text-decoration-underline" style={{ color: "#9a1b2d" }}>
                            Add items &rarr;
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border-top pt-3 d-flex flex-column gap-2 small">
                    <div className="d-flex justify-content-between">
                      <span style={{ color: "var(--text-muted)" }}>Items Subtotal</span>
                      <strong id="coSubtotal">₹{subtotal}</strong>
                    </div>
                    {effectiveProductSavings > 0 && (
                      <div className="d-flex justify-content-between text-success">
                        <span>Product Offer Savings</span>
                        <strong>-₹{effectiveProductSavings} saved</strong>
                      </div>
                    )}
                    {disc > 0 && (
                      <div className="d-flex justify-content-between text-success" id="coDiscountRow">
                        <span>Promo Discount ({(quote && quote.promoCode) || appliedPromo || "FRESH10"})</span>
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
                Thank you, {confirmedOrder.customer}! Order {confirmedOrder.id} (₹{confirmedOrder.total},{" "}
                {confirmedOrder.method === "COD" ? "pay on delivery" : `payment ${confirmedOrder.paymentStatus || confirmedOrder.method}`}) placed{" "}
                <strong>{formatOrderDate(confirmedOrder)}</strong> is confirmed and being packed on fresh ice.
              </p>
              {payment && payment.sandbox && confirmedOrder.paymentStatus !== "paid" && (
                <div className="p-3 rounded-3 mb-3 small border border-warning" style={{ background: "#fff8e6" }}>
                  <strong>Sandbox payment (no real money).</strong>
                  <div className="d-flex justify-content-center gap-2 mt-2">
                    {[
                      ["success", "Simulate success"],
                      ["fail", "Simulate failure"]
                    ].map(([outcome, label]) => (
                      <button
                        key={outcome}
                        type="button"
                        className="btn btn-sm btn-outline-dark rounded-pill"
                        onClick={async () => {
                          try {
                            await api.simulatePayment(payment.paymentId, confirmedOrder.phone, outcome);
                            const v = await api.verifyPayment(payment.paymentId, confirmedOrder.phone);
                            setConfirmedOrder((o) => ({ ...o, paymentStatus: v.paymentStatus }));
                            showToast(`Payment ${v.paymentStatus}`);
                          } catch (err) {
                            showToast(err.message || "Payment check failed");
                          }
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div
                className="p-3 rounded-3 mb-4 small"
                style={{ background: "var(--cream-card)", border: "1px solid var(--border-light)" }}
              >
                Need instant delivery updates? Message our hub on WhatsApp at{" "}
                <WhatsAppLink
                  text={`Hello MarinaMarket! I would like instant delivery updates for order ${confirmedOrder?.id || ""}.`}
                  contextLabel={confirmedOrder?.id ? `Order ${confirmedOrder.id} Updates` : "Delivery Updates on WhatsApp"}
                  style={{ color: "var(--obsidian)", fontWeight: 700, textDecoration: "underline" }}
                >
                  {brand.phone}
                </WhatsAppLink>
                .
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
