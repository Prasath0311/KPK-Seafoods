import React, { useEffect, useState } from "react";
import { api } from "../api/client";

export const EMPTY_SEO = {
  shortDescription: "", seoTitle: "", metaDescription: "", keywords: "", imageAlt: "", tags: "", faqs: []
};

export const seoFromProduct = (p) =>
  p
    ? {
        shortDescription: p.shortDescription || "",
        seoTitle: p.seoTitle || "",
        metaDescription: p.metaDescription || "",
        keywords: (p.seoKeywords || []).join(", "),
        imageAlt: p.imageAlt || "",
        tags: (p.tags || []).join(", "),
        faqs: Array.isArray(p.faqs) ? p.faqs : []
      }
    : EMPTY_SEO;

const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

export const seoToPayload = (seo) => ({
  shortDescription: seo.shortDescription,
  seoTitle: seo.seoTitle,
  metaDescription: seo.metaDescription,
  seoKeywords: splitList(seo.keywords),
  imageAlt: seo.imageAlt,
  tags: splitList(seo.tags),
  faqs: seo.faqs.filter((f) => f.question.trim() && f.answer.trim())
});

function Counter({ value, max }) {
  const n = String(value || "").length;
  return <small style={{ color: n > max ? "#b91c1c" : "var(--text-muted)" }}>{n}/{max}</small>;
}

/** Manual SEO & content fields (also filled by the AI assistant after approval). */
export function ProductSeoFields({ seo, onChange }) {
  const set = (k) => (e) => onChange({ ...seo, [k]: e.target.value });
  const setFaq = (i, k, v) => onChange({ ...seo, faqs: seo.faqs.map((f, j) => (j === i ? { ...f, [k]: v } : f)) });
  return (
    <details className="p-3 rounded-4 border" style={{ background: "var(--cream-card)" }} id="pmSeoSection">
      <summary className="fw-semibold small text-dark" style={{ cursor: "pointer" }}>SEO &amp; Content (optional)</summary>
      <div className="row g-3 mt-1">
        <div className="col-12">
          <label className="saas-field-label" htmlFor="seoShort">Short description <Counter value={seo.shortDescription} max={160} /></label>
          <input id="seoShort" className="form-control saas-input" maxLength={200} value={seo.shortDescription} onChange={set("shortDescription")} />
        </div>
        <div className="col-12 col-md-6">
          <label className="saas-field-label" htmlFor="seoTitle">SEO title <Counter value={seo.seoTitle} max={60} /></label>
          <input id="seoTitle" className="form-control saas-input" maxLength={70} value={seo.seoTitle} onChange={set("seoTitle")} />
        </div>
        <div className="col-12 col-md-6">
          <label className="saas-field-label" htmlFor="seoAlt">Image alt text <Counter value={seo.imageAlt} max={125} /></label>
          <input id="seoAlt" className="form-control saas-input" maxLength={140} value={seo.imageAlt} onChange={set("imageAlt")} />
        </div>
        <div className="col-12">
          <label className="saas-field-label" htmlFor="seoMeta">Meta description <Counter value={seo.metaDescription} max={160} /></label>
          <textarea id="seoMeta" rows={2} className="form-control saas-input" maxLength={170} value={seo.metaDescription} onChange={set("metaDescription")} />
        </div>
        <div className="col-12 col-md-6">
          <label className="saas-field-label" htmlFor="seoKw">Keywords (comma separated)</label>
          <input id="seoKw" className="form-control saas-input" value={seo.keywords} onChange={set("keywords")} />
        </div>
        <div className="col-12 col-md-6">
          <label className="saas-field-label" htmlFor="seoTags">Tags (comma separated)</label>
          <input id="seoTags" className="form-control saas-input" value={seo.tags} onChange={set("tags")} />
        </div>
        <div className="col-12">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <span className="saas-field-label mb-0">FAQs</span>
            {seo.faqs.length < 8 && (
              <button type="button" className="btn btn-sm btn-outline-dark rounded-pill" onClick={() => onChange({ ...seo, faqs: [...seo.faqs, { question: "", answer: "" }] })}>
                + Add FAQ
              </button>
            )}
          </div>
          {seo.faqs.map((f, i) => (
            <div key={i} className="d-flex gap-2 mb-2 flex-wrap">
              <input aria-label={`FAQ ${i + 1} question`} className="form-control saas-input flex-grow-1" style={{ minWidth: "200px" }} placeholder="Question" value={f.question} onChange={(e) => setFaq(i, "question", e.target.value)} />
              <input aria-label={`FAQ ${i + 1} answer`} className="form-control saas-input flex-grow-1" style={{ minWidth: "200px" }} placeholder="Answer" value={f.answer} onChange={(e) => setFaq(i, "answer", e.target.value)} />
              <button type="button" className="btn btn-sm btn-outline-danger rounded-pill" aria-label={`Remove FAQ ${i + 1}`} onClick={() => onChange({ ...seo, faqs: seo.faqs.filter((_, j) => j !== i) })}>&times;</button>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

const toDraft = (c) => ({
  title: c.title, shortDescription: c.shortDescription, description: c.description, seoTitle: c.seoTitle,
  metaDescription: c.metaDescription, seoKeywords: (c.seoKeywords || []).join(", "), imageAlt: c.imageAlt,
  tags: (c.tags || []).join(", "), faqs: c.faqs || []
});
const fromDraft = (d) => ({
  ...d, seoKeywords: splitList(d.seoKeywords), tags: splitList(d.tags),
  faqs: (d.faqs || []).filter((f) => f.question.trim() && f.answer.trim())
});

/**
 * AI listing assistant. Flow: Generate -> review/edit -> Approve & fill form. Nothing is saved or published
 * until the admin saves the product.
 */
export function AiContentPanel({ facts, onApply, showToast }) {
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [species, setSpecies] = useState("");
  const [weight, setWeight] = useState("");
  const [cut, setCut] = useState("");
  const [characteristics, setCharacteristics] = useState("");
  const [language, setLanguage] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gen, setGen] = useState(null); // {id, draft, warnings, simulated}
  const [ack, setAck] = useState(false);

  useEffect(() => {
    api.aiStatus().then(setStatus).catch(() => setStatus({ enabled: false }));
  }, []);

  const generate = async () => {
    setError("");
    if (!facts.name.trim()) {
      setError("Enter the Product Name first.");
      return;
    }
    setBusy(true);
    try {
      const r = await api.aiProductContent({
        name: facts.name, species, category: facts.category, weight: weight || (facts.unit ? `per ${facts.unit}` : ""),
        cut: cut || facts.cut, price: facts.price, characteristics, language
      });
      setGen({ id: r.generationId, draft: toDraft(r.content), warnings: r.warnings, simulated: r.simulated });
      setAck(false);
    } catch (err) {
      setError(err.message || "Could not generate content");
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api.aiApprove(gen.id, { content: fromDraft(gen.draft), acknowledgeWarnings: ack });
      onApply(r.content);
      showToast("Approved content added to the form. Click Save Product to publish.");
      setGen(null);
    } catch (err) {
      const w = err.data && err.data.warnings;
      if (w) setGen((g) => ({ ...g, warnings: w }));
      setError(err.message || "Could not approve");
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  const setD = (k) => (e) => setGen((g) => ({ ...g, draft: { ...g.draft, [k]: e.target.value } }));
  const flagged = (field) => gen && gen.warnings.filter((w) => w.field === field);

  return (
    <div className="p-3 rounded-4 border" style={{ background: "#f4f8ff", borderColor: "#c7d7f5" }} id="aiContentPanel">
      <div className="d-flex align-items-center justify-content-between gap-2">
        <div>
          <strong className="small text-dark">AI Listing Assistant</strong>
          <div className="small text-muted">Drafts title, descriptions, SEO, alt text, FAQs and tags from the facts you enter. You review everything.</div>
        </div>
        <button type="button" className="btn btn-sm btn-outline-primary rounded-pill" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Hide" : "Open"}
        </button>
      </div>
      {open && (
        <div className="mt-3">
          {!status.enabled ? (
            <div className="alert alert-secondary small mb-0">AI is not configured on this server. Ask your developer to set <code>AI_PROVIDER</code> and an API key.</div>
          ) : (
            <>
              {status.simulated && <div className="alert alert-warning small py-2">Simulated AI (development only) — output is placeholder text.</div>}
              <div className="row g-2">
                <div className="col-6 col-md-3"><label className="saas-field-label" htmlFor="aiSpecies">Fish species</label><input id="aiSpecies" className="form-control saas-input" value={species} onChange={(e) => setSpecies(e.target.value)} placeholder="e.g. Seer (Vanjaram)" /></div>
                <div className="col-6 col-md-3"><label className="saas-field-label" htmlFor="aiWeight">Weight / quantity</label><input id="aiWeight" className="form-control saas-input" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="e.g. 500 g" /></div>
                <div className="col-6 col-md-3"><label className="saas-field-label" htmlFor="aiCut">Cut / preparation</label><input id="aiCut" className="form-control saas-input" value={cut} onChange={(e) => setCut(e.target.value)} placeholder={facts.cut || "e.g. steaks"} /></div>
                <div className="col-6 col-md-3"><label className="saas-field-label" htmlFor="aiLang">Language</label>
                  <select id="aiLang" className="form-select saas-input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                    <option value="en">English</option><option value="ta">Tamil</option><option value="both">English + Tamil</option>
                  </select></div>
                <div className="col-12"><label className="saas-field-label" htmlFor="aiChars">Product characteristics (only facts you want stated)</label>
                  <textarea id="aiChars" rows={2} maxLength={500} className="form-control saas-input" value={characteristics} onChange={(e) => setCharacteristics(e.target.value)} placeholder="e.g. skin-on, bones included, cleaned and cut on request" /></div>
              </div>
              <div className="mt-2 d-flex gap-2 flex-wrap">
                <button type="button" className="btn btn-primary btn-sm rounded-pill px-3 fw-semibold" onClick={generate} disabled={busy} id="aiGenerateBtn">
                  {busy && !gen ? "Generating…" : gen ? "Regenerate" : "Generate draft"}
                </button>
              </div>
              {error && <div className="alert alert-danger small py-2 mt-2 mb-0" role="alert">{error}</div>}

              {gen && (
                <div className="mt-3 p-3 bg-white rounded-3 border" id="aiDraft">
                  <div className="small fw-semibold mb-2">Draft — edit freely, then approve</div>
                  {gen.warnings.length > 0 && (
                    <div className="alert alert-warning small" role="alert">
                      <strong>Check these claims.</strong> The AI wrote wording you did not provide:
                      <ul className="mb-1">
                        {gen.warnings.map((w, i) => <li key={i}><em>{w.field}</em>: “{w.match}” ({w.reason})</li>)}
                      </ul>
                      Edit them out, or tick below if you can stand behind them.
                      <div className="form-check mt-1">
                        <input id="aiAck" type="checkbox" className="form-check-input" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                        <label htmlFor="aiAck" className="form-check-label">I have verified these claims are true.</label>
                      </div>
                    </div>
                  )}
                  {[["title", "Title"], ["shortDescription", "Short description"], ["seoTitle", "SEO title"], ["metaDescription", "Meta description"], ["imageAlt", "Image alt text"], ["seoKeywords", "Keywords"], ["tags", "Tags"]].map(([k, label]) => (
                    <div className="mb-2" key={k}>
                      <label className="saas-field-label" htmlFor={`aiD-${k}`}>{label}</label>
                      <input id={`aiD-${k}`} className={`form-control saas-input${flagged(k).length ? " is-invalid" : ""}`} value={gen.draft[k]} onChange={setD(k)} />
                    </div>
                  ))}
                  <div className="mb-2">
                    <label className="saas-field-label" htmlFor="aiD-description">Detailed description</label>
                    <textarea id="aiD-description" rows={4} className={`form-control saas-input${flagged("description").length ? " is-invalid" : ""}`} value={gen.draft.description} onChange={setD("description")} />
                  </div>
                  <div className="mb-2">
                    <span className="saas-field-label">FAQs</span>
                    {gen.draft.faqs.map((f, i) => (
                      <div key={i} className="mb-1">
                        <input aria-label={`Draft FAQ ${i + 1} question`} className="form-control saas-input mb-1" value={f.question} onChange={(e) => setGen((g) => ({ ...g, draft: { ...g.draft, faqs: g.draft.faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) } }))} />
                        <input aria-label={`Draft FAQ ${i + 1} answer`} className="form-control saas-input" value={f.answer} onChange={(e) => setGen((g) => ({ ...g, draft: { ...g.draft, faqs: g.draft.faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) } }))} />
                      </div>
                    ))}
                  </div>
                  <div className="d-flex gap-2 flex-wrap">
                    <button type="button" className="btn btn-success btn-sm rounded-pill px-3 fw-semibold" onClick={approve} disabled={busy || (gen.warnings.length > 0 && !ack)} id="aiApproveBtn">
                      Approve &amp; fill form
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm rounded-pill" onClick={() => setGen(null)}>Discard</button>
                  </div>
                  <div className="small text-muted mt-2">Approving only fills the form. The product is not published until you click Save.</div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
