import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const LIFESTYLE_STEPS = [
  {
    id: "fresh-selection",
    stepNumber: "01",
    eyebrow: "Fresh Selection",
    heading: "Freshness Starts Here",
    description: "Every meal begins with carefully selected seafood.",
    image: "/assets/images/lifestyle-fresh-selection.jpg",
    alt: "Fresh king fish and prawns arranged neatly on crushed ice"
  },
  {
    id: "clean-pack",
    stepNumber: "02",
    eyebrow: "Clean & Pack",
    heading: "Cleaned With Care",
    description: "Prepared and packed with care for your kitchen.",
    image: "/assets/images/lifestyle-clean-pack.jpg",
    alt: "Hygienic fish cleaning and chilled insulated seafood packaging"
  },
  {
    id: "delivered-door",
    stepNumber: "03",
    eyebrow: "Delivered to Your Door",
    heading: "Freshness at Your Doorstep",
    description: "Your seafood order makes its way straight to your home.",
    image: "/assets/images/lifestyle-door-delivery.jpg",
    alt: "Ice-chilled seafood box delivered fresh at a welcoming Indian doorstep"
  },
  {
    id: "cook-delicious",
    stepNumber: "04",
    eyebrow: "Cook Something Delicious",
    heading: "Turn Freshness Into Flavour",
    description: "Create delicious seafood moments with your favourite varieties.",
    image: "/assets/images/lifestyle-cook-table.jpg",
    alt: "Indian fish curry and golden pan-fried fish steaks ready on a dining table"
  }
];

function buildWavePath(cx, ys, amp) {
  if (!ys || ys.length < 2) return "";
  let d = `M ${cx} ${ys[0].toFixed(1)}`;
  for (let i = 0; i < ys.length - 1; i++) {
    const yStart = ys[i];
    const yEnd = ys[i + 1];
    const h = Math.max(20, yEnd - yStart);
    const dir = i % 2 === 0 ? 1 : -1;
    const ctrlX = cx + dir * amp;
    if (i === 0) {
      d += ` C ${ctrlX.toFixed(1)} ${(yStart + h * 0.34).toFixed(1)}, ${ctrlX.toFixed(1)} ${(
        yStart +
        h * 0.66
      ).toFixed(1)}, ${cx} ${yEnd.toFixed(1)}`;
    } else {
      d += ` S ${ctrlX.toFixed(1)} ${(yStart + h * 0.66).toFixed(1)}, ${cx} ${yEnd.toFixed(1)}`;
    }
  }
  return d;
}

export default function SeafoodLifestyleSection() {
  const timelineRef = useRef(null);
  const waterWrapRef = useRef(null);
  const svgRef = useRef(null);
  const guidePathRef = useRef(null);
  const altGuidePathRef = useRef(null);
  const braidPathRef = useRef(null);
  const haloPathRef = useRef(null);
  const streamPathRef = useRef(null);
  const shimmerPathRef = useRef(null);
  const clipRectRef = useRef(null);
  const swimRef = useRef(null);
  const fishRef = useRef(null);
  const stepRefs = useRef([]);
  const nodeRefs = useRef([]);

  const [visibleSteps, setVisibleSteps] = useState({});
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  const activeIdxRef = useRef(0);
  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const totalLenRef = useRef(0);
  const nodeOffsetsRef = useRef([]);
  const spanHeightRef = useRef(0);
  const animRafRef = useRef(null);

  // Reveal each storytelling step smoothly as user scrolls into view
  useEffect(() => {
    const els = stepRefs.current.filter(Boolean);
    if (!els.length) return;

    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      const all = {};
      LIFESTYLE_STEPS.forEach((_, i) => {
        all[i] = true;
      });
      setVisibleSteps(all);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute("data-step-index"));
            if (!Number.isNaN(idx)) {
              setVisibleSteps((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
            }
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Dynamically draw sinuous water stream connecting 01 -> 02 -> 03 -> 04 and animate flowing water on scroll
  useEffect(() => {
    const applyVisuals = (p) => {
      const pathEl = streamPathRef.current;
      const totalLen = totalLenRef.current;
      if (!pathEl || totalLen <= 0) return;

      const clamped = Math.max(0, Math.min(1, p));
      const drawnLen = clamped * totalLen;
      const dashStr = `${totalLen.toFixed(1)}`;
      const offsetStr = `${(totalLen - drawnLen).toFixed(1)}`;

      pathEl.style.strokeDasharray = dashStr;
      pathEl.style.strokeDashoffset = offsetStr;

      if (haloPathRef.current) {
        haloPathRef.current.style.strokeDasharray = dashStr;
        haloPathRef.current.style.strokeDashoffset = offsetStr;
      }

      const pt = pathEl.getPointAtLength(drawnLen);
      if (clipRectRef.current) {
        clipRectRef.current.setAttribute("height", Math.max(0, pt.y).toFixed(1));
      }

      if (swimRef.current) {
        const eps = 3;
        const pAhead =
          drawnLen + eps <= totalLen
            ? pathEl.getPointAtLength(drawnLen + eps)
            : pt;
        const pBehind =
          drawnLen + eps <= totalLen
            ? pt
            : pathEl.getPointAtLength(Math.max(0, drawnLen - eps));
        const angleDeg =
          (Math.atan2(pAhead.y - pBehind.y, pAhead.x - pBehind.x) * 180) / Math.PI - 90;

        swimRef.current.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(
          1
        )}px, 0) translate(-50%, -50%) rotate(${angleDeg.toFixed(1)}deg)`;
      }

      if (fishRef.current) {
        const showFish = drawnLen >= 42;
        fishRef.current.style.opacity = showFish ? "1" : "0";
        const fishLen = Math.max(0, drawnLen * 0.54);
        const fPt = pathEl.getPointAtLength(fishLen);
        const fEps = 3;
        const fAhead =
          fishLen + fEps <= totalLen ? pathEl.getPointAtLength(fishLen + fEps) : fPt;
        const fBehind =
          fishLen + fEps <= totalLen ? fPt : pathEl.getPointAtLength(Math.max(0, fishLen - fEps));
        const fishAngle =
          ((Math.atan2(fAhead.y - fBehind.y, fAhead.x - fBehind.x) * 180) / Math.PI - 90) * 0.38;

        fishRef.current.style.transform = `translate3d(${fPt.x.toFixed(1)}px, ${fPt.y.toFixed(
          1
        )}px, 0) translate(-50%, -50%) rotate(${fishAngle.toFixed(1)}deg)`;
      }

      const nodeYs = nodeOffsetsRef.current;
      nodeRefs.current.forEach((node, idx) => {
        if (!node) return;
        const nodeY = nodeYs[idx] ?? 0;
        if (pt.y >= nodeY - 6 && (clamped > 0 || idx === 0)) {
          node.classList.add("is-active");
        } else {
          node.classList.remove("is-active");
        }
      });
    };

    const tickAnimation = () => {
      const target = targetProgressRef.current;
      let current = currentProgressRef.current;
      current += (target - current) * 0.13;
      if (Math.abs(target - current) < 0.0008) {
        current = target;
      }

      currentProgressRef.current = current;
      applyVisuals(current);

      if (Math.abs(target - current) >= 0.0008) {
        animRafRef.current = window.requestAnimationFrame(tickAnimation);
      } else {
        animRafRef.current = null;
      }
    };

    const startTick = () => {
      if (animRafRef.current === null) {
        animRafRef.current = window.requestAnimationFrame(tickAnimation);
      }
    };

    const syncWaveGeometryAndScroll = () => {
      const tlEl = timelineRef.current;
      const wrapEl = waterWrapRef.current;
      const svgEl = svgRef.current;
      const nodes = nodeRefs.current;
      const firstNode = nodes[0];
      const lastNode = nodes[LIFESTYLE_STEPS.length - 1];

      if (!tlEl || !wrapEl || !svgEl || !firstNode || !lastNode) return;

      const tlRect = tlEl.getBoundingClientRect();
      const firstRect = firstNode.getBoundingClientRect();
      const lastRect = lastNode.getBoundingClientRect();

      const firstCenterRel = firstRect.top - tlRect.top + firstRect.height / 2;
      const lastCenterRel = lastRect.top - tlRect.top + lastRect.height / 2;
      const span = Math.max(40, lastCenterRel - firstCenterRel);

      wrapEl.style.top = `${firstCenterRel.toFixed(1)}px`;
      wrapEl.style.height = `${span.toFixed(1)}px`;
      spanHeightRef.current = span;

      const wrapWidth = wrapEl.clientWidth || 88;
      const cx = wrapWidth / 2;
      const amp = wrapWidth >= 60 ? 22 : 9;

      const relNodeYs = nodes.map((n) => {
        if (!n) return 0;
        const r = n.getBoundingClientRect();
        return r.top + r.height / 2 - (firstRect.top + firstRect.height / 2);
      });
      nodeOffsetsRef.current = relNodeYs;

      svgEl.setAttribute("viewBox", `0 0 ${wrapWidth} ${span.toFixed(1)}`);
      if (clipRectRef.current) {
        clipRectRef.current.setAttribute("width", String(wrapWidth));
      }

      const d = buildWavePath(cx, relNodeYs, amp);
      const braidD = buildWavePath(cx, relNodeYs, -Math.round(amp * 0.68));
      [guidePathRef, haloPathRef, streamPathRef, shimmerPathRef].forEach((ref) => {
        if (ref.current) ref.current.setAttribute("d", d);
      });
      if (braidPathRef.current) {
        braidPathRef.current.setAttribute("d", braidD);
      }
      if (altGuidePathRef.current) {
        altGuidePathRef.current.setAttribute("d", braidD);
      }

      if (streamPathRef.current) {
        totalLenRef.current = streamPathRef.current.getTotalLength();
      }

      const vh = window.innerHeight || 800;
      const startPoint = vh * 0.86;
      const endPoint = vh * 0.54;
      const firstViewportCenter = firstRect.top + firstRect.height / 2;
      const lastViewportCenter = lastRect.top + lastRect.height / 2;
      const nodeSpan = Math.max(1, lastViewportCenter - firstViewportCenter);
      const totalScrollTravel = Math.max(1, nodeSpan + (startPoint - endPoint));

      let target = (startPoint - firstViewportCenter) / totalScrollTravel;
      const atPageBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 16;
      if (atPageBottom && lastViewportCenter < vh) {
        target = 1;
      }
      targetProgressRef.current = Math.max(0, Math.min(1, target));

      const readingLine = vh * 0.58;
      let closestIdx = 0;
      let closestDist = Infinity;
      stepRefs.current.forEach((node, idx) => {
        if (!node) return;
        const nRect = node.getBoundingClientRect();
        const center = nRect.top + nRect.height / 2;
        const dist = Math.abs(center - readingLine);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = idx;
        }
      });
      if (closestIdx !== activeIdxRef.current) {
        activeIdxRef.current = closestIdx;
        setActiveStepIndex(closestIdx);
      }

      applyVisuals(currentProgressRef.current);
      startTick();
    };

    let queued = false;
    const onScrollOrResize = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(() => {
        queued = false;
        syncWaveGeometryAndScroll();
      });
    };

    syncWaveGeometryAndScroll();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onScrollOrResize);
      if (timelineRef.current) ro.observe(timelineRef.current);
      if (document.body) ro.observe(document.body);
    }

    return () => {
      if (animRafRef.current !== null) window.cancelAnimationFrame(animRafRef.current);
      if (ro) ro.disconnect();
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, []);

  return (
    <section
      className="screen-section lifestyle-section"
      id="seafood-lifestyle"
      aria-labelledby="lifestyleSectionHeading"
    >
      <div className="container">
        {/* Clean Editorial Header */}
        <div className="text-center mb-4 reveal-target">
          <div className="lifestyle-eyebrow-pill mb-2">From Our Market to Your Table</div>
          <div className="d-flex align-items-center justify-content-center gap-3">
            <span className="section-line d-none d-sm-block" />
            <h2 className="section-title mb-0" id="lifestyleSectionHeading">
              Our Seafood Lifestyle
            </h2>
            <span className="section-line right d-none d-sm-block" />
          </div>
          <p className="mt-1 mb-0 mx-auto" style={{ color: "var(--text-muted)", fontSize: "0.93rem", maxWidth: "520px" }}>
            From dawn harbour selection to hygienic packing, doorstep chill delivery, and your kitchen table.
          </p>
        </div>

        {/* Scroll-Animated Flowing Water Stream Timeline */}
        <div className="lifestyle-timeline" ref={timelineRef}>
          <div className="lifestyle-water-wrap" ref={waterWrapRef} aria-hidden="true">
            <svg
              ref={svgRef}
              className="lifestyle-water-svg"
              width="100%"
              height="100%"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="lifestyleWaterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#d4a448" />
                  <stop offset="38%" stopColor="#b91c1c" />
                  <stop offset="72%" stopColor="#8f1626" />
                  <stop offset="100%" stopColor="#680d19" />
                </linearGradient>
                <linearGradient id="lifestyleBraidGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#f0c975" stopOpacity="0.65" />
                  <stop offset="50%" stopColor="#d4a448" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#8f1626" stopOpacity="0.45" />
                </linearGradient>
                <clipPath id="lifestyleWaterRevealClip">
                  <rect ref={clipRectRef} x="0" y="0" width="88" height="0" />
                </clipPath>
              </defs>

              {/* Subtle complementary dashed wave ribbon alongside main stream */}
              <path
                ref={altGuidePathRef}
                className="lifestyle-water-guide lifestyle-water-guide--alt"
                fill="none"
              />

              {/* Unscrolled dashed gold stream path ahead */}
              <path ref={guidePathRef} className="lifestyle-water-guide" fill="none" />

              {/* Complementary delicate woven gold wake filament */}
              <path
                ref={braidPathRef}
                className="lifestyle-water-braid"
                stroke="url(#lifestyleBraidGrad)"
                clipPath="url(#lifestyleWaterRevealClip)"
                fill="none"
              />

              {/* Warm champagne-gold glow halo along revealed stream */}
              <path ref={haloPathRef} className="lifestyle-water-halo" fill="none" />

              {/* Main flowing crimson-gold stream drawn smoothly on scroll */}
              <path
                id="lifestyleMainStreamPath"
                ref={streamPathRef}
                className="lifestyle-water-stream"
                stroke="url(#lifestyleWaterGrad)"
                fill="none"
              />

              {/* Animated pearl-gold current shimmer flowing continuously inside revealed stream */}
              <path
                ref={shimmerPathRef}
                className="lifestyle-water-shimmer"
                clipPath="url(#lifestyleWaterRevealClip)"
                fill="none"
              />

              {/* Luminous golden droplets traveling smoothly along the revealed stream */}
              <g clipPath="url(#lifestyleWaterRevealClip)">
                <circle r="3.4" fill="#fff7e0" opacity="0.95" className="lifestyle-water-bead">
                  <animateMotion dur="3.6s" repeatCount="indefinite" begin="0s">
                    <mpath href="#lifestyleMainStreamPath" />
                  </animateMotion>
                </circle>
                <circle r="2.7" fill="#f0c975" opacity="0.9" className="lifestyle-water-bead">
                  <animateMotion dur="3.6s" repeatCount="indefinite" begin="1.8s">
                    <mpath href="#lifestyleMainStreamPath" />
                  </animateMotion>
                </circle>
              </g>
            </svg>

            <span className="lifestyle-fish-buddy" ref={fishRef} aria-hidden="true">
              <span className="lifestyle-fish-sway">
                <svg viewBox="0 0 64 64" width="26" height="26" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <radialGradient id="lifestyleBuddyFishGrad" cx="38%" cy="32%" r="68%">
                      <stop offset="0%" stopColor="#F87171" />
                      <stop offset="55%" stopColor="#B91C1C" />
                      <stop offset="100%" stopColor="#6E1010" />
                    </radialGradient>
                  </defs>
                  <path
                    d="M26 48 L15 61 L32 54 L49 61 L38 48 Z"
                    fill="#E5B95C"
                    stroke="#18120B"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27 12 C29 3, 35 3, 37 12 Z"
                    fill="#F0C975"
                    stroke="#18120B"
                    strokeWidth="1.8"
                  />
                  <ellipse
                    cx="32"
                    cy="31"
                    rx="18"
                    ry="20"
                    fill="url(#lifestyleBuddyFishGrad)"
                    stroke="#18120B"
                    strokeWidth="2"
                  />
                  <ellipse cx="32" cy="36" rx="12" ry="12" fill="#FFF3DA" opacity="0.95" />
                  <path d="M14 29 C5 25, 4 34, 14 36 Z" fill="#E5B95C" stroke="#18120B" strokeWidth="1.7" />
                  <path d="M50 29 C59 25, 60 34, 50 36 Z" fill="#E5B95C" stroke="#18120B" strokeWidth="1.7" />
                  <circle cx="25.5" cy="24" r="4.2" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.5" />
                  <circle cx="25.5" cy="24.2" r="2.2" fill="#0B0E12" />
                  <circle cx="24.7" cy="23.2" r="0.9" fill="#FFFFFF" />
                  <circle cx="38.5" cy="24" r="4.2" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.5" />
                  <circle cx="38.5" cy="24.2" r="2.2" fill="#0B0E12" />
                  <circle cx="37.7" cy="23.2" r="0.9" fill="#FFFFFF" />
                  <ellipse cx="19" cy="29.5" rx="2.4" ry="1.4" fill="#F0C975" opacity="0.88" />
                  <ellipse cx="45" cy="29.5" rx="2.4" ry="1.4" fill="#F0C975" opacity="0.88" />
                  <path d="M24 31 Q32 39 40 31 Z" fill="#18120B" />
                  <path d="M27.5 33.5 Q32 36.5 36.5 33.5 C35 35.8 29 35.8 27.5 33.5 Z" fill="#F87171" />
                </svg>
              </span>
              <span className="lifestyle-fish-bubble lifestyle-fish-bubble--a" />
              <span className="lifestyle-fish-bubble lifestyle-fish-bubble--b" />
            </span>

            <span className="lifestyle-swim-marker" ref={swimRef}>
              <span className="lifestyle-swim-bob">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                  <path d="M12 20c3.6-3.2 5.4-6.4 5.4-9.8 0-2.7-1.6-5.2-4.1-6.5L14.8 1H9.2l1.5 2.7C8.2 5 6.6 7.5 6.6 10.2c0 3.4 1.8 6.6 5.4 9.8zm0-9.2a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6z" />
                </svg>
              </span>
            </span>
          </div>

          <div className="lifestyle-steps-stack">
            {LIFESTYLE_STEPS.map((step, index) => {
              const isReversed = index % 2 === 1;
              const isVisible = Boolean(visibleSteps[index]);
              const isCurrent = activeStepIndex === index;

              return (
                <article
                  key={step.id}
                  ref={(el) => {
                    stepRefs.current[index] = el;
                  }}
                  data-step-index={index}
                  className={`lifestyle-step-row${isVisible ? " is-visible" : ""}${
                    isCurrent ? " is-current" : ""
                  }${isReversed ? " is-reversed" : ""}`}
                >
                  <div
                    ref={(el) => {
                      nodeRefs.current[index] = el;
                    }}
                    className={`lifestyle-step-node${isCurrent ? " is-pulse" : ""}`}
                    aria-hidden="true"
                  >
                    <span>{step.stepNumber}</span>
                  </div>

                  <div className="row align-items-center g-3 g-lg-5 lifestyle-step-grid">
                    <div
                      className={`col-12 col-lg-6 order-1 ${
                        isReversed ? "order-lg-2 lifestyle-anim-right" : "order-lg-1 lifestyle-anim-left"
                      }`}
                    >
                      <div className="lifestyle-media-frame">
                        <img
                          src={step.image}
                          alt={step.alt}
                          className="lifestyle-photo"
                          loading="lazy"
                        />
                      </div>
                    </div>

                    <div
                      className={`col-12 col-lg-6 order-2 ${
                        isReversed ? "order-lg-1 lifestyle-anim-left" : "order-lg-2 lifestyle-anim-right"
                      }`}
                    >
                      <div className="lifestyle-copy-card">
                        <div className="lifestyle-step-tag">
                          <span className="lifestyle-step-num">Step {step.stepNumber}</span>
                          <span className="lifestyle-step-dot" aria-hidden="true" />
                          <span>{step.eyebrow}</span>
                        </div>
                        <h3 className="lifestyle-step-heading mb-1">{step.heading}</h3>
                        <p className="lifestyle-step-desc mb-0">{step.description}</p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* End Editorial CTA */}
        <div className="lifestyle-cta-box text-center mx-auto mt-4 reveal-target">
          <p className="lifestyle-cta-lead mb-2">Ready for your next seafood meal?</p>
          <Link to="/shop" className="btn-primary-brand" id="lifestyleExploreBtn">
            Explore Fresh Seafood <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
