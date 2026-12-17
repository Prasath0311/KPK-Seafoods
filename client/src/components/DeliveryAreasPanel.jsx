import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const EMPTY = { pincode: "", areaName: "", city: "", deliveryFee: "", minOrder: "" };

// Admin panel to configure serviceable pincodes. While no areas exist, delivery is unrestricted.
// Rendered inside the settings <form>, so it must not use <form> or submit buttons.
export default function DeliveryAreasPanel({ canEdit, canDelete, showToast }) {
  const [areas, setAreas] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      setAreas(await api.getDeliveryAreas());
    } catch (err) {
      setError(err.message || "Could not load delivery areas");
      setAreas([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (area) => {
    if (!/^\d{6}$/.test(String(area.pincode).trim())) {
      showToast("Pincode must be exactly 6 digits");
      return;
    }
    setSaving(true);
    try {
      await api.saveDeliveryArea(String(area.pincode).trim(), {
        areaName: area.areaName,
        city: area.city,
        deliveryFee: area.deliveryFee === "" ? null : area.deliveryFee,
        minOrder: area.minOrder === "" ? null : area.minOrder,
        active: area.active !== false
      });
      setDraft(EMPTY);
      await load();
      showToast("Delivery area saved");
    } catch (err) {
      showToast(err.message || "Could not save delivery area");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (pincode) => {
    if (!window.confirm(`Remove ${pincode}? Customers there will no longer be able to order.`)) return;
    try {
      await api.deleteDeliveryArea(pincode);
      await load();
    } catch (err) {
      showToast(err.message || "Could not remove area");
    }
  };

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="saas-card" id="deliveryAreasCard">
      <h2 className="h6 fw-bold mb-1 text-dark">Delivery Areas</h2>
      <p className="small text-muted">
        {areas && areas.some((a) => a.active)
          ? "Only the active pincodes below can place orders."
          : "No areas configured: we currently accept orders for every pincode. Add a pincode to start restricting delivery."}
      </p>
      {error && <div className="alert alert-danger small py-2">{error}</div>}
      {areas === null ? (
        <div className="small text-muted">Loading…</div>
      ) : areas.length === 0 ? (
        <div className="small text-muted mb-3">No delivery areas yet.</div>
      ) : (
        <div className="table-responsive mb-3">
          <table className="table table-sm align-middle mb-0">
            <thead>
              <tr>
                <th>Pincode</th>
                <th>Area</th>
                <th>Fee (₹)</th>
                <th>Min order (₹)</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => (
                <tr key={a.pincode}>
                  <td className="fw-semibold">{a.pincode}</td>
                  <td>{[a.areaName, a.city].filter(Boolean).join(", ") || "—"}</td>
                  <td>{a.deliveryFee ?? "default"}</td>
                  <td>{a.minOrder ?? "—"}</td>
                  <td>
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={a.active}
                      disabled={!canEdit}
                      aria-label={`Active ${a.pincode}`}
                      onChange={(e) => save({ ...a, active: e.target.checked })}
                    />
                  </td>
                  <td className="text-end">
                    {canDelete && (
                      <button type="button" className="btn btn-sm btn-outline-danger rounded-pill" onClick={() => remove(a.pincode)}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && (
        <div className="row g-2 align-items-end">
          <div className="col-6 col-md-2">
            <label className="saas-field-label" htmlFor="daPin">Pincode</label>
            <input id="daPin" className="form-control saas-input" inputMode="numeric" maxLength={6} value={draft.pincode} onChange={set("pincode")} />
          </div>
          <div className="col-6 col-md-3">
            <label className="saas-field-label" htmlFor="daArea">Area</label>
            <input id="daArea" className="form-control saas-input" value={draft.areaName} onChange={set("areaName")} />
          </div>
          <div className="col-6 col-md-2">
            <label className="saas-field-label" htmlFor="daCity">City</label>
            <input id="daCity" className="form-control saas-input" value={draft.city} onChange={set("city")} />
          </div>
          <div className="col-3 col-md-2">
            <label className="saas-field-label" htmlFor="daFee">Fee ₹</label>
            <input id="daFee" type="number" min="0" className="form-control saas-input" placeholder="default" value={draft.deliveryFee} onChange={set("deliveryFee")} />
          </div>
          <div className="col-3 col-md-1">
            <label className="saas-field-label" htmlFor="daMin">Min ₹</label>
            <input id="daMin" type="number" min="0" className="form-control saas-input" value={draft.minOrder} onChange={set("minOrder")} />
          </div>
          <div className="col-12 col-md-2">
            <button type="button" className="btn btn-dark rounded-pill w-100 fw-semibold" disabled={saving} onClick={() => save(draft)}>
              {saving ? "Saving…" : "Add / Update"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
