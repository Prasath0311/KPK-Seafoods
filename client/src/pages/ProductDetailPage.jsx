import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getAuthToken } from "../api/client";
import ProductCard from "../components/ProductCard";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { resolveAssetUrl } from "../utils/assetUrl";
import { getEffectivePrice, hasProductOffer } from "../utils/pricing";

export default function ProductDetailPage() {
  const { storefront, cart, wishlist, user, addToCart, toggleWishlist, openCart, showToast } = useStore();
  const { products, categories, brand } = storefront;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const videoRef = useRef(null);

  const reqId = searchParams.get("id");
  const product = useMemo(
    () => products.find((p) => p.id === reqId) || products[0] || null,
    [products, reqId]
  );

  const [qtyInput, setQtyInput] = useState("1");
  const [selectedCut, setSelectedCut] = useState("Cleaned & Ready");
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);

  useEffect(() => {
    if (!product) return;
    document.title = `${product.name} — Details & Ordering | MarinaMarket`;
    const cuts =
      Array.isArray(product.cuts) && product.cuts.length
        ? product.cuts
        : ["Cleaned & Ready", "Raw / Semi-Cleaned"];
    setSelectedCut(cuts[0]);
    setQtyInput("1");
    setActiveMediaIdx(0);
  }, [product]);

  useEffect(() => {
    refreshScrollReveals();
    bind3DTilt();
  }, [product, products.length]);

  if (!product) {
    return (
      <main className="py-5 text-center">
        <div className="container py-5">Loading fresh seafood details...</div>
      </main>
    );
  }

  const catObj = categories.find((c) => c.id === product.category);
  const productImages =
    Array.isArray(product.images) && product.images.length
      ? product.images.slice(0, 4)
      : [product.image];

  const mediaItems = productImages.map((src, i) => ({
    type: "image",
    src: resolveAssetUrl(src),
    label: `${product.name} view ${i + 1}`
  }));

  const productVideos = (
    Array.isArray(product.videos) && product.videos.length
      ? product.videos
      : product.video
      ? [product.video]
      : []
  )
    .filter(Boolean)
    .slice(0, 2);

  productVideos.forEach((vidSrc, idx) => {
    mediaItems.push({
      type: "video",
      src: resolveAssetUrl(vidSrc),
      label: productVideos.length > 1 ? `Video ${idx + 1}` : "Video"
    });
  });

  const activeMedia = mediaItems[activeMediaIdx] || mediaItems[0];
  const starCount = Math.min(5, Math.max(1, Math.round(Number(product.rating) || 5)));
  const nut = product.nutrition || { protein: "20g", omega3: "1.0g", calories: "120 kcal" };
  const cuts =
    Array.isArray(product.cuts) && product.cuts.length
      ? product.cuts
      : ["Cleaned & Ready", "Raw / Semi-Cleaned"];

  const cleaned = String(qtyInput || "").replace(/\D+/g, "");
  const safeQty = Math.min(25, Math.max(1, Math.floor(Number(cleaned) || 1)));
  const unitPrice = getEffectivePrice(product);
  const onOffer = hasProductOffer(product);
  const subtotal = safeQty * unitPrice;
  const freeMin = Number((brand && brand.freeDeliveryMin) || 499);
  const isLiked = wishlist.includes(product.id);
  const inCartItem = cart.find((i) => i.id === product.id);
  const related = products.filter((p) => p.id !== product.id).slice(0, 4);

  const handleMediaClick = (idx) => {
    setActiveMediaIdx(idx);
    const chosen = mediaItems[idx];
    if (chosen && chosen.type === "video") {
      setTimeout(() => {
        if (videoRef.current) videoRef.current.play().catch(() => {});
      }, 40);
    } else if (videoRef.current) {
      videoRef.current.pause();
    }
  };

  return (
    <main>
      {/* Top Breadcrumb Bar */}
      <section className="page-banner py-3">
        <div className="container">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <nav aria-label="Breadcrumb">
              <ol className="breadcrumb mb-0 small fw-semibold" id="productBreadcrumb">
                <li className="breadcrumb-item">
                  <Link to="/home" style={{ color: "var(--crimson)" }}>
                    Home
                  </Link>
                </li>
                <li className="breadcrumb-item">
                  <Link to="/shop" style={{ color: "var(--crimson)" }}>
                    Shop
                  </Link>
                </li>
                <li className="breadcrumb-item active" aria-current="page" id="breadItemName">
                  {product.name}
                </li>
              </ol>
            </nav>
            <Link to="/shop" className="filter-pill text-decoration-none py-1 px-3">
              &larr; Back to Shop
            </Link>
          </div>
        </div>
      </section>

      {/* Primary Item Details + Quantity & Cart Section */}
      <section className="screen-section pt-4 pb-4">
        <div className="container">
          <div className="row g-4 align-items-start">
            {/* Left: 3D Seafood Stage & Quick Nutrition */}
            <div className="col-12 col-lg-5 reveal-target">
              <div className="detail-stage-card card-3d p-4 position-relative text-center">
                <span
                  className="badge rounded-pill position-absolute top-0 start-0 m-3 px-3 py-2 fw-bold"
                  id="detailBadgePill"
                  style={{
                    background: "linear-gradient(135deg,var(--crimson),var(--crimson-dark))",
                    color: "var(--gold-bright)"
                  }}
                >
                  {product.badge || "Fresh Catch"}
                </span>

                <button
                  type="button"
                  className={`wishlist-btn${isLiked ? " active" : ""}`}
                  id="detailWishlistBtn"
                  aria-label="Save to favourites"
                  onClick={() => toggleWishlist(product.id)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>

                <div className="py-3">
                  {activeMedia.type === "video" ? (
                    <video
                      ref={videoRef}
                      id="detailMainVideo"
                      src={activeMedia.src}
                      controls
                      playsInline
                      className="w-100 rounded-4 mx-auto"
                      style={{ maxHeight: "360px", background: "#0b0e12" }}
                    />
                  ) : (
                    <img
                      src={activeMedia.src}
                      alt={product.name}
                      id="detailMainImg"
                      className="detail-main-img mx-auto d-block"
                    />
                  )}
                </div>

                <div className="d-flex flex-wrap justify-content-center gap-2 pb-2" id="detailMediaGallery">
                  {mediaItems.length > 1 &&
                    mediaItems.map((m, idx) =>
                      m.type === "video" ? (
                        <button
                          key={`vid-${idx}`}
                          type="button"
                          className={`detail-thumb-btn${activeMediaIdx === idx ? " active" : ""}`}
                          aria-label={`Play ${m.label}`}
                          style={{
                            background: "var(--obsidian)",
                            color: "var(--gold-bright)",
                            fontSize: "0.72rem",
                            fontWeight: 700
                          }}
                          onClick={() => handleMediaClick(idx)}
                        >
                          &#9654; {m.label}
                        </button>
                      ) : (
                        <button
                          key={`img-${idx}`}
                          type="button"
                          className={`detail-thumb-btn${activeMediaIdx === idx ? " active" : ""}`}
                          aria-label={m.label}
                          onClick={() => handleMediaClick(idx)}
                        >
                          <img src={m.src} alt={m.label} />
                        </button>
                      )
                    )}
                </div>

                <div
                  className="row g-2 mt-2 pt-3 border-top"
                  id="detailNutritionRow"
                  style={{ borderColor: "rgba(212,164,72,0.35)!important" }}
                >
                  <div className="col-4">
                    <div className="p-2 rounded-3 bg-white border">
                      <div className="small" style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                        Protein / 100g
                      </div>
                      <strong id="nutriProtein" style={{ color: "var(--crimson-dark)", fontSize: "0.9rem" }}>
                        {nut.protein}
                      </strong>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="p-2 rounded-3 bg-white border">
                      <div className="small" style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                        Omega-3
                      </div>
                      <strong id="nutriOmega" style={{ color: "var(--crimson-dark)", fontSize: "0.9rem" }}>
                        {nut.omega3}
                      </strong>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="p-2 rounded-3 bg-white border">
                      <div className="small" style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                        Calories
                      </div>
                      <strong id="nutriCalories" style={{ color: "var(--crimson-dark)", fontSize: "0.9rem" }}>
                        {nut.calories}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Full Product Specs + Cut Options + Quantity & Cart Box */}
            <div className="col-12 col-lg-7 reveal-target">
              <div className="surface-card p-3 p-md-4">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                  <span
                    className="fw-bold text-uppercase"
                    id="detailLocalName"
                    style={{ color: "var(--crimson)", letterSpacing: "0.08em", fontSize: "0.76rem" }}
                  >
                    {product.localName || "Coastal Catch"}
                    {catObj ? ` • ${catObj.name}` : ""}
                  </span>
                  <span className="badge rounded-pill" style={{ background: "#dcfce7", color: "#166534", fontSize: "0.72rem" }}>
                    &#10003; Fresh In Stock &bull; 90-Min Express
                  </span>
                </div>

                <h1 className="h2 fw-bold mb-2" id="detailTitle" style={{ color: "var(--obsidian)" }}>
                  {product.name}
                </h1>

                <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
                  <span className="d-inline-flex align-items-center gap-1 fw-semibold small" style={{ color: "var(--obsidian)" }}>
                    <span id="detailStarsRow" style={{ color: "var(--gold)", letterSpacing: "1px" }}>
                      {"★".repeat(starCount) + "☆".repeat(5 - starCount)}
                    </span>
                    <span id="detailRatingText">
                      {product.rating} ({product.reviews || "Verified"} Reviews)
                    </span>
                  </span>
                  <span className="small" style={{ color: "var(--text-muted)" }} id="detailWeightText">
                    {product.netWeight || "Gross 1000g • Cleaned on Ice"}
                  </span>
                </div>

                <div
                  className="d-flex align-items-baseline gap-2 mb-3 pb-3 border-bottom"
                  style={{ borderColor: "var(--border-light)!important" }}
                >
                  <span
                    className="display-6 fw-bold"
                    id="detailUnitPrice"
                    style={{ color: "var(--crimson-dark)", fontFamily: "'Playfair Display',serif" }}
                  >
                    ₹{unitPrice}
                  </span>
                  {onOffer && (
                    <>
                      <span className="text-decoration-line-through fw-semibold" style={{ color: "var(--text-muted)" }}>
                        ₹{product.price}
                      </span>
                      <span className="badge rounded-pill bg-danger text-white" style={{ fontSize: "0.74rem" }}>
                        {product.offerPercent}% OFF
                      </span>
                    </>
                  )}
                  <span className="fw-semibold" id="detailUnitLabel" style={{ color: "var(--text-muted)" }}>
                    / {product.unit}
                  </span>
                  <span className="ms-auto small fw-semibold" style={{ color: "var(--crimson)" }}>
                    Zero Chemicals &bull; RO Washed
                  </span>
                </div>

                <p className="mb-2" id="detailShortDesc" style={{ color: "var(--obsidian)", fontWeight: 500, fontSize: "0.96rem" }}>
                  {product.description}
                </p>
                <p className="mb-3 small" id="detailFullStory" style={{ color: "var(--text-muted)", lineHeight: 1.6 }}>
                  {product.story}
                </p>

                {/* Preferred Cut / Prep Style Dropdown */}
                <div className="mb-3">
                  <label htmlFor="cutSelectDropdown" className="small fw-bold d-block mb-2" style={{ color: "var(--obsidian)" }}>
                    Choose Cut / Preparation Style:{" "}
                    <span id="selectedCutLabel" style={{ color: "var(--crimson)" }}>
                      {selectedCut}
                    </span>
                  </label>
                  <select
                    id="cutSelectDropdown"
                    className="form-select rounded-pill px-3 fw-semibold"
                    style={{ maxWidth: "300px", borderColor: "#dfd0b6", background: "#fcfaf6", fontSize: "0.88rem" }}
                    value={selectedCut}
                    onChange={(e) => setSelectedCut(e.target.value)}
                  >
                    {cuts.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Quantity Selector & Cart Action Box */}
                <div
                  className="p-3 rounded-4 border mb-3"
                  style={{ background: "var(--cream-card)", borderColor: "rgba(212,164,72,0.48)!important" }}
                >
                  <div className="row g-3 align-items-center">
                    <div className="col-12 col-sm-6">
                      <label htmlFor="detailQtyInput" className="small fw-bold d-block mb-2" style={{ color: "var(--obsidian)" }}>
                        Select Quantity (<span id="qtyUnitText">{product.unit}</span>)
                      </label>
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <div className="qty-stepper-wrap">
                          <button
                            type="button"
                            className="qty-stepper-btn"
                            id="qtyDecBtn"
                            aria-label="Decrease quantity"
                            onClick={() => setQtyInput(String(Math.max(1, safeQty - 1)))}
                          >
                            &minus;
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            id="detailQtyInput"
                            className="qty-stepper-input"
                            value={qtyInput}
                            maxLength={2}
                            aria-label="Quantity"
                            onChange={(e) => {
                              const clean = e.target.value.replace(/\D+/g, "");
                              const clamped = clean ? String(Math.min(25, Math.max(1, Number(clean)))) : "1";
                              setQtyInput(clamped);
                            }}
                          />
                          <button
                            type="button"
                            className="qty-stepper-btn"
                            id="qtyIncBtn"
                            aria-label="Increase quantity"
                            onClick={() => setQtyInput(String(Math.min(25, safeQty + 1)))}
                          >
                            +
                          </button>
                        </div>

                        <div className="d-flex gap-1" id="qtyPresetWrap">
                          {[1, 2, 3, 5].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`qty-preset-btn${safeQty === preset ? " active" : ""}`}
                              onClick={() => setQtyInput(String(preset))}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="col-12 col-sm-6 text-sm-end">
                      <div className="small" style={{ color: "var(--text-muted)" }}>
                        Order Subtotal (<span id="calcQtyText">{safeQty} {product.unit}</span>)
                      </div>
                      <div
                        className="h3 fw-bold mb-0"
                        id="calcSubtotalText"
                        style={{ color: "var(--crimson-dark)", fontFamily: "'Playfair Display',serif" }}
                      >
                        ₹{subtotal}
                      </div>
                      <small
                        id="calcDeliveryHint"
                        style={{ color: subtotal >= freeMin ? "#15803d" : "var(--crimson)", fontWeight: 600, fontSize: "0.74rem" }}
                      >
                        {subtotal >= freeMin
                          ? "✓ Qualifies for FREE Home Delivery!"
                          : `Add ₹${freeMin - subtotal} more for FREE Delivery`}
                      </small>
                    </div>
                  </div>

                  <div className="row g-2 mt-3">
                    <div className="col-12 col-sm-7">
                      <button
                        type="button"
                        className="btn-primary-brand w-100 justify-content-center py-2"
                        id="detailAddToCartBtn"
                        style={{ height: "46px", fontSize: "0.94rem" }}
                        onClick={(e) => addToCart(product.id, e.currentTarget, safeQty)}
                      >
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="9" cy="21" r="1" />
                          <circle cx="20" cy="21" r="1" />
                          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                        </svg>
                        <span id="detailAddBtnLabel">
                          Add {safeQty} {product.unit} to Cart — ₹{subtotal}
                        </span>
                      </button>
                    </div>
                    <div className="col-12 col-sm-5">
                      <button
                        type="button"
                        className="btn btn-dark rounded-pill w-100 fw-semibold"
                        id="detailBuyNowBtn"
                        style={{ height: "46px", fontSize: "0.9rem" }}
                        onClick={() => {
                          addToCart(product.id, null, safeQty, { silent: true });
                          if (!user || !getAuthToken()) {
                            showToast("Please sign in to proceed to payment");
                            navigate("/login?redirect=/checkout");
                            return;
                          }
                          navigate("/checkout");
                        }}
                      >
                        Proceed to Pay &rarr;
                      </button>
                    </div>
                  </div>

                  {inCartItem && inCartItem.qty > 0 && (
                    <div
                      className="mt-2 pt-2 border-top"
                      id="inCartStatusRow"
                      style={{ borderColor: "rgba(212,164,72,0.3)!important" }}
                    >
                      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <small className="fw-semibold" style={{ color: "#15803d" }}>
                          &#10003; Currently in Cart:{" "}
                          <span id="inCartQtyCount">
                            {inCartItem.qty} {product.unit}
                          </span>{" "}
                          (<span id="inCartSubtotalNow">₹{inCartItem.qty * unitPrice}</span>)
                        </small>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 fw-bold text-decoration-none"
                          id="openCartFromDetailBtn"
                          style={{ color: "var(--crimson)", fontSize: "0.8rem" }}
                          onClick={openCart}
                        >
                          Open Cart &amp; Edit &rarr;
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Complete Specifications Grid */}
      <section className="screen-section pt-2 pb-4">
        <div className="container">
          <div className="row g-3 reveal-target">
            <div className="col-12 col-md-6 col-lg-3">
              <div className="spec-info-card p-3 h-100">
                <div className="small fw-bold text-uppercase mb-1" style={{ color: "var(--crimson)", fontSize: "0.72rem" }}>
                  Harbour Origin
                </div>
                <p className="small mb-0 fw-medium" id="specOrigin" style={{ color: "var(--obsidian)" }}>
                  {product.origin || "Chennai Harbour Morning Catch"}
                </p>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="spec-info-card p-3 h-100">
                <div className="small fw-bold text-uppercase mb-1" style={{ color: "var(--crimson)", fontSize: "0.72rem" }}>
                  Hygienic Preparation
                </div>
                <p className="small mb-0 fw-medium" id="specPrep" style={{ color: "var(--obsidian)" }}>
                  {product.prepNote || "RO water rinsed and vacuum-packed on ice."}
                </p>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="spec-info-card p-3 h-100">
                <div className="small fw-bold text-uppercase mb-1" style={{ color: "var(--crimson)", fontSize: "0.72rem" }}>
                  Best Cooking Styles
                </div>
                <div className="d-flex flex-wrap gap-1 mt-1" id="specCookingWrap">
                  {(product.cookingBest || ["Fry", "Curry", "Grill"]).map((dish) => (
                    <span
                      key={dish}
                      className="badge rounded-pill"
                      style={{
                        background: "var(--cream-card)",
                        color: "var(--obsidian)",
                        border: "1px solid var(--border-light)"
                      }}
                    >
                      {dish}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="spec-info-card p-3 h-100">
                <div className="small fw-bold text-uppercase mb-1" style={{ color: "var(--crimson)", fontSize: "0.72rem" }}>
                  Chilled Storage &amp; Shelf Life
                </div>
                <p className="small mb-0 fw-medium" id="specStorage" style={{ color: "var(--obsidian)" }}>
                  {product.shelfLife || "Keep chilled 0–4°C • Best within 48 hrs."}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* More Fresh Catch Picks */}
      <section className="screen-section pt-2 pb-5">
        <div className="container">
          <div className="d-flex align-items-center justify-content-between mb-3 reveal-target">
            <h2 className="h4 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
              More Boat-Fresh Catch
            </h2>
            <Link to="/shop" className="fw-semibold small text-decoration-none" style={{ color: "var(--crimson)" }}>
              View Full Market &rarr;
            </Link>
          </div>
          <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-4 g-3" id="relatedProductsGrid">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
