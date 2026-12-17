import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { isUploadedMediaUrl, resolveAssetUrl } from "../utils/assetUrl";

const ASPECTS = { free: null, "1:1": 1, "4:3": 4 / 3, "3:4": 3 / 4, "16:9": 16 / 9 };
const DEFAULTS = { rotate: 0, brightness: 100, contrast: 100, zoom: 1, offX: 0, offY: 0, aspect: "free", maxEdge: 1200 };

const AI_STYLE_PRESETS = [
  { key: "plain-light", label: "Studio Grey", swatch: "#e2e8f0" },
  { key: "plain-white", label: "Pure White", swatch: "#ffffff" },
  { key: "slate", label: "Dark Slate", swatch: "#334155" },
  { key: "top-down", label: "Top-Down", swatch: "#cbd5e1" },
  { key: "warm-neutral", label: "Warm Stone", swatch: "#f5efe6" }
];

const TONE_PRESETS = [
  { name: "Original", brightness: 100, contrast: 100 },
  { name: "Ice Fresh", brightness: 106, contrast: 108 },
  { name: "Crisp Studio", brightness: 104, contrast: 116 },
  { name: "Vibrant Catch", brightness: 108, contrast: 112 },
  { name: "Soft Natural", brightness: 103, contrast: 95 }
];

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image into editor"));
    img.src = src;
  });
}

// Pure render: rotate, crop (aspect/zoom/position), adjust, resize. Used for preview and saved export.
export function renderEdit(img, p, canvas, previewEdge) {
  const quarter = p.rotate % 180 !== 0;
  const W = quarter ? img.naturalHeight : img.naturalWidth;
  const H = quarter ? img.naturalWidth : img.naturalHeight;
  const a = ASPECTS[p.aspect] || W / H;
  let cw = W, ch = W / a;
  if (ch > H) { ch = H; cw = H * a; }
  cw /= p.zoom; ch /= p.zoom;
  const cx = W / 2 + (p.offX / 100) * ((W - cw) / 2);
  const cy = H / 2 + (p.offY / 100) * ((H - ch) / 2);
  const edge = Math.min(previewEdge || p.maxEdge, Math.max(cw, ch));
  const scale = edge / Math.max(cw, ch);
  canvas.width = Math.max(1, Math.round(cw * scale));
  canvas.height = Math.max(1, Math.round(ch * scale));
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.filter = `brightness(${p.brightness}%) contrast(${p.contrast}%)`;
  ctx.scale(scale, scale);
  ctx.translate(-(cx - cw / 2), -(cy - ch / 2));
  ctx.translate(W / 2, H / 2);
  ctx.rotate((p.rotate * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
  return { width: canvas.width, height: canvas.height };
}

/**
 * MarinaMarket Editorial Image Studio.
 * Works both as a dedicated Admin Portal page (mode="page") and as an interactive overlay from Product Modal (mode="modal").
 */
export default function ImageStudio({
  mode = "modal",
  open = true,
  onClose,
  images = [],
  products = [],
  max = 4,
  aiStatus: externalAiStatus = null,
  registerUpload,
  discardUpload,
  onUse,
  onProductSaved,
  showToast
}) {
  const [cands, setCands] = useState([]); // {url, kind: 'photo'|'edited'|'ai', style?, selected}
  const [selectedProdId, setSelectedProdId] = useState("");
  const [localAiStatus, setLocalAiStatus] = useState(externalAiStatus);
  const [selectedStyles, setSelectedStyles] = useState(["plain-light", "plain-white", "slate", "warm-neutral"]);
  const [editing, setEditing] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [p, setP] = useState(DEFAULTS);
  const [dims, setDims] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [confirmAi, setConfirmAi] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const generated = useRef(new Set());

  const activeAiStatus = externalAiStatus || localAiStatus;

  const refreshAiStatus = useCallback(() => {
    setLocalAiStatus(null);
    api
      .aiStatus()
      .then((res) => setLocalAiStatus(res || { enabled: false, images: false }))
      .catch((err) =>
        setLocalAiStatus({
          enabled: false,
          images: false,
          error: (err && err.message) || "Could not verify AI configuration on server"
        })
      );
  }, []);

  useEffect(() => {
    if (externalAiStatus) {
      setLocalAiStatus(externalAiStatus);
      return;
    }
    if (!open && mode === "modal") return;
    refreshAiStatus();
  }, [open, mode, externalAiStatus, refreshAiStatus]);

  useEffect(() => {
    if (!open && mode === "modal") return;
    generated.current = new Set();
    const initial = (Array.isArray(images) ? images : []).filter(Boolean);
    setCands(initial.map((u, idx) => ({ url: u, kind: "photo", selected: idx < max })));
    setEditing(null);
    setPreviewUrl(null);
    setP(DEFAULTS);
    setConfirmAi(false);
    setError("");
    setBusy("");
  }, [open, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = useCallback(() => {
    if (imgRef.current && canvasRef.current) {
      const size = renderEdit(imgRef.current, p, canvasRef.current, 720);
      setDims(size);
    }
  }, [p]);
  useEffect(draw, [draw, editing]);

  useEffect(() => {
    if (!editing) {
      imgRef.current = null;
      return undefined;
    }
    let live = true;
    loadImage(resolveAssetUrl(editing))
      .then((img) => {
        if (live) {
          imgRef.current = img;
          setP(DEFAULTS);
          setTimeout(draw, 0);
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      live = false;
    };
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (mode === "modal" && !open) return null;

  const selected = cands.filter((c) => c.selected);
  const hasAiSelected = selected.some((c) => c.kind === "ai");
  const set = (k) => (e) => setP((v) => ({ ...v, [k]: k === "aspect" ? e.target.value : Number(e.target.value) }));

  const trackTempUpload = (url) => {
    if (registerUpload) registerUpload(url);
    generated.current.add(url);
  };

  const cleanupTempUpload = async (url) => {
    if (discardUpload) {
      await discardUpload(url);
    } else if (url && isUploadedMediaUrl(url)) {
      await api.deleteUploadedMedia(url).catch(() => {});
    }
  };

  const handleLoadProduct = (prodId) => {
    setSelectedProdId(prodId);
    setError("");
    if (!prodId) return;
    const prod = products.find((item) => item.id === prodId);
    if (!prod) return;
    const urls =
      Array.isArray(prod.images) && prod.images.length
        ? prod.images.slice(0, max)
        : prod.image
        ? [prod.image]
        : [];
    setCands(urls.map((u, idx) => ({ url: u, kind: "photo", selected: idx < max })));
    setConfirmAi(false);
    if (showToast) showToast(`Loaded photos from ${prod.name}`);
  };

  const processUploadFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith("image/"));
    if (!files.length) return;
    setBusy("upload");
    setError("");
    try {
      const r = await api.uploadImages(files.slice(0, max));
      const urls = r.urls || [];
      urls.forEach(trackTempUpload);
      setCands((c) => {
        const curSelCount = c.filter((x) => x.selected).length;
        const added = urls.map((u, idx) => ({
          url: u,
          kind: "photo",
          selected: curSelCount + idx < max
        }));
        return [...c, ...added];
      });
      if (showToast) showToast(`Uploaded ${urls.length} studio photo${urls.length > 1 ? "s" : ""}`);
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setBusy("");
    }
  };

  const addUpload = async (e) => {
    const files = e.target.files;
    e.target.value = "";
    await processUploadFiles(files);
  };

  const saveEdit = async () => {
    if (!canvasRef.current || !imgRef.current) return;
    setBusy("edit");
    setError("");
    try {
      const out = document.createElement("canvas");
      renderEdit(imgRef.current, p, out);
      const blob = await new Promise((res) => out.toBlob(res, "image/jpeg", 0.92));
      if (!blob) throw new Error("Could not render edited image");
      const r = await api.uploadImage(new File([blob], "studio-edited.jpg", { type: "image/jpeg" }));
      trackTempUpload(r.url);
      setCands((c) => {
        const canSelect = c.filter((x) => x.selected).length < max;
        return [...c, { url: r.url, kind: "edited", selected: canSelect }];
      });
      setEditing(null);
      if (showToast) showToast("Edited photo saved to gallery!");
    } catch (err) {
      setError(err.message || "Could not save edited photo");
    } finally {
      setBusy("");
    }
  };

  const toggleStyle = (key) => {
    setSelectedStyles((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
  };

  const generateAi = async () => {
    const source = cands.find((c) => c.kind !== "ai" && c.selected) || cands.find((c) => c.kind !== "ai");
    if (!source) {
      setError("Add or select a real product photo first before generating AI studio variants.");
      return;
    }
    setBusy("ai");
    setError("");
    try {
      const r = await api.aiProductImages(source.url, selectedStyles.length || 4, selectedStyles);
      const items = Array.isArray(r.images) ? r.images : [];
      items.forEach((i) => trackTempUpload(i.url));
      setCands((c) => [
        ...c,
        ...items.map((i) => ({ url: i.url, kind: "ai", style: i.style, selected: false }))
      ]);
      if (r.failed && r.failed.length && showToast) {
        showToast(`${r.failed.length} variant(s) skipped; ${items.length} ready.`);
      } else if (showToast) {
        showToast(`Generated ${items.length} AI presentation variant(s)!`);
      }
    } catch (err) {
      setError(err.message || "AI image generation failed");
    } finally {
      setBusy("");
    }
  };

  const toggleSelect = (url) => {
    setCands((c) => {
      const target = c.find((x) => x.url === url);
      if (!target) return c;
      if (!target.selected && c.filter((x) => x.selected).length >= max) {
        setError(`You can select at most ${max} images per product.`);
        return c;
      }
      setError("");
      return c.map((x) => (x.url === url ? { ...x, selected: !x.selected } : x));
    });
  };

  const handleDiscardCand = async (cand) => {
    setCands((prev) => prev.filter((x) => x.url !== cand.url));
    if (generated.current.has(cand.url)) {
      generated.current.delete(cand.url);
      await cleanupTempUpload(cand.url);
    }
  };

  const applySelection = async () => {
    if (!selected.length) {
      setError("Select at least one image first.");
      return;
    }
    if (hasAiSelected && !confirmAi) {
      setError("Please confirm that the selected AI images accurately represent your product.");
      return;
    }

    const chosenUrls = selected.map((c) => c.url);
    if (mode === "page") {
      if (!selectedProdId) {
        setError("Choose a product in the selector bar above to apply these photos, or download them directly.");
        return;
      }
      setBusy("apply");
      try {
        await api.updateProduct(selectedProdId, {
          image: chosenUrls[0],
          images: chosenUrls
        });
        await Promise.all(
          cands
            .filter((c) => !c.selected && generated.current.has(c.url))
            .map((c) => cleanupTempUpload(c.url))
        );
        generated.current.clear();
        if (onProductSaved) await onProductSaved();
        if (showToast) showToast("Studio photos applied to product!");
      } catch (err) {
        setError(err.message || "Failed to save studio photos to product");
      } finally {
        setBusy("");
      }
      return;
    }

    await Promise.all(
      cands
        .filter((c) => !c.selected && generated.current.has(c.url))
        .map((c) => cleanupTempUpload(c.url))
    );
    if (onUse) onUse(chosenUrls);
    if (onClose) onClose();
  };

  const badgeMeta = {
    photo: { label: "Original Photo", cls: "studio-badge-photo" },
    edited: { label: "Edited Photo", cls: "studio-badge-edited" },
    ai: { label: "AI Variant", cls: "studio-badge-ai" }
  };

  const aiChecking = activeAiStatus === null;
  const aiEnabled = Boolean(activeAiStatus && activeAiStatus.images);
  const aiError = activeAiStatus && activeAiStatus.error ? String(activeAiStatus.error) : "";

  const shellContent = (
    <div className={`studio-shell ${mode === "page" ? "studio-shell-page" : "studio-shell-modal"}`} id="imageStudio">
      {/* Luxury MarinaMarket Studio Header */}
      <div className="studio-hero-bar">
        <div>
          <span className="studio-eyebrow">K.P.K Editorial Studio &bull; Media Lab</span>
          <h2 className="h4 fw-bold mb-1 text-white" style={{ fontFamily: "'Playfair Display', serif" }}>
            Product Image Studio
          </h2>
          <p className="small mb-0" style={{ color: "rgba(247, 238, 222, 0.8)" }}>
            Upload coastal catch photos, apply 1-click studio tones &amp; aspect crops, or create Gemini AI background variants.
          </p>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className={`studio-engine-pill ${aiEnabled ? "online" : "offline"}`}>
            <span className="studio-engine-dot" />
            {aiChecking
              ? "Checking Gemini Image AI..."
              : aiEnabled
              ? `Gemini Image AI (${activeAiStatus.imageModel || "Ready"})`
              : aiError
              ? "AI Status Unavailable"
              : "GEMINI_API_KEY Not Configured on Server"}
          </span>
          <span className="studio-counter-pill">
            {selected.length} / {max} Selected
          </span>
          {mode === "modal" && onClose && (
            <button type="button" className="btn btn-sm btn-outline-light rounded-pill px-3" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>

      <div className="studio-workspace">
        {error && (
          <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3 border-danger-subtle" role="alert">
            {error}
          </div>
        )}

        {!editing ? (
          <>
            {/* Page Mode: Product Selector Bar */}
            {mode === "page" && (
              <div className="studio-toolbar-card mb-3">
                <div className="row g-2 align-items-center">
                  <div className="col-12 col-md-5">
                    <label className="saas-field-label mb-1" htmlFor="studioProductPicker">
                      Target Product (Optional)
                    </label>
                    <select
                      id="studioProductPicker"
                      className="form-select saas-input"
                      value={selectedProdId}
                      onChange={(e) => handleLoadProduct(e.target.value)}
                    >
                      <option value="">Freehand Studio — Pick a catalog product to update...</option>
                      {products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.name} {prod.localName ? `(${prod.localName})` : ""} — ₹{prod.price}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-7 d-flex flex-wrap align-items-end justify-content-md-end gap-2">
                    <small className="text-muted">
                      Pick a product above to load its current photos, generate studio AI variants, and save directly back to the live storefront.
                    </small>
                  </div>
                </div>
              </div>
            )}

            {/* Studio Creation Controls: Dropzone + Gemini Style Generator */}
            <div className="row g-3 mb-4">
              <div className="col-12 col-lg-5">
                <label
                  htmlFor="studioUpload"
                  className={`studio-dropzone${dragOver ? " active" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOver(false);
                    await processUploadFiles(e.dataTransfer.files);
                  }}
                >
                  <div className="studio-dropzone-icon">+</div>
                  <div className="fw-bold text-dark small">
                    {busy === "upload" ? "Optimizing to WebP & Saving..." : "Drop product photos here or Click to Upload"}
                  </div>
                  <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                    Automatically compressed &amp; stored in PostgreSQL
                  </div>
                </label>
                <input
                  id="studioUpload"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  className="d-none"
                  onChange={addUpload}
                />
              </div>

              <div className="col-12 col-lg-7">
                <div className="studio-ai-card h-100">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                    <div>
                      <div className="fw-bold text-dark small">
                        Gemini AI Presentation Variants
                      </div>
                      <div className="text-muted" style={{ fontSize: "0.74rem" }}>
                        Re-presents your real catch on studio backdrops without altering fish shape, count, or cut.
                      </div>
                    </div>
                    {activeAiStatus && activeAiStatus.simulated && (
                      <span className="badge text-bg-warning">Simulated Dev Mode</span>
                    )}
                  </div>

                  <div className="d-flex flex-wrap gap-2 mb-3">
                    {AI_STYLE_PRESETS.map((st) => {
                      const active = selectedStyles.includes(st.key);
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => toggleStyle(st.key)}
                          className={`studio-style-chip${active ? " active" : ""}`}
                        >
                          <span className="studio-style-swatch" style={{ background: st.swatch }} />
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <button
                      type="button"
                      className="studio-ai-btn"
                      onClick={generateAi}
                      disabled={busy === "ai" || aiChecking || (!aiEnabled && !aiError)}
                      id="studioGenerateAi"
                      title={
                        aiEnabled
                          ? "Generate clean studio backgrounds"
                          : aiError || "Set GEMINI_API_KEY on server (.env locally / Vercel Environment Variables live)"
                      }
                    >
                      {busy === "ai"
                        ? `Rendering ${selectedStyles.length} AI Variants...`
                        : `Generate ${selectedStyles.length} AI Presentation Images`}
                    </button>
                    {!aiEnabled && !aiChecking && (
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <small className="text-danger fw-semibold" style={{ fontSize: "0.72rem" }}>
                          {aiError
                            ? `${aiError}`
                            : "Set GEMINI_API_KEY in server env (.env + restart locally, or Vercel Environment Variables live)"}
                        </small>
                        <button
                          type="button"
                          className="btn btn-sm btn-link p-0 text-decoration-none fw-semibold"
                          style={{ fontSize: "0.72rem" }}
                          onClick={refreshAiStatus}
                        >
                          Retry
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Studio Gallery Cards */}
            <div className="row g-3" id="studioGrid">
              {!cands.length ? (
                <div className="col-12">
                  <div className="studio-empty-state">
                    <div className="fw-bold text-dark mb-1">Your Studio Canvas is Empty</div>
                    <p className="small text-muted mb-0">
                      Upload a photo above or pick an existing product to start cropping, color-grading, or generating AI backgrounds.
                    </p>
                  </div>
                </div>
              ) : (
                cands.map((c) => {
                  const selOrder = selected.findIndex((s) => s.url === c.url) + 1;
                  const meta = badgeMeta[c.kind] || badgeMeta.photo;
                  return (
                    <div className="col-6 col-md-4 col-lg-3" key={c.url}>
                      <div className={`studio-item-card${c.selected ? " selected" : ""}`}>
                        <div className="studio-item-viewport" onClick={() => setPreviewUrl(c.url)}>
                          {selOrder > 0 && (
                            <span className="studio-order-pill">
                              {selOrder === 1 ? "#1 Main" : `#${selOrder}`}
                            </span>
                          )}
                          <img src={resolveAssetUrl(c.url)} alt={meta.label} />
                        </div>

                        <div className="studio-item-body">
                          <div className="d-flex align-items-center justify-content-between gap-1 mb-2">
                            <span className={`studio-kind-badge ${meta.cls}`}>{meta.label}</span>
                            {c.style && (
                              <span className="small text-muted text-truncate" style={{ fontSize: "0.68rem" }}>
                                {c.style}
                              </span>
                            )}
                          </div>

                          <div className="d-flex gap-1 flex-wrap">
                            <button
                              type="button"
                              className={`btn btn-sm rounded-pill flex-grow-1 fw-semibold ${
                                c.selected ? "btn-success" : "btn-outline-success"
                              }`}
                              style={{ fontSize: "0.74rem" }}
                              onClick={() => toggleSelect(c.url)}
                              aria-pressed={c.selected}
                            >
                              {c.selected ? "Selected ✓" : "Select"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-dark rounded-pill px-2"
                              style={{ fontSize: "0.74rem" }}
                              onClick={() => setEditing(c.url)}
                            >
                              Edit
                            </button>
                            <a
                              href={resolveAssetUrl(c.url)}
                              download={`marinamarket-${c.kind}.webp`}
                              className="btn btn-sm btn-light border rounded-pill px-2"
                              style={{ fontSize: "0.74rem" }}
                              title="Download photo"
                            >
                              ↓
                            </a>
                            <button
                              type="button"
                              className="btn btn-sm btn-light border text-danger rounded-pill px-2"
                              style={{ fontSize: "0.74rem" }}
                              title="Remove from studio"
                              onClick={() => handleDiscardCand(c)}
                            >
                              &times;
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Bottom Action Bar */}
            <div className="studio-footer-bar mt-4">
              <div>
                {hasAiSelected && (
                  <div className="form-check mb-0">
                    <input
                      id="studioConfirmAi"
                      type="checkbox"
                      className="form-check-input"
                      checked={confirmAi}
                      onChange={(e) => setConfirmAi(e.target.checked)}
                    />
                    <label htmlFor="studioConfirmAi" className="form-check-label small fw-semibold text-dark">
                      I confirm the selected AI-generated images accurately represent the real seafood catch.
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="studio-ai-btn px-4"
                onClick={applySelection}
                disabled={!selected.length || busy === "apply"}
                id="studioUse"
              >
                {busy === "apply"
                  ? "Saving to Product..."
                  : mode === "page"
                  ? selectedProdId
                    ? `Save ${selected.length} Image${selected.length === 1 ? "" : "s"} to Product`
                    : "Select a Product Above to Apply"
                  : `Use ${selected.length} Selected Image${selected.length === 1 ? "" : "s"} (First = Main)`}
              </button>
            </div>
          </>
        ) : (
          /* Pro Photo Edit & Filter Workspace */
          <div className="row g-4 align-items-start">
            <div className="col-12 col-lg-7">
              <div className="studio-canvas-frame">
                <div className="studio-canvas-meta">
                  <span>{dims.width && dims.height ? `${dims.width} × ${dims.height} px` : "Studio Canvas"}</span>
                  <span>Zoom {Math.round(p.zoom * 100)}% &bull; Rotate {p.rotate}&deg;</span>
                </div>
                <canvas ref={canvasRef} id="studioCanvas" className="studio-canvas-el" />
              </div>
            </div>

            <div className="col-12 col-lg-5">
              <div className="studio-controls-card">
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <strong className="small text-dark">Photography Presets &amp; Crop</strong>
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold"
                    onClick={() => setP(DEFAULTS)}
                  >
                    Reset All
                  </button>
                </div>

                {/* 1-Click Color Presets */}
                <div className="d-flex flex-wrap gap-1 mb-3">
                  {TONE_PRESETS.map((tp) => {
                    const active = p.brightness === tp.brightness && p.contrast === tp.contrast;
                    return (
                      <button
                        key={tp.name}
                        type="button"
                        onClick={() => setP((v) => ({ ...v, brightness: tp.brightness, contrast: tp.contrast }))}
                        className={`studio-preset-pill${active ? " active" : ""}`}
                      >
                        {tp.name}
                      </button>
                    );
                  })}
                </div>

                {/* Aspect Ratio Pills */}
                <div className="mb-3">
                  <label className="saas-field-label mb-1">Crop Ratio</label>
                  <div className="d-flex flex-wrap gap-1">
                    {Object.keys(ASPECTS).map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`studio-preset-pill${p.aspect === a ? " active" : ""}`}
                        onClick={() => setP((v) => ({ ...v, aspect: a }))}
                      >
                        {a === "free" ? "Original" : a}
                      </button>
                    ))}
                  </div>
                </div>

                {[
                  ["brightness", "Brightness", 60, 140, "%"],
                  ["contrast", "Contrast", 60, 140, "%"],
                  ["zoom", "Zoom", 1, 3, "x", 0.05],
                  ["offX", "Pan Horizontal", -100, 100, ""],
                  ["offY", "Pan Vertical", -100, 100, ""]
                ].map(([k, label, min, maxV, suffix, step]) => (
                  <div className="mb-2" key={k}>
                    <label className="saas-field-label d-flex justify-content-between mb-1" htmlFor={`ed-${k}`}>
                      <span>{label}</span>
                      <span className="text-dark">
                        {p[k]}
                        {suffix}
                      </span>
                    </label>
                    <input
                      id={`ed-${k}`}
                      type="range"
                      className="form-range"
                      min={min}
                      max={maxV}
                      step={step || 1}
                      value={p[k]}
                      onChange={set(k)}
                    />
                  </div>
                ))}

                <div className="row g-2 align-items-end my-2">
                  <div className="col-6">
                    <label className="saas-field-label" htmlFor="ed-size">
                      Output Size
                    </label>
                    <select id="ed-size" className="form-select saas-input" value={p.maxEdge} onChange={set("maxEdge")}>
                      {[800, 1200, 1600].map((n) => (
                        <option key={n} value={n}>
                          {n} px
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-6 d-flex gap-1">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-dark rounded-3 flex-grow-1"
                      onClick={() => setP((v) => ({ ...v, rotate: (v.rotate + 270) % 360 }))}
                    >
                      &#x27F2; 90&deg;
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-dark rounded-3 flex-grow-1"
                      onClick={() => setP((v) => ({ ...v, rotate: (v.rotate + 90) % 360 }))}
                    >
                      &#x27F3; 90&deg;
                    </button>
                  </div>
                </div>

                <div className="d-flex gap-2 mt-3 pt-2 border-top">
                  <button
                    type="button"
                    className="btn btn-success rounded-pill px-4 fw-semibold flex-grow-1"
                    onClick={saveEdit}
                    disabled={busy === "edit"}
                    id="studioSaveEdit"
                  >
                    {busy === "edit" ? "Saving..." : "Save Edited Photo"}
                  </button>
                  <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={() => setEditing(null)}>
                    Back
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lightbox Quick Preview */}
      {previewUrl && (
        <div className="studio-lightbox" onClick={() => setPreviewUrl(null)}>
          <div className="studio-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="kpk-offer-close ms-auto mb-2" onClick={() => setPreviewUrl(null)}>
              &times;
            </button>
            <img src={resolveAssetUrl(previewUrl)} alt="Studio preview" />
          </div>
        </div>
      )}
    </div>
  );

  if (mode === "page") return shellContent;

  return (
    <div role="dialog" aria-modal="true" aria-label="Image Studio" className="studio-modal-overlay">
      <div className="container py-3" style={{ maxWidth: "1080px" }}>
        {shellContent}
      </div>
    </div>
  );
}
