import React, { useMemo, useState } from "react";
import { api } from "../api/client";
import { Status, useLoader } from "./IntelPanel";

const PRESETS = [["today", "Today"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["custom", "Custom"]];
const BASIS = {
  actual: ["success", "Actual"],
  tracked: ["warning text-dark", "Partial: consenting visitors only"],
  historical: ["info text-dark", "Historical average, not a forecast"],
  "needs-input": ["secondary", "Needs your input"]
};
const CH = { whatsapp: "WhatsApp", push: "Browser push", email: "Email" };
const SPEND_CH = { meta_ads: "Meta ads", google_ads: "Google ads", whatsapp: "WhatsApp", influencer: "Influencer", offline: "Offline", other: "Other" };

const inr = (n) => (n === null || n === undefined ? "—" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const num = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-IN"));
const pctv = (n) => (n === null || n === undefined ? "—" : `${n}%`);
const fmtDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const todayIst = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const fmtValue = (k) => (k.unit === "inr" ? inr(k.value) : k.unit === "percent" ? pctv(k.value) : num(k.value));

function Delta({ k }) {
  const v = k.unit === "percent" ? k.changePoints : k.changePct;
  if (v === null || v === undefined) return <span className="text-muted small">no comparison</span>;
  if (v === 0) return <span className="text-muted small">no change</span>;
  const up = v > 0;
  return (
    <span className={`small fw-semibold ${up ? "text-success" : "text-danger"}`}>
      {up ? "▲" : "▼"} {Math.abs(v)}{k.unit === "percent" ? " pts" : "%"} <span className="text-muted fw-normal">vs previous</span>
    </span>
  );
}

function KpiCard({ k }) {
  const [open, setOpen] = useState(false);
  const [cls, label] = BASIS[k.basis] || BASIS.actual;
  return (
    <div className="col-6 col-lg-4 col-xl-3">
      <div className="card h-100 shadow-sm border-0">
        <div className="card-body p-3">
          <div className="small text-muted">{k.label}</div>
          <div className="fs-4 fw-bold text-break">{fmtValue(k)}</div>
          <Delta k={k} />
          <div className="mt-2 d-flex flex-wrap align-items-center gap-1">
            <span className={`badge bg-${cls}`} style={{ whiteSpace: "normal", textAlign: "left" }}>{label}</span>
            <button type="button" className="btn btn-link btn-sm p-0 ms-1" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? "Hide" : "How is this counted?"}
            </button>
          </div>
          {open && <p className="small text-muted mt-2 mb-0">{k.note}</p>}
        </div>
      </div>
    </div>
  );
}

function RevenueChart({ series }) {
  const max = Math.max(1, ...series.map((d) => d.revenue));
  const W = 600, H = 170, pad = 22;
  const bw = (W - pad * 2) / series.length;
  const total = series.reduce((s, d) => s + d.revenue, 0);
  const every = series.length > 14 ? Math.ceil(series.length / 7) : 1;
  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} width="100%" role="img" aria-label={`Revenue per day, total ${inr(total)}`} style={{ maxHeight: 260 }}>
      <line x1={pad} y1={H} x2={W - pad} y2={H} stroke="#d8cdb8" />
      {series.map((d, i) => {
        const h = Math.round((d.revenue / max) * (H - 22));
        const x = pad + i * bw;
        return (
          <g key={d.day}>
            <rect x={x + bw * 0.15} y={H - h} width={Math.max(2, bw * 0.7)} height={h} rx="2" fill="#8c1d2b">
              <title>{`${fmtDay(d.day)}: ${inr(d.revenue)} from ${d.orders} order${d.orders === 1 ? "" : "s"}`}</title>
            </rect>
            {i % every === 0 && <text x={x + bw / 2} y={H + 16} fontSize="11" textAnchor="middle" fill="#6b6256">{fmtDay(d.day)}</text>}
          </g>
        );
      })}
      <text x={pad} y="12" fontSize="11" fill="#6b6256">Peak day {inr(max)}</text>
    </svg>
  );
}

function Funnel({ f }) {
  const steps = [["Visitors seen", f.visitors], ["Viewed a product", f.viewed], ["Added to cart", f.carted], ["Started checkout", f.checkout], ["Purchased", f.purchasers]];
  const top = Math.max(1, f.visitors);
  return (
    <div>
      {steps.map(([label, v]) => (
        <div key={label} className="mb-2">
          <div className="d-flex justify-content-between small"><span>{label}</span><span className="fw-semibold">{num(v)}</span></div>
          <div className="progress" style={{ height: 8 }} aria-hidden="true"><div className="progress-bar" style={{ width: `${Math.round((v / top) * 100)}%`, background: "#8c1d2b" }} /></div>
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows, empty }) {
  if (!rows.length) return <div className="text-muted small py-2">{empty}</div>;
  return (
    <div className="table-responsive">
      <table className="table table-sm align-middle mb-0">
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? "text-end" : ""}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? "text-end" : ""}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const Section = ({ title, basis, children }) => (
  <div className="card border-0 shadow-sm mb-3">
    <div className="card-body">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h6 className="mb-0 fw-bold">{title}</h6>
        {basis && <span className={`badge bg-${BASIS[basis][0]}`}>{BASIS[basis][1]}</span>}
      </div>
      {children}
    </div>
  </div>
);

function SpendManager({ range, canEdit, showToast, onChanged }) {
  const [st, reload] = useLoader(() => api.analyticsSpend(range.from, range.to), [range.from, range.to]);
  const [form, setForm] = useState({ date: todayIst(), channel: "meta_ads", amount: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const add = async (e) => {
    e.preventDefault();
    setErr("");
    const amount = Number(form.amount);
    if (!form.date) return setErr("Choose the date the money was spent");
    if (String(form.amount).trim() === "" || !Number.isInteger(amount) || amount < 1) return setErr("Enter the amount as a whole number of rupees (at least ₹1)");
    setBusy(true);
    try {
      await api.analyticsAddSpend({ ...form, amount });
      setForm((f) => ({ ...f, amount: "", note: "" }));
      showToast("Spend saved");
      reload(); onChanged();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  const del = async (id) => {
    setBusy(true);
    try { await api.analyticsDeleteSpend(id); showToast("Entry removed"); reload(); onChanged(); } catch (e2) { showToast(e2.message); }
    setBusy(false);
  };
  const entries = st.data ? st.data.entries : [];
  return (
    <Section title="Marketing spend (used for acquisition cost)">
      <p className="small text-muted">Acquisition cost is only calculated from spend you enter here: total spend in the range divided by new customers. Nothing is estimated.</p>
      {canEdit && (
        <form className="row g-2 mb-3" onSubmit={add} noValidate>
          <div className="col-6 col-md-3"><input type="date" className="form-control form-control-sm" aria-label="Date" max={todayIst()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="col-6 col-md-3">
            <select className="form-select form-select-sm" aria-label="Channel" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
              {Object.entries(SPEND_CH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-2"><input type="number" min="1" step="1" inputMode="numeric" className="form-control form-control-sm" placeholder="Amount ₹" aria-label="Amount in rupees" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div className="col-6 col-md-3"><input maxLength={200} className="form-control form-control-sm" placeholder="Note (optional)" aria-label="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          <div className="col-12 col-md-1 d-grid"><button className="btn btn-sm btn-dark" disabled={busy}>Add</button></div>
          {err && <div className="col-12 text-danger small">{err}</div>}
        </form>
      )}
      <Status state={st} empty={!st.loading && !st.error && !entries.length ? "No spend entered for this range." : null}>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Date</th><th>Channel</th><th className="text-end">Amount</th><th>Note</th>{canEdit && <th />}</tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}><td>{fmtDay(e.date)}</td><td>{SPEND_CH[e.channel] || e.channel}</td><td className="text-end">{inr(e.amount)}</td><td className="text-break">{e.note || "—"}</td>
                  {canEdit && <td className="text-end"><button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => del(e.id)} aria-label={`Delete spend entry ${e.id}`}>Remove</button></td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </Status>
    </Section>
  );
}

function downloadCsv(data) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Metric", "Value", "Previous period", "Basis"].map(esc).join(",")];
  for (const k of data.kpis) lines.push([k.label, k.value ?? "", k.previous ?? "", k.basis].map(esc).join(","));
  lines.push("", ["Date", "Revenue", "Orders"].map(esc).join(","));
  for (const d of data.series) lines.push([d.day, d.revenue, d.orders].map(esc).join(","));
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = `kpk-analytics-${data.range.from}_to_${data.range.to}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export default function AnalyticsPanel({ showToast, canEdit }) {
  const [preset, setPreset] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [applied, setApplied] = useState(null);
  const [rangeErr, setRangeErr] = useState("");
  const params = useMemo(() => (preset === "custom" ? applied : { preset }), [preset, applied]);
  const [st, reload] = useLoader(() => (params ? api.analytics(params) : Promise.resolve(null)), [JSON.stringify(params)]);
  const d = st.data;

  const applyCustom = (e) => {
    e.preventDefault();
    const { from, to } = custom;
    if (!from || !to) return setRangeErr("Choose both dates");
    if (from > to) return setRangeErr("The start date must not be after the end date");
    if ((new Date(to) - new Date(from)) / 86400000 + 1 > 366) return setRangeErr("Choose a range of 366 days or less");
    setRangeErr("");
    setApplied({ from, to });
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
        <div>
          <h5 className="fw-bold mb-0">Business analytics</h5>
          <div className="small text-muted">All dates in India Standard Time. Every figure is calculated from your database.</div>
        </div>
        {d && <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => downloadCsv(d)}>Download CSV</button>}
      </div>

      <div className="d-flex flex-wrap gap-2 mb-2" role="group" aria-label="Date range">
        {PRESETS.map(([k, label]) => (
          <button key={k} type="button" className={`btn btn-sm ${preset === k ? "btn-dark" : "btn-outline-dark"}`} style={{ minHeight: 38 }} aria-pressed={preset === k} onClick={() => { setPreset(k); setRangeErr(""); }}>{label}</button>
        ))}
      </div>
      {preset === "custom" && (
        <form className="row g-2 mb-2" onSubmit={applyCustom} noValidate>
          <div className="col-6 col-md-3"><input type="date" className="form-control form-control-sm" aria-label="From date" max={todayIst()} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></div>
          <div className="col-6 col-md-3"><input type="date" className="form-control form-control-sm" aria-label="To date" max={todayIst()} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div>
          <div className="col-12 col-md-2 d-grid"><button className="btn btn-sm btn-dark">Apply</button></div>
          {rangeErr && <div className="col-12 text-danger small">{rangeErr}</div>}
        </form>
      )}

      {preset === "custom" && !applied ? (
        <div className="text-muted py-3">Choose a start and end date, then press Apply.</div>
      ) : (
        <Status state={st}>
          {d && (
            <>
              <div className="small text-muted mb-2">
                {d.range.label}: {fmtDay(d.range.from)} to {fmtDay(d.range.to)} ({d.range.days} day{d.range.days === 1 ? "" : "s"}), compared with {fmtDay(d.range.previousFrom)} to {fmtDay(d.range.previousTo)}
                {" "}<button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={reload}>Refresh</button>
              </div>
              {d.kpis[1].value === 0 && <div className="alert alert-light border py-2 small">No orders were placed in this range, so order-based figures are empty. Try a wider range.</div>}
              <div className="row g-2 mb-3">{d.kpis.map((k) => <KpiCard key={k.key} k={k} />)}</div>

              <Section title="Revenue by day"><RevenueChart series={d.series} />
                <div className="small text-muted">Cancelled: {num(d.orderBreakdown.cancelledOrders)} orders ({inr(d.orderBreakdown.cancelledValue)}) are excluded. Delivered revenue: {inr(d.orderBreakdown.deliveredRevenue)}.</div>
              </Section>

              <div className="row g-3">
                <div className="col-12 col-xl-6">
                  <Section title="Best-selling products">
                    <Table head={["Product", "Units", "Revenue"]} empty="No product sales in this range." rows={d.topProducts.map((p) => [p.name, num(p.units), inr(p.revenue)])} />
                  </Section>
                </div>
                <div className="col-12 col-xl-6">
                  <Section title="Category performance">
                    <Table head={["Category", "Orders", "Units", "Revenue"]} empty="No category sales in this range." rows={d.categories.map((c) => [c.category, num(c.orders), num(c.units), inr(c.revenue)])} />
                  </Section>
                </div>
              </div>

              <Section title="Shopping funnel" basis="tracked"><Funnel f={d.funnel} />
                <div className="small text-muted mt-1">Only visitors who accepted analytics are counted, so these are lower than your real traffic.</div>
              </Section>

              <Section title="Message campaigns" basis="actual">
                <Table head={["Channel", "Sent", "Delivered", "Clicked", "Orders", "Conversion", "Revenue"]} empty=""
                  rows={["whatsapp", "push", "email"].map((c) => { const x = d.channels[c]; return [CH[c], num(x.sent), num(x.delivered), num(x.clicked), num(x.converted), pctv(x.conversionRate), inr(x.revenue)]; })} />
                {d.channels.topCampaigns.length > 0 && (
                  <div className="mt-3"><div className="small fw-semibold mb-1">Top campaigns and rules</div>
                    <Table head={["Name", "Channel", "Sent", "Orders", "Revenue"]} empty="" rows={d.channels.topCampaigns.map((c) => [c.name, CH[c.channel] || c.channel, num(c.sent), num(c.converted), inr(c.revenue)])} /></div>
                )}
                <div className="small text-muted mt-2">{d.channels.note}{d.channels.sandboxExcluded ? ` ${d.channels.sandboxExcluded} sandbox message(s) excluded.` : ""}</div>
              </Section>

              <div className="row g-3">
                <div className="col-12 col-xl-6">
                  <Section title="Recommendation conversion" basis="tracked">
                    <div className="mb-2"><span className="fs-4 fw-bold">{pctv(d.recommendations.conversionRate)}</span> <span className="small text-muted">{num(d.recommendations.converted)} of {num(d.recommendations.clickers)} clicked products were ordered · {inr(d.recommendations.attributedRevenue)} attributed</span></div>
                    <Table head={["Source", "Clicks", "Ordered", "Rate"]} empty="No recommendation clicks from consenting visitors in this range." rows={d.recommendations.bySource.map((s) => [s.source, num(s.clicks), num(s.converted), pctv(s.conversionRate)])} />
                    <div className="small text-muted mt-2">{d.recommendations.note}</div>
                  </Section>
                </div>
                <div className="col-12 col-xl-6">
                  <Section title="AI shopping assistant" basis="tracked">
                    <div className="mb-2"><span className="fs-4 fw-bold">{num(d.assistant.converted)}</span> <span className="small text-muted">assisted purchase{d.assistant.converted === 1 ? "" : "s"} from {num(d.assistant.clickers)} product{d.assistant.clickers === 1 ? "" : "s"} added via the assistant · {inr(d.assistant.attributedRevenue)} attributed</span></div>
                    <Table head={["Assistant usage", ""]} empty="" rows={[["Conversations answered", num(d.assistant.turns)], ["Answered by the AI model", num(d.assistant.aiTurns)], ["AI replies replaced by the safety check", `${num(d.assistant.guardFallbacks)} (${pctv(d.assistant.guardFallbackRate)})`], ["Average response time", d.assistant.avgLatencyMs ? `${(d.assistant.avgLatencyMs / 1000).toFixed(1)} s` : "—"]]} />
                    <div className="small text-muted mt-2">{d.assistant.note}</div>
                  </Section>
                </div>
              </div>

              <SpendManager range={d.range} canEdit={canEdit} showToast={showToast} onChanged={reload} />

              <ul className="small text-muted ps-3">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </>
          )}
        </Status>
      )}
    </div>
  );
}
