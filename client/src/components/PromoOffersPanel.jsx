import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { formatOfferValidityLabel } from "../utils/pricing";

function formatYmd(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysYmd(days) {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, Math.floor(Number(days) || 1)));
  return formatYmd(d);
}

export default function PromoOffersPanel({
  customers = [],
  canEdit = false,
  canDelete = false,
  showToast,
  askConfirm,
  presetCustomer = null,
  onClearPreset,
  refreshToken = 0,
  onOffersChanged
}) {
  const formRef = useRef(null);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [scope, setScope] = useState("customer"); // customer | threshold | new_user
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [discountPercent, setDiscountPercent] = useState("15");
  const [customerId, setCustomerId] = useState("");
  const [minProductsQty, setMinProductsQty] = useState("3");
  const [minPurchaseAmount, setMinPurchaseAmount] = useState("1000");

  // Offer validity controls: Valid Anytime vs Valid Days / Up-to Date
  const [validityMode, setValidityMode] = useState("anytime"); // anytime | dated
  const [validDays, setValidDays] = useState("7");
  const [validUntilDate, setValidUntilDate] = useState(() => addDaysYmd(7));

  const todayYmd = formatYmd(new Date());

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.getAdminOffers();
      setOffers(Array.isArray(list) ? list : []);
    } catch (_) {
      setOffers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOffers();
  }, [loadOffers, refreshToken]);

  useEffect(() => {
    if (presetCustomer && presetCustomer.id) {
      setScope("customer");
      setCustomerId(String(presetCustomer.id));
      const shortName = String(presetCustomer.name || "VIP")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "")
        .slice(0, 6);
      setCode(`${shortName || "VIP"}${discountPercent || 15}`);
      setTitle(`Special ${discountPercent || 15}% OFF for ${presetCustomer.name}`);
      if (formRef.current && typeof formRef.current.scrollIntoView === "function") {
        formRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [presetCustomer]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDaysChange = (val) => {
    const clean = val.replace(/\D+/g, "");
    setValidDays(clean);
    const num = Math.floor(Number(clean) || 0);
    if (num >= 1 && num <= 3650) {
      setValidUntilDate(addDaysYmd(num));
    }
  };

  const handleUntilDateChange = (ymd) => {
    setValidUntilDate(ymd);
    if (ymd) {
      const target = new Date(`${ymd}T23:59:59.999`);
      const diffDays = Math.max(1, Math.ceil((target.getTime() - Date.now()) / 86400000));
      setValidDays(String(diffDays));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || saving) return;

    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, "");
    const pct = Math.floor(Number(discountPercent) || 0);
    if (!/^[A-Z0-9_-]{3,24}$/.test(cleanCode)) {
      if (showToast) showToast("Offer code must be 3–24 letters or numbers");
      return;
    }
    if (pct < 1 || pct > 90) {
      if (showToast) showToast("Offer percentage must be between 1% and 90%");
      return;
    }
    if (scope === "customer" && !customerId) {
      if (showToast) showToast("Please select a customer for this personal offer code");
      return;
    }
    const qtyVal = Math.max(0, Math.floor(Number(minProductsQty) || 0));
    const amtVal = Math.max(0, Math.floor(Number(minPurchaseAmount) || 0));
    if (scope === "threshold" && qtyVal === 0 && amtVal === 0) {
      if (showToast) showToast("Enter a minimum products quantity or minimum purchase amount (₹)");
      return;
    }
    if (validityMode === "dated") {
      if (!validUntilDate || validUntilDate < todayYmd) {
        if (showToast) showToast("Choose a valid expiry date (today or future)");
        return;
      }
    }

    setSaving(true);
    try {
      const validityPayload =
        validityMode === "anytime"
          ? { validAnytime: true }
          : {
              validAnytime: false,
              validDays: Math.max(1, Math.floor(Number(validDays) || 1)),
              validUntil: validUntilDate
            };

      const basePayload =
        scope === "customer"
          ? {
              code: cleanCode,
              title: title.trim() || `Exclusive ${pct}% OFF`,
              discountPercent: pct,
              scope: "customer",
              customerId,
              active: true
            }
          : scope === "new_user"
          ? {
              code: cleanCode,
              title: title.trim() || `New User Welcome ${pct}% OFF`,
              discountPercent: pct,
              scope: "new_user",
              active: true
            }
          : {
              code: cleanCode,
              title: title.trim() || `Milestone ${pct}% OFF`,
              discountPercent: pct,
              scope: "threshold",
              minProductsQty: qtyVal,
              minPurchaseAmount: amtVal,
              active: true
            };

      const created = await api.createAdminOffer({ ...basePayload, ...validityPayload });
      setOffers((prev) => [created, ...prev]);
      setCode("");
      setTitle("");
      if (onClearPreset) onClearPreset();
      if (onOffersChanged) onOffersChanged();
      if (showToast) showToast(`Offer code ${created.code} (${created.discountPercent}% OFF) created!`);
    } catch (err) {
      if (showToast) showToast(err.message || "Could not create offer code");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (offer) => {
    if (!canEdit) return;
    try {
      const updated = await api.updateAdminOffer(offer.id, { active: !offer.active });
      setOffers((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      if (onOffersChanged) onOffersChanged();
      if (showToast) showToast(`${updated.code} is now ${updated.active ? "Active" : "Paused"}`);
    } catch (err) {
      if (showToast) showToast(err.message || "Failed to update offer status");
    }
  };

  const handleDeleteOffer = (offer) => {
    if (!canDelete) return;
    const execDelete = async () => {
      try {
        await api.deleteAdminOffer(offer.id);
        setOffers((prev) => prev.filter((o) => o.id !== offer.id));
        if (onOffersChanged) onOffersChanged();
        if (showToast) showToast(`Offer code ${offer.code} removed`);
      } catch (err) {
        if (showToast) showToast(err.message || "Failed to delete offer");
      }
    };
    if (askConfirm) {
      askConfirm({
        title: "Delete Offer Code?",
        message: `Remove offer code "${offer.code}" (${offer.discountPercent}% OFF)?`,
        confirmLabel: "OK, Remove",
        onConfirm: execDelete
      });
    } else {
      execDelete();
    }
  };

  return (
    <div className="saas-card mt-4" ref={formRef}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <div>
          <h2 className="h6 fw-bold mb-1 text-dark">
            Offer Codes &amp; New User / Purchase Rewards
          </h2>
          <p className="small text-muted mb-0">
            Create personal customer codes, purchase-threshold rewards, or New User offers with configurable valid days (appears on storefront only until expiry, or Valid Anytime).
          </p>
        </div>
        <span className="saas-live-pill">
          {offers.filter((o) => o.active && !o.isExpired).length} Live
        </span>
      </div>

      {canEdit && (
        <form onSubmit={handleSubmit} className="p-3 rounded-4 border mb-3" style={{ background: "var(--cream-card)" }}>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <div className="btn-group btn-group-sm flex-wrap" role="group" aria-label="Offer Type">
              <button
                type="button"
                className={`btn fw-semibold ${scope === "customer" ? "btn-danger" : "btn-outline-secondary bg-white"}`}
                onClick={() => setScope("customer")}
              >
                Customer-Specific Code
              </button>
              <button
                type="button"
                className={`btn fw-semibold ${scope === "threshold" ? "btn-danger" : "btn-outline-secondary bg-white"}`}
                onClick={() => setScope("threshold")}
              >
                Qty / Amount Threshold
              </button>
              <button
                type="button"
                className={`btn fw-semibold ${scope === "new_user" ? "btn-danger" : "btn-outline-secondary bg-white"}`}
                onClick={() => {
                  setScope("new_user");
                  if (!code) setCode("WELCOME20");
                  if (!title) setTitle("First Catch Welcome Offer");
                }}
              >
                New User Offer
              </button>
            </div>
            {presetCustomer && scope === "customer" && (
              <button
                type="button"
                className="btn btn-sm btn-link text-decoration-none p-0"
                onClick={() => {
                  setCustomerId("");
                  setCode("");
                  setTitle("");
                  if (onClearPreset) onClearPreset();
                }}
              >
                Clear selected customer
              </button>
            )}
          </div>

          <div className="row g-2 align-items-end">
            <div className="col-6 col-md-3">
              <label className="saas-field-label" htmlFor="promoOfferCode">
                Offer Code *
              </label>
              <input
                id="promoOfferCode"
                type="text"
                className="form-control saas-input text-uppercase fw-bold"
                placeholder={
                  scope === "customer" ? "e.g. VIP20" : scope === "new_user" ? "e.g. NEW20" : "e.g. BULK15"
                }
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
              />
            </div>

            <div className="col-6 col-md-2">
              <label className="saas-field-label" htmlFor="promoOfferPct">
                Offer % *
              </label>
              <input
                id="promoOfferPct"
                type="number"
                min="1"
                max="90"
                className="form-control saas-input"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                required
              />
            </div>

            {scope === "customer" && (
              <div className="col-12 col-md-4">
                <label className="saas-field-label" htmlFor="promoOfferCust">
                  Exclusive Customer *
                </label>
                <select
                  id="promoOfferCust"
                  className="form-select saas-input"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                >
                  <option value="">Select Registered Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email}) — {c.ordersCount || 0} orders
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scope === "threshold" && (
              <>
                <div className="col-6 col-md-2">
                  <label className="saas-field-label" htmlFor="promoMinQty">
                    Min Products Qty
                  </label>
                  <input
                    id="promoMinQty"
                    type="number"
                    min="0"
                    max="100000"
                    className="form-control saas-input"
                    placeholder="e.g. 5"
                    value={minProductsQty}
                    onChange={(e) => setMinProductsQty(e.target.value)}
                  />
                </div>
                <div className="col-6 col-md-2">
                  <label className="saas-field-label" htmlFor="promoMinAmt">
                    Min Purchase (₹)
                  </label>
                  <input
                    id="promoMinAmt"
                    type="number"
                    min="0"
                    max="10000000"
                    className="form-control saas-input"
                    placeholder="e.g. 1500"
                    value={minPurchaseAmount}
                    onChange={(e) => setMinPurchaseAmount(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className={`col-12 ${scope === "new_user" ? "col-md-7" : "col-md-3"}`}>
              <label className="saas-field-label" htmlFor="promoOfferTitle">
                Offer Title / Label
              </label>
              <input
                id="promoOfferTitle"
                type="text"
                className="form-control saas-input"
                placeholder={
                  scope === "new_user" ? "e.g. New User Welcome Deal" : "e.g. Weekend Seafood Reward"
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            {/* Validity Window Row (Valid Anytime OR Valid Days / Up-to Date) */}
            <div className="col-12 mt-2">
              <div className="p-2 rounded-3 border bg-white">
                <div className="row g-2 align-items-end">
                  <div className="col-12 col-md-4">
                    <label className="saas-field-label mb-1">Offer Duration / Validity</label>
                    <div className="btn-group btn-group-sm w-100" role="group" aria-label="Offer Validity Mode">
                      <button
                        type="button"
                        className={`btn fw-semibold ${
                          validityMode === "anytime" ? "btn-dark" : "btn-outline-secondary"
                        }`}
                        onClick={() => setValidityMode("anytime")}
                      >
                        Valid Anytime
                      </button>
                      <button
                        type="button"
                        className={`btn fw-semibold ${
                          validityMode === "dated" ? "btn-dark" : "btn-outline-secondary"
                        }`}
                        onClick={() => setValidityMode("dated")}
                      >
                        Valid Days / Up-to Date
                      </button>
                    </div>
                  </div>

                  {validityMode === "dated" ? (
                    <>
                      <div className="col-6 col-md-3">
                        <label className="saas-field-label mb-1" htmlFor="promoValidDays">
                          Valid For (Days)
                        </label>
                        <input
                          id="promoValidDays"
                          type="number"
                          min="1"
                          max="3650"
                          className="form-control form-control-sm saas-input"
                          value={validDays}
                          onChange={(e) => handleDaysChange(e.target.value)}
                          required
                        />
                      </div>
                      <div className="col-6 col-md-5">
                        <label className="saas-field-label mb-1" htmlFor="promoValidUntil">
                          Appears on Storefront Up To Date
                        </label>
                        <input
                          id="promoValidUntil"
                          type="date"
                          min={todayYmd}
                          className="form-control form-control-sm saas-input"
                          value={validUntilDate}
                          onChange={(e) => handleUntilDateChange(e.target.value)}
                          required
                        />
                      </div>
                    </>
                  ) : (
                    <div className="col-12 col-md-8 d-flex align-items-center">
                      <small className="text-muted">
                        <strong>Valid Anytime:</strong> No expiry date — stays active continuously until you pause or delete it.
                      </small>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="col-12 d-flex justify-content-between align-items-center flex-wrap gap-2 pt-1">
              <small className="text-muted">
                {scope === "new_user"
                  ? "Shown automatically on Home Offer Popover, Shop & Checkout ONLY while valid up to date (or Valid Anytime), and redeemable only by new customers (0 prior orders)."
                  : scope === "customer"
                  ? "Strictly private: only this selected customer can view or use the code at Checkout."
                  : "Unlocked when a customer's purchased items >= Min Qty OR purchase amount >= Min ₹."}
              </small>
              <button type="submit" disabled={saving} className="saas-btn-purple py-2 px-3">
                {saving ? "Saving..." : "+ Add Offer Code"}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-center py-3 small text-muted">Loading offer codes...</div>
      ) : !offers.length ? (
        <div className="text-center py-3 small text-muted">No offer codes configured yet.</div>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm table-hover saas-table mb-0">
            <thead>
              <tr>
                <th>Code</th>
                <th>Offer</th>
                <th>Target / Eligibility</th>
                <th>Validity</th>
                <th>Status</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {offers.map((o) => {
                const validityText = formatOfferValidityLabel(o);
                return (
                  <tr key={o.id}>
                    <td>
                      <strong className="text-dark">{o.code}</strong>
                      {o.title && <div className="small text-muted">{o.title}</div>}
                    </td>
                    <td>
                      <span className="badge rounded-pill text-bg-danger">{o.discountPercent}% OFF</span>
                    </td>
                    <td className="small">
                      {o.scope === "new_user" ? (
                        <span>
                          <span className="badge rounded-pill bg-success-subtle text-success border border-success-subtle me-1">
                            New Users
                          </span>
                          First-order storefront offer
                        </span>
                      ) : o.scope === "customer" ? (
                        <span>
                          <span className="badge rounded-pill text-bg-dark me-1">Customer Only</span>
                          {o.customerName || "Member"} ({o.customerEmail})
                        </span>
                      ) : o.minProductsQty > 0 || o.minPurchaseAmount > 0 ? (
                        <span>
                          <span className="badge rounded-pill bg-warning text-dark me-1">Threshold</span>
                          {[
                            o.minProductsQty > 0 ? `Qty >= ${o.minProductsQty} items` : "",
                            o.minPurchaseAmount > 0 ? `Spent >= ₹${o.minPurchaseAmount.toLocaleString("en-IN")}` : ""
                          ]
                            .filter(Boolean)
                            .join(" OR ")}
                        </span>
                      ) : (
                        <span className="text-muted">All Customers</span>
                      )}
                    </td>
                    <td className="small">
                      <span
                        className={`badge rounded-pill ${
                          o.isExpired
                            ? "text-bg-secondary"
                            : o.validUntil
                            ? "bg-info-subtle text-dark border border-info-subtle"
                            : "bg-light text-dark border"
                        }`}
                      >
                        {validityText}
                      </span>
                      {o.validDays && !o.isExpired ? (
                        <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                          ({o.validDays} day window)
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(o)}
                          className={`btn btn-sm rounded-pill px-2 py-0 ${
                            o.active ? "btn-success" : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.72rem" }}
                        >
                          {o.active ? "Active" : "Paused"}
                        </button>
                      ) : (
                        <span className={`badge ${o.active ? "text-bg-success" : "text-bg-secondary"}`}>
                          {o.active ? "Active" : "Paused"}
                        </span>
                      )}
                    </td>
                    <td className="text-end">
                      {canDelete && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger rounded-3 py-0 px-2"
                          style={{ fontSize: "0.75rem" }}
                          onClick={() => handleDeleteOffer(o)}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
