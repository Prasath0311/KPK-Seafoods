import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const EVENT_LABELS = {
  homepage_viewed: "Homepage viewed", product_viewed: "Product viewed", product_search: "Searches",
  product_added_to_cart: "Added to cart", product_removed_from_cart: "Removed from cart",
  checkout_initiated: "Checkout started", purchase_completed: "Purchases", product_purchased: "Products purchased",
  repeat_purchase: "Repeat purchases", recommendation_clicked: "Recommendation clicks", notification_clicked: "Notification clicks"
};
const SETTING_LABELS = {
  abandon_after_minutes: ["Mark cart abandoned after (minutes idle)", "5 - 10080"],
  recovery_expiry_days: ["Recovery link valid for (days)", "1 - 60"],
  inactive_days: ["Customer inactive after (days without an order)", "7 - 730"],
  high_value_percentile: ["High-value = top % of customers by spend", "1 - 50"],
  event_retention_days: ["Delete behaviour events after (days)", "30 - 1095"]
};
const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-");

export function useLoader(fn, deps) {
  const [state, setState] = useState({ loading: true, error: "", data: null });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    fn()
      .then((data) => setState({ loading: false, error: "", data }))
      .catch((e) => setState({ loading: false, error: e.message || "Failed to load", data: null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(load, [load]);
  return [state, load];
}

export function Status({ state, children, empty }) {
  if (state.loading) return <div className="text-muted py-3">Loading…</div>;
  if (state.error) return <div className="alert alert-danger py-2">{state.error}</div>;
  if (empty) return <div className="text-muted py-3">{empty}</div>;
  return children;
}

function Overview() {
  const [days, setDays] = useState(30);
  const [st] = useLoader(() => api.intelOverview(days), [days]);
  const d = st.data;
  return (
    <div>
      <div className="d-flex align-items-center gap-2 mb-3">
        <label className="saas-field-label mb-0" htmlFor="intelDays">Period</label>
        <select id="intelDays" className="form-select saas-input w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>
      <Status state={st}>
        {d && (
          <>
            <div className="row g-3 mb-3">
              {[
                ["Visitors who made a privacy choice", d.visitors.total],
                ["Accepted analytics", d.visitors.analytics],
                ["Accepted reminders & offers", d.visitors.marketing],
                ["Carts abandoned (open)", d.carts.abandoned],
                ["Carts recovered", d.carts.recovered],
                ["Recovery rate", d.recoveryRate === null ? "n/a" : `${d.recoveryRate}%`]
              ].map(([label, val]) => (
                <div className="col-6 col-lg-4" key={label}>
                  <div className="saas-card h-100"><div className="small text-muted">{label}</div><div className="h4 mb-0">{val}</div></div>
                </div>
              ))}
            </div>
            <div className="saas-card mb-3">
              <h3 className="h6 fw-bold">Behaviour events</h3>
              {d.events.length ? (
                <div className="table-responsive"><table className="table table-sm mb-0"><tbody>
                  {d.events.map((e) => <tr key={e.name}><td>{EVENT_LABELS[e.name] || e.name}</td><td className="text-end fw-semibold">{e.n}</td></tr>)}
                </tbody></table></div>
              ) : <div className="text-muted">No events yet. Events are recorded only for visitors who accepted analytics.</div>}
            </div>
            <ul className="small text-muted ps-3">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </Status>
    </div>
  );
}

function Segments() {
  const [st] = useLoader(() => api.intelSegments(), []);
  const [sel, setSel] = useState(null);
  const [mem, setMem] = useState({ loading: false, error: "", rows: null });
  const open = (seg) => {
    setSel(seg);
    setMem({ loading: true, error: "", rows: null });
    api.intelSegmentMembers(seg.key, seg.category)
      .then((r) => setMem({ loading: false, error: "", rows: r.members }))
      .catch((e) => setMem({ loading: false, error: e.message, rows: null }));
  };
  const all = st.data ? [...st.data.segments, ...st.data.categorySegments] : [];
  return (
    <div>
      <Status state={st}>
        <div className="row g-2 mb-3">
          {all.map((seg) => (
            <div className="col-6 col-lg-4" key={seg.key + (seg.category || "")}>
              <button type="button" onClick={() => open(seg)} className={`saas-card w-100 text-start border-0 ${sel === seg ? "border border-primary" : ""}`} style={{ cursor: "pointer" }}>
                <div className="small text-muted">{seg.label}</div>
                <div className="h4 mb-0">{seg.count}</div>
              </button>
            </div>
          ))}
        </div>
      </Status>
      {sel && (
        <div className="saas-card">
          <h3 className="h6 fw-bold mb-1">{sel.label}</h3>
          <p className="small text-muted">{sel.note}</p>
          <Status state={{ loading: mem.loading, error: mem.error }} empty={mem.rows && !mem.rows.length ? "Nobody is in this segment yet." : ""}>
            {mem.rows && (
              <div className="table-responsive"><table className="table table-sm align-middle">
                <thead><tr><th>Customer</th><th>Phone</th><th className="text-end">Orders</th><th className="text-end">Spend</th><th>Last order</th></tr></thead>
                <tbody>{mem.rows.map((r) => (
                  <tr key={r.ckey}><td>{r.name || <span className="text-muted">Anonymous visitor</span>}</td><td>{r.phone || "-"}</td>
                    <td className="text-end">{r.orders}</td><td className="text-end">₹{r.spend}</td><td>{fmtDate(r.last_order)}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </Status>
        </div>
      )}
      {st.data && <p className="small text-muted mt-3 mb-0">Segment thresholds can be changed under Settings. Customers are identified by account, or by phone number for guest orders.</p>}
    </div>
  );
}

function Carts({ showToast }) {
  const [status, setStatus] = useState("abandoned");
  const [st, reload] = useLoader(() => api.intelCarts(status), [status]);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.intelRunJobs();
      showToast(`Checked carts: ${r.abandoned} newly abandoned`);
      reload();
    } catch (e) { showToast(e.message || "Could not run"); }
    setBusy(false);
  };
  const copy = async (link) => {
    try { await navigator.clipboard.writeText(link); showToast("Recovery link copied"); }
    catch (_) { window.prompt("Copy this link", link); }
  };
  const carts = st.data ? st.data.carts : [];
  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <select className="form-select saas-input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Cart status">
          <option value="abandoned">Abandoned</option><option value="recovered">Recovered</option><option value="converted">Converted</option><option value="active">Active</option>
        </select>
        <button type="button" className="btn btn-outline-dark btn-sm rounded-pill" onClick={run} disabled={busy}>{busy ? "Checking…" : "Check for abandoned carts now"}</button>
      </div>
      <Status state={st} empty={st.data && !carts.length ? "No carts in this state." : ""}>
        <div className="table-responsive"><table className="table table-sm align-middle">
          <thead><tr><th>Customer</th><th>Items</th><th className="text-end">Value</th><th>Updated</th><th>Recovery</th></tr></thead>
          <tbody>{carts.map((c) => (
            <tr key={c.id}>
              <td>{c.name ? <>{c.name}<div className="small text-muted">{c.phone || c.email || ""}</div></> : <span className="text-muted">Anonymous (consented)</span>}</td>
              <td className="small">{(c.items || []).map((i) => `${i.id} × ${i.qty}`).join(", ")}</td>
              <td className="text-end">₹{c.total}</td>
              <td className="small">{fmtDate(c.updated_at)}</td>
              <td>
                {c.recoveryLink ? <button type="button" className="btn btn-sm btn-outline-primary rounded-pill" onClick={() => copy(c.recoveryLink)}>Copy link</button>
                  : c.status === "recovered" ? <span className="badge bg-success">Recovered {c.recovered_order_id}</span>
                  : c.status === "converted" ? <span className="badge bg-secondary">Ordered</span> : "-"}
                {c.recovery_clicked_at && c.status === "abandoned" && <div className="small text-muted">Link opened {fmtDate(c.recovery_clicked_at)}</div>}
              </td>
            </tr>))}</tbody>
        </table></div>
      </Status>
      <p className="small text-muted mb-0">No messages are sent automatically yet. Messaging channels arrive with the communication module; until then use the link manually, and only for customers who agreed to be contacted.</p>
    </div>
  );
}

function Reorder() {
  const [st] = useLoader(() => api.intelReorderDue(), []);
  const due = st.data ? st.data.due : [];
  return (
    <div>
      <p className="small text-muted">Based on each customer&apos;s own purchase gaps for a product (median of the days between orders). Confidence is low with only two purchases.</p>
      <Status state={st} empty={st.data && !due.length ? "No repeat purchases are due." : ""}>
        <div className="table-responsive"><table className="table table-sm align-middle">
          <thead><tr><th>Customer</th><th>Product</th><th>Usual gap</th><th>Since last</th><th>Confidence</th><th>In stock</th></tr></thead>
          <tbody>{due.map((d) => (
            <tr key={d.customerKey + d.productId}>
              <td>{d.name}<div className="small text-muted">{d.phone}</div></td><td>{d.productName}</td>
              <td>{d.typicalIntervalDays} days ({d.purchases} orders)</td><td>{d.daysSinceLast} days</td>
              <td><span className={`badge ${d.confidence === "good" ? "bg-success" : d.confidence === "fair" ? "bg-warning text-dark" : "bg-secondary"}`}>{d.confidence}</span></td>
              <td>{d.available ? "Yes" : "No"}</td>
            </tr>))}</tbody>
        </table></div>
      </Status>
    </div>
  );
}

function IntelSettings({ showToast, canEdit }) {
  const [st] = useLoader(() => api.intelSettings(), []);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (st.data) setForm(st.data.settings); }, [st.data]);
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await api.intelSaveSettings(form);
      setForm(r.settings);
      showToast("Settings saved");
    } catch (err) { showToast(err.message || "Could not save"); }
    setSaving(false);
  };
  return (
    <Status state={st}>
      {form && (
        <form onSubmit={save} className="saas-card" style={{ maxWidth: 560 }}>
          {Object.entries(SETTING_LABELS).map(([k, [label, range]]) => (
            <div className="mb-3" key={k}>
              <label className="saas-field-label" htmlFor={`is-${k}`}>{label}</label>
              <input id={`is-${k}`} type="number" className="form-control saas-input" value={form[k]} min={1} disabled={!canEdit}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              <small className="text-muted">Allowed: {range}</small>
            </div>
          ))}
          {canEdit ? <button type="submit" className="saas-btn-purple px-4" disabled={saving}>{saving ? "Saving…" : "Save settings"}</button>
            : <small className="text-muted">You need Settings edit access to change these.</small>}
        </form>
      )}
    </Status>
  );
}

const TABS = [["overview", "Overview"], ["segments", "Segments"], ["carts", "Abandoned carts"], ["reorder", "Repeat purchases"], ["settings", "Settings"]];

export default function IntelPanel({ showToast, canEditSettings }) {
  const [tab, setTab] = useState("overview");
  return (
    <div id="pane-intelligence">
      <div className="mb-3">
        <h1 className="saas-page-title mb-1">Customer Insights</h1>
        <p className="saas-page-sub mb-0">Behaviour, segments, abandoned carts and repeat-purchase timing, calculated from real orders and consented activity.</p>
      </div>
      <div className="d-flex flex-wrap gap-2 mb-3">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" className={`filter-pill py-1 px-3${tab === k ? " active" : ""}`} style={{ fontSize: "0.82rem" }} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === "overview" && <Overview />}
      {tab === "segments" && <Segments />}
      {tab === "carts" && <Carts showToast={showToast} />}
      {tab === "reorder" && <Reorder />}
      {tab === "settings" && <IntelSettings showToast={showToast} canEdit={canEditSettings} />}
    </div>
  );
}
