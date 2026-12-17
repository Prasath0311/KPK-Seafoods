import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { Status, useLoader } from "./IntelPanel";

const CH = { whatsapp: "WhatsApp", email: "Email", push: "Browser push" };
const SEGMENTS = [["", "Everyone who qualifies"], ["new_visitors", "New visitors"], ["registered", "Registered customers"], ["first_time_buyers", "First-time buyers"],
  ["repeat_customers", "Repeat customers"], ["high_value", "High-value customers"], ["inactive", "Inactive customers"], ["abandoned_cart", "Abandoned cart customers"]];
const MODE = { live: ["success", "Live"], sandbox: ["warning text-dark", "Sandbox (nothing is really sent)"], off: ["secondary", "Not configured"] };
const REASONS = {
  no_consent: "No consent", channel_unavailable: "Channel not configured", no_address: "No phone/email", no_subscription: "No push subscription",
  frequency_cap: "Frequency cap", marketing_cap: "Weekly cap reached", duplicate: "Already sent", not_in_segment: "Not in segment", eligible: "Eligible", no_template: "No template"
};
const fmt = (d) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "-");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "-");

function Channels({ showToast, canEdit }) {
  const [st, reload] = useLoader(() => api.commsStatus(), []);
  const [form, setForm] = useState(null);
  const [test, setTest] = useState({ channel: "whatsapp", to: "", templateKey: "order_confirmation" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (st.data) setForm(st.data.settings); }, [st.data]);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.commsSaveSettings(form); showToast("Settings saved"); reload(); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  const send = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api.commsTestSend(test); showToast(`Test ${r.status}${r.last_error ? `: ${r.last_error}` : r.reason ? `: ${r.reason}` : ""}`); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  const d = st.data;
  return (
    <Status state={st}>
      {d && form && (
        <div className="row g-3">
          <div className="col-12 col-lg-6"><div className="saas-card h-100">
            <h3 className="h6 fw-bold">Channels</h3>
            {Object.entries(d.channels).map(([c, m]) => (
              <div key={c} className="d-flex justify-content-between py-1"><span>{CH[c]}</span><span className={`badge bg-${MODE[m][0]}`}>{MODE[m][1]}</span></div>
            ))}
            <hr />
            <p className="small text-muted mb-1">Messages are only sent once a channel&apos;s provider credentials are set on the server. Nothing here has been verified against a live provider until you send a test below.</p>
            <p className="small mb-1">WhatsApp webhook URL: <code>{d.webhookUrl || "set PUBLIC_URL first"}</code></p>
            <p className="small mb-0">Webhook secrets configured: <strong>{d.webhookConfigured ? "Yes" : "No"}</strong></p>
            <hr />
            <div className="small">Queue: {Object.entries(d.queue).map(([k, v]) => `${k} ${v}`).join(" · ") || "empty"}</div>
          </div></div>
          <div className="col-12 col-lg-6"><form onSubmit={save} className="saas-card h-100">
            <h3 className="h6 fw-bold">Sending limits</h3>
            {[["comms_marketing_cap_per_week", "Max marketing messages per customer per week"], ["comms_quiet_start_hour", "Marketing allowed from (hour, IST)"], ["comms_quiet_end_hour", "Marketing allowed until (hour, IST)"]].map(([k, l]) => (
              <div className="mb-2" key={k}><label className="saas-field-label" htmlFor={`cs-${k}`}>{l}</label>
                <input id={`cs-${k}`} type="number" className="form-control saas-input" value={form[k]} disabled={!canEdit} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></div>
            ))}
            <small className="text-muted d-block mb-2">Order updates ignore quiet hours. Email ignores quiet hours.</small>
            {canEdit && <button className="saas-btn-purple px-4" disabled={busy}>Save</button>}
          </form></div>
          {canEdit && <div className="col-12"><form onSubmit={send} className="saas-card">
            <h3 className="h6 fw-bold">Send a test message</h3>
            <p className="small text-muted">Goes only to the address you type. WhatsApp needs an approved template name; see Templates.</p>
            <div className="row g-2">
              <div className="col-6 col-md-3"><select aria-label="Test channel" className="form-select saas-input" value={test.channel} onChange={(e) => setTest({ ...test, channel: e.target.value })}><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></div>
              <div className="col-6 col-md-3"><select aria-label="Test template" className="form-select saas-input" value={test.templateKey} onChange={(e) => setTest({ ...test, templateKey: e.target.value })}>
                {["order_confirmation", "payment_confirmation", "order_processing", "order_dispatched", "order_delivered", "cart_reminder", "reorder_reminder", "offer"].map((k) => <option key={k}>{k}</option>)}</select></div>
              <div className="col-12 col-md-4"><input aria-label="Test recipient" required className="form-control saas-input" placeholder={test.channel === "email" ? "you@example.com" : "10-digit mobile"} value={test.to} onChange={(e) => setTest({ ...test, to: e.target.value })} /></div>
              <div className="col-12 col-md-2"><button className="btn btn-outline-dark w-100 rounded-pill" disabled={busy}>Send test</button></div>
            </div>
          </form></div>}
        </div>
      )}
    </Status>
  );
}

function Rules({ showToast, canEdit }) {
  const [st, reload] = useLoader(async () => ({ rules: (await api.commsRules()).rules, status: await api.commsStatus(), tpls: (await api.commsTemplates()).templates }), []);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState({}); // optimistic toggle state until the server confirms
  const blank = { id: null, name: "", trigger: "order_placed", channel: "whatsapp", templateKey: "order_confirmation", delayMinutes: 0, segmentKey: "", frequencyCapDays: 0, enabled: false };
  const toForm = (r) => ({ id: r.id, name: r.name, trigger: r.trigger, channel: r.channel, templateKey: r.template_key, delayMinutes: r.delay_minutes, segmentKey: r.segment_key || "", frequencyCapDays: r.frequency_cap_days, enabled: r.enabled });
  const save = async (body) => {
    setBusy(true);
    if (body.id) setPending((p) => ({ ...p, [body.id]: body.enabled }));
    try { await api.commsSaveRule(body.id, { ...body, segmentKey: body.segmentKey || null }); showToast("Rule saved"); setEdit(null); reload(); } catch (e) { showToast(e.message); }
    setPending({});
    setBusy(false);
  };
  const remove = async (r) => { if (!window.confirm(`Delete rule "${r.name}"? Queued messages from it are cancelled.`)) return; try { await api.commsDeleteRule(r.id); reload(); } catch (e) { showToast(e.message); } };
  const d = st.data;
  const modeOf = (ch) => (d ? d.status.channels[ch] : "off");
  return (
    <Status state={st}>
      {d && (
        <>
          {canEdit && <button className="btn btn-sm btn-dark rounded-pill mb-3" onClick={() => setEdit(blank)}>+ New rule</button>}
          <div className="table-responsive"><table className="table table-sm align-middle">
            <thead><tr><th>On</th><th>Rule</th><th>Trigger</th><th>Channel</th><th>Delay</th><th>Cap</th><th /></tr></thead>
            <tbody>{d.rules.map((r) => (
              <tr key={r.id}>
                <td><input type="checkbox" className="form-check-input" aria-label={`Enable ${r.name}`} checked={r.id in pending ? pending[r.id] : r.enabled} disabled={!canEdit || busy} onChange={(e) => save({ ...toForm(r), enabled: e.target.checked })} /></td>
                <td>{r.name}{r.segment_key && <div className="small text-muted">Segment: {r.segment_key}</div>}</td>
                <td className="small">{d.status.triggers[r.trigger] || r.trigger}</td>
                <td>{CH[r.channel]} <span className={`badge bg-${MODE[modeOf(r.channel)][0]}`}>{modeOf(r.channel)}</span></td>
                <td className="small">{r.delay_minutes ? `${r.delay_minutes} min` : "Immediately"}</td>
                <td className="small">{r.frequency_cap_days ? `1 per ${r.frequency_cap_days}d` : "-"}</td>
                <td className="text-end text-nowrap">{canEdit && <><button className="btn btn-sm btn-outline-secondary rounded-pill me-1" onClick={() => setEdit(toForm(r))}>Edit</button><button className="btn btn-sm btn-outline-danger rounded-pill" onClick={() => remove(r)}>Delete</button></>}</td>
              </tr>))}</tbody>
          </table></div>
          <p className="small text-muted">Starter rules are all off. A message is only queued when the customer has opted in to that channel, and is checked again just before sending.</p>
          {edit && (
            <form className="saas-card" onSubmit={(e) => { e.preventDefault(); save(edit); }}>
              <h3 className="h6 fw-bold">{edit.id ? "Edit rule" : "New rule"}</h3>
              <div className="row g-2">
                <div className="col-12"><label className="saas-field-label" htmlFor="ruleName">Name</label><input id="ruleName" required maxLength={120} className="form-control saas-input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="ruleTrig">When</label><select id="ruleTrig" className="form-select saas-input" value={edit.trigger} onChange={(e) => setEdit({ ...edit, trigger: e.target.value })}>{Object.entries(d.status.triggers).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="ruleCh">Channel</label><select id="ruleCh" className="form-select saas-input" value={edit.channel} onChange={(e) => setEdit({ ...edit, channel: e.target.value })}>{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="col-12"><label className="saas-field-label" htmlFor="ruleTpl">Template</label><select id="ruleTpl" className="form-select saas-input" value={edit.templateKey} onChange={(e) => setEdit({ ...edit, templateKey: e.target.value })}>
                  {[...new Set(d.tpls.filter((t) => t.channel === edit.channel).map((t) => t.key))].map((k) => <option key={k}>{k}</option>)}</select></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="ruleDelay">Delay (minutes)</label><input id="ruleDelay" type="number" min={0} max={43200} className="form-control saas-input" value={edit.delayMinutes} onChange={(e) => setEdit({ ...edit, delayMinutes: e.target.value })} /></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="ruleCap">Max 1 message per customer per (days, 0 = no limit)</label><input id="ruleCap" type="number" min={0} max={90} className="form-control saas-input" value={edit.frequencyCapDays} onChange={(e) => setEdit({ ...edit, frequencyCapDays: e.target.value })} /></div>
                <div className="col-12"><label className="saas-field-label" htmlFor="ruleSeg">Audience</label><select id="ruleSeg" className="form-select saas-input" value={edit.segmentKey} onChange={(e) => setEdit({ ...edit, segmentKey: e.target.value })}>{SEGMENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="col-12"><label className="d-flex gap-2"><input type="checkbox" className="form-check-input" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> Enabled</label></div>
              </div>
              <div className="mt-3 d-flex gap-2"><button className="saas-btn-purple px-4" disabled={busy}>{busy ? "Saving…" : "Save rule"}</button><button type="button" className="btn btn-outline-secondary rounded-pill" onClick={() => setEdit(null)}>Cancel</button></div>
            </form>
          )}
        </>
      )}
    </Status>
  );
}

function Templates({ showToast, canEdit }) {
  const [st, reload] = useLoader(async () => ({ tpls: (await api.commsTemplates()).templates, vars: (await api.commsStatus()).variables }), []);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  const open = (t) => setSel({ key: t.key, channel: t.channel, category: t.category, subject: t.subject, body: t.body, waTemplateName: t.wa_template_name, waLanguage: t.wa_language, waApproved: t.wa_approved, active: t.active });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.commsSaveTemplate(sel.key, sel.channel, sel); showToast("Template saved"); reload(); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  return (
    <Status state={st}>
      {st.data && (
        <div className="row g-3">
          <div className="col-12 col-lg-5"><div className="list-group">
            {st.data.tpls.map((t) => (
              <button key={t.key + t.channel} type="button" className={`list-group-item list-group-item-action d-flex justify-content-between${sel && sel.key === t.key && sel.channel === t.channel ? " active" : ""}`} onClick={() => open(t)}>
                <span>{t.key} · {CH[t.channel]}</span>
                <span className="small">{t.category}{t.channel === "whatsapp" && <> · {t.wa_approved ? "approved" : "not approved"}</>}</span>
              </button>))}
          </div></div>
          <div className="col-12 col-lg-7">
            {sel ? (
              <form className="saas-card" onSubmit={save}>
                <h3 className="h6 fw-bold">{sel.key} · {CH[sel.channel]}</h3>
                {sel.channel !== "whatsapp" && <div className="mb-2"><label className="saas-field-label" htmlFor="tplSubj">Subject / title</label><input id="tplSubj" maxLength={200} className="form-control saas-input" value={sel.subject} disabled={!canEdit} onChange={(e) => setSel({ ...sel, subject: e.target.value })} /></div>}
                <div className="mb-2"><label className="saas-field-label" htmlFor="tplBody">Message</label><textarea id="tplBody" rows={5} maxLength={1000} className="form-control saas-input" value={sel.body} disabled={!canEdit} onChange={(e) => setSel({ ...sel, body: e.target.value })} /></div>
                <small className="text-muted d-block mb-2">Variables: {st.data.vars.map((v) => `{{${v}}}`).join(" ")}</small>
                <div className="mb-2"><label className="saas-field-label" htmlFor="tplCat">Type</label><select id="tplCat" className="form-select saas-input" value={sel.category} disabled={!canEdit} onChange={(e) => setSel({ ...sel, category: e.target.value })}><option value="transactional">Order update (transactional)</option><option value="marketing">Marketing</option></select></div>
                {sel.channel === "whatsapp" && (
                  <div className="p-2 rounded-3 border mb-2">
                    <small className="d-block text-muted mb-2">WhatsApp only delivers messages using templates approved by Meta. Create it in WhatsApp Manager with positional placeholders {"{{1}}, {{2}}"} in the same order the variables first appear above, then enter its exact name here.</small>
                    <label className="saas-field-label" htmlFor="tplWa">Approved template name</label>
                    <input id="tplWa" className="form-control saas-input mb-2" placeholder="e.g. order_confirmation_v1" value={sel.waTemplateName} disabled={!canEdit} onChange={(e) => setSel({ ...sel, waTemplateName: e.target.value })} />
                    <label className="d-flex gap-2"><input type="checkbox" className="form-check-input" checked={sel.waApproved} disabled={!canEdit || !sel.waTemplateName} onChange={(e) => setSel({ ...sel, waApproved: e.target.checked })} /> Meta has approved this template</label>
                  </div>)}
                {canEdit && <button className="saas-btn-purple px-4" disabled={busy}>{busy ? "Saving…" : "Save template"}</button>}
              </form>
            ) : <div className="text-muted p-3">Select a template to view or edit it.</div>}
          </div>
        </div>
      )}
    </Status>
  );
}

function Campaigns({ showToast, canEdit }) {
  const [st, reload] = useLoader(async () => ({ list: (await api.commsCampaigns()).campaigns, cats: (await api.intelSegments()).categorySegments }), []);
  const [f, setF] = useState({ name: "", channel: "whatsapp", templateKey: "offer", segmentKey: "registered", category: "", subject: "", message: "", link: "", scheduledAt: "" });
  const [pv, setPv] = useState(null);
  const [busy, setBusy] = useState(false);
  const body = () => ({ ...f, category: f.segmentKey === "category" ? f.category : undefined, scheduledAt: f.scheduledAt ? new Date(f.scheduledAt).toISOString() : undefined });
  const preview = async () => { setBusy(true); try { setPv(await api.commsPreviewCampaign(body())); } catch (e) { showToast(e.message); } setBusy(false); };
  const send = async (e) => {
    e.preventDefault();
    if (!pv || pv.eligible < 1) return showToast("Preview the audience first; nobody is eligible yet.");
    if (!window.confirm(`Queue this campaign for ${pv.eligible} opted-in customer(s)?`)) return;
    setBusy(true);
    try { const r = await api.commsCreateCampaign(body()); showToast(`Campaign queued for ${r.queued} customer(s)`); setPv(null); reload(); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  return (
    <Status state={st}>
      {st.data && (
        <>
          {canEdit && (
            <form className="saas-card mb-3" onSubmit={send}>
              <h3 className="h6 fw-bold">New campaign (offers, festivals)</h3>
              <p className="small text-muted">Only customers who opted in to this channel for marketing are included. Send time respects quiet hours and weekly caps.</p>
              <div className="row g-2">
                <div className="col-12"><label className="saas-field-label" htmlFor="cmpName">Campaign name</label><input id="cmpName" required className="form-control saas-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="cmpCh">Channel</label><select id="cmpCh" className="form-select saas-input" value={f.channel} onChange={(e) => { setF({ ...f, channel: e.target.value }); setPv(null); }}>{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="col-6"><label className="saas-field-label" htmlFor="cmpSeg">Audience</label><select id="cmpSeg" className="form-select saas-input" value={f.segmentKey} onChange={(e) => { setF({ ...f, segmentKey: e.target.value }); setPv(null); }}>
                  {SEGMENTS.filter(([k]) => k).map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="category">Bought a category…</option></select></div>
                {f.segmentKey === "category" && <div className="col-12"><label className="saas-field-label" htmlFor="cmpCat">Category</label><select id="cmpCat" className="form-select saas-input" value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value }); setPv(null); }}><option value="">Select…</option>{st.data.cats.map((c) => <option key={c.category} value={c.category}>{c.label}</option>)}</select></div>}
                <div className="col-12"><label className="saas-field-label" htmlFor="cmpSub">Subject / title (email, push)</label><input id="cmpSub" maxLength={200} className="form-control saas-input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></div>
                <div className="col-12"><label className="saas-field-label" htmlFor="cmpMsg">Message</label><textarea id="cmpMsg" required rows={3} maxLength={500} className="form-control saas-input" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /><small className="text-muted">Write only what is true and approved: prices, dates and availability you can honour.</small></div>
                <div className="col-12 col-md-6"><label className="saas-field-label" htmlFor="cmpLink">Link (optional)</label><input id="cmpLink" type="url" className="form-control saas-input" placeholder="https://" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /></div>
                <div className="col-12 col-md-6"><label className="saas-field-label" htmlFor="cmpWhen">Send at (optional)</label><input id="cmpWhen" type="datetime-local" className="form-control saas-input" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} /></div>
              </div>
              <div className="mt-3 d-flex flex-wrap gap-2 align-items-center">
                <button type="button" className="btn btn-outline-dark rounded-pill" onClick={preview} disabled={busy || !f.name || (f.segmentKey === "category" && !f.category)}>Preview audience</button>
                <button className="saas-btn-purple px-4" disabled={busy || !pv}>Queue campaign</button>
                {pv && <span className="small">{pv.audience} in segment · <strong>{pv.eligible} eligible</strong>{Object.entries(pv.reasons).filter(([k]) => k !== "eligible").map(([k, v]) => ` · ${v} ${REASONS[k] || k}`).join("")}</span>}
              </div>
            </form>
          )}
          <h3 className="h6 fw-bold">Past campaigns</h3>
          {st.data.list.length ? <div className="table-responsive"><table className="table table-sm"><tbody>{st.data.list.map((c) => <tr key={c.id}><td>{c.name}</td><td>{CH[c.channel]}</td><td>{c.segment_key}</td><td>{c.recipients} queued</td><td>{fmt(c.scheduled_at)}</td></tr>)}</tbody></table></div> : <div className="text-muted">No campaigns yet.</div>}
        </>
      )}
    </Status>
  );
}

function Log() {
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [st, reload] = useLoader(() => api.commsJobs(`?limit=100${status ? `&status=${status}` : ""}${channel ? `&channel=${channel}` : ""}`), [status, channel]);
  const jobs = st.data ? st.data.jobs : [];
  return (
    <div>
      <div className="d-flex flex-wrap gap-2 mb-3">
        <select aria-label="Status filter" className="form-select saas-input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["queued", "sent", "delivered", "read", "failed", "cancelled"].map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Channel filter" className="form-select saas-input w-auto" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All channels</option>{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn btn-outline-secondary btn-sm rounded-pill" onClick={reload}>Refresh</button>
      </div>
      <Status state={st} empty={st.data && !jobs.length ? "No messages yet." : ""}>
        <div className="table-responsive"><table className="table table-sm align-middle">
          <thead><tr><th>Source</th><th>Channel</th><th>To</th><th>Status</th><th>When</th><th>Click</th><th>Order</th></tr></thead>
          <tbody>{jobs.map((j) => (
            <tr key={j.id}>
              <td className="small">{j.rule_name || j.campaign_name || j.entity_type}<div className="text-muted">{j.template_key}</div></td>
              <td>{CH[j.channel]}</td><td className="small">{j.to_address || "-"}</td>
              <td><span className={`badge ${j.status === "failed" ? "bg-danger" : j.status === "cancelled" ? "bg-secondary" : j.status === "queued" ? "bg-info text-dark" : "bg-success"}`}>{j.status}</span>
                {(j.reason || j.last_error) && <div className="small text-muted">{j.last_error || j.reason}</div>}</td>
              <td className="small">{fmt(j.sent_at || j.scheduled_at)}</td><td className="small">{j.clicked_at ? "Yes" : "-"}</td><td className="small">{j.converted_order_id || "-"}</td>
            </tr>))}</tbody>
        </table></div>
      </Status>
    </div>
  );
}

function Performance() {
  const [days, setDays] = useState(30);
  const [st] = useLoader(() => api.commsPerformance(days), [days]);
  const rows = st.data ? st.data.rows : [];
  return (
    <div>
      <select aria-label="Period" className="form-select saas-input w-auto mb-3" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>
      <Status state={st} empty={st.data && !rows.length ? "No messages in this period." : ""}>
        <div className="table-responsive"><table className="table table-sm align-middle">
          <thead><tr><th>Rule / campaign</th><th>Channel</th><th className="text-end">Sent</th><th className="text-end">Delivered</th><th className="text-end">Read</th><th className="text-end">Failed</th><th className="text-end">Clicked</th><th className="text-end">Orders</th><th className="text-end">Revenue</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.name + r.channel}><td>{r.name}</td><td>{CH[r.channel]}</td><td className="text-end">{r.sent}</td>
              <td className="text-end">{r.delivered} <small className="text-muted">{pct(r.delivered, r.sent)}</small></td><td className="text-end">{r.read}</td><td className="text-end">{r.failed}</td>
              <td className="text-end">{r.clicked} <small className="text-muted">{pct(r.clicked, r.sent)}</small></td><td className="text-end">{r.orders}</td><td className="text-end">₹{r.revenue}</td></tr>))}</tbody>
        </table></div>
        {st.data && <p className="small text-muted">{st.data.note}</p>}
      </Status>
    </div>
  );
}

const TABS = [["channels", "Channels"], ["rules", "Rules"], ["templates", "Templates"], ["campaigns", "Campaigns"], ["log", "Message log"], ["performance", "Performance"]];

export default function AutomationPanel({ showToast, canEdit }) {
  const [tab, setTab] = useState("channels");
  return (
    <div id="pane-automation">
      <div className="mb-3">
        <h1 className="saas-page-title mb-1">Automation &amp; Campaigns</h1>
        <p className="saas-page-sub mb-0">WhatsApp, email and browser notifications. Consent-based, rate-limited and fully logged.</p>
      </div>
      <div className="d-flex flex-wrap gap-2 mb-3">
        {TABS.map(([k, l]) => <button key={k} type="button" className={`filter-pill py-1 px-3${tab === k ? " active" : ""}`} style={{ fontSize: "0.82rem" }} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === "channels" && <Channels showToast={showToast} canEdit={canEdit} />}
      {tab === "rules" && <Rules showToast={showToast} canEdit={canEdit} />}
      {tab === "templates" && <Templates showToast={showToast} canEdit={canEdit} />}
      {tab === "campaigns" && <Campaigns showToast={showToast} canEdit={canEdit} />}
      {tab === "log" && <Log />}
      {tab === "performance" && <Performance />}
    </div>
  );
}
