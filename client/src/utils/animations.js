let activeScrollObserver = null;

export function refreshScrollReveals() {
  const targets = document.querySelectorAll(".reveal-target, .reveal-stagger");
  if (!targets.length) return;

  const revealImmediatelyInView = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.98 && rect.bottom >= -40) {
      el.classList.add("in-view");
      return true;
    }
    return false;
  };

  if (!("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("in-view"));
    return;
  }

  if (activeScrollObserver) activeScrollObserver.disconnect();

  activeScrollObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          activeScrollObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.02, rootMargin: "48px 0px -12px 0px" }
  );

  targets.forEach((el, idx) => {
    if (el.classList.contains("reveal-stagger") && !el.style.getPropertyValue("--reveal-delay")) {
      el.style.setProperty("--reveal-delay", `${(idx % 6) * 45}ms`);
    }
    if (!revealImmediatelyInView(el)) {
      activeScrollObserver.observe(el);
    }
  });
}

export function bind3DTilt() {
  if (
    typeof window === "undefined" ||
    !window.matchMedia("(hover: hover) and (pointer: fine)").matches ||
    window.innerWidth < 992
  ) {
    return;
  }

  document.querySelectorAll(".card-3d").forEach((card) => {
    if (card._tiltBound) return;
    card._tiltBound = true;
    let rect = null;
    let rafId = null;

    card.addEventListener("mouseenter", () => {
      rect = card.getBoundingClientRect();
    });

    card.addEventListener(
      "mousemove",
      (e) => {
        if (!rect) rect = card.getBoundingClientRect();
        const clientX = e.clientX;
        const clientY = e.clientY;
        if (rafId !== null) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          if (!rect || !rect.width || !rect.height) return;
          const x = (clientX - rect.left) / rect.width - 0.5;
          const y = (clientY - rect.top) / rect.height - 0.5;
          card.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(
            x * 8
          ).toFixed(2)}deg) translateY(-5px) scale(1.015)`;
        });
      },
      { passive: true }
    );

    card.addEventListener("mouseleave", () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      rect = null;
      card.style.transform = "";
    });
  });

  const heroStage = document.querySelector(".hero-showcase-frame");
  const heroPlatter = document.querySelector(".hero-platter-3d");
  if (heroStage && heroPlatter && !heroStage._heroTiltBound) {
    heroStage._heroTiltBound = true;
    let heroRect = null;
    let heroRaf = null;

    heroStage.addEventListener("mouseenter", () => {
      heroRect = heroStage.getBoundingClientRect();
    });

    heroStage.addEventListener(
      "mousemove",
      (e) => {
        if (!heroRect) heroRect = heroStage.getBoundingClientRect();
        const clientX = e.clientX;
        const clientY = e.clientY;
        if (heroRaf !== null) return;
        heroRaf = window.requestAnimationFrame(() => {
          heroRaf = null;
          if (!heroRect || !heroRect.width || !heroRect.height) return;
          const x = (clientX - heroRect.left) / heroRect.width - 0.5;
          const y = (clientY - heroRect.top) / heroRect.height - 0.5;
          heroPlatter.style.transform = `rotateX(${(-y * 9).toFixed(2)}deg) rotateY(${(
            x * 11
          ).toFixed(2)}deg) translateZ(14px)`;
        });
      },
      { passive: true }
    );
    heroStage.addEventListener("mouseleave", () => {
      if (heroRaf !== null) {
        window.cancelAnimationFrame(heroRaf);
        heroRaf = null;
      }
      heroRect = null;
      heroPlatter.style.transform = "";
    });
  }
}

function getJumpingPrawnSvgString() {
  return `
    <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M35 16C39 19 40 26 35 32C30 37 22 38 17 34C14 31 14 27 16 25C18 23 22 25 25 23C28 21 29 15 35 16Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.6"/>
      <path d="M17 34L10 39L14 31Z" fill="#F0C975" stroke="#7F1D1D" stroke-width="1.2"/>
      <path d="M35 16C38 12 42 11 45 13M34 15C35 10 38 7 42 8" stroke="#B45309" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="33.5" cy="19.5" r="1.8" fill="#FFFFFF"/>
      <circle cx="33.2" cy="19.5" r="0.9" fill="#0B0E12"/>
      <path d="M24 28C26 30 28 31 30 30M21 31C23 33 25 34 27 33" stroke="#FCA5A5" stroke-width="1.3" stroke-linecap="round"/>
    </svg>
  `;
}

function spawnCartSpark(x, y, variant, driftX, driftY) {
  const spark = document.createElement("span");
  spark.className = `catch-trail-spark ${variant}`;
  spark.style.left = `${x}px`;
  spark.style.top = `${y}px`;
  spark.style.setProperty("--tx", `${driftX}px`);
  spark.style.setProperty("--ty", `${driftY}px`);
  if (variant === "spark-star") {
    spark.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z"/></svg>`;
  }
  document.body.appendChild(spark);
  setTimeout(() => spark.remove(), 580);
}

export function animateCatchToCart(sourceEl) {
  const desktopBtn = document.getElementById("openCartBtnDesktop");
  const mobileBtn = document.getElementById("openCartBtnBottom");
  const targetBtn = desktopBtn && desktopBtn.offsetParent !== null ? desktopBtn : mobileBtn;
  if (!targetBtn || !sourceEl) return;

  const triggerBump = () => {
    const dst = targetBtn.getBoundingClientRect();
    const bx = dst.left + dst.width / 2;
    const by = dst.top + dst.height / 2;
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6;
      spawnCartSpark(
        bx,
        by,
        i % 2 === 0 ? "spark-star" : "spark-dot",
        Math.cos(ang) * 26,
        Math.sin(ang) * 26
      );
    }
    targetBtn.classList.remove("cart-arrival-bump");
    void targetBtn.offsetWidth;
    targetBtn.classList.add("cart-arrival-bump");
    ["cartBadgeDesktop", "cartBadgeMobile"].forEach((id) => {
      const badge = document.getElementById(id);
      if (badge) {
        badge.classList.remove("badge-pop");
        void badge.offsetWidth;
        badge.classList.add("badge-pop");
      }
    });
    setTimeout(() => targetBtn.classList.remove("cart-arrival-bump"), 560);
  };

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    triggerBump();
    return;
  }

  const srcRect = sourceEl.getBoundingClientRect();
  const startX = srcRect.left + srcRect.width / 2;
  const startY = srcRect.top + srcRect.height / 2;

  const flyer = document.createElement("div");
  flyer.className = "flying-catch-badge";
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  flyer.innerHTML = getJumpingPrawnSvgString();
  document.body.appendChild(flyer);

  for (let i = 0; i < 4; i++) {
    const ang = (Math.PI * 2 * i) / 4;
    spawnCartSpark(startX, startY, "spark-star", Math.cos(ang) * 18, Math.sin(ang) * 18);
  }

  const duration = 1150;
  const startTime = performance.now();
  let lastTrailTime = 0;
  let trailIdx = 0;
  const variants = ["spark-star", "spark-dot", "spark-drop"];

  function step(now) {
    const rawT = Math.min(1, (now - startTime) / duration);
    const t = 1 - Math.pow(1 - rawT, 2);

    const dstRect = targetBtn.getBoundingClientRect();
    const endX = dstRect.left + dstRect.width / 2;
    const endY = dstRect.top + dstRect.height / 2;
    const ctrlX = startX + (endX - startX) * 0.42;
    const ctrlY = Math.min(startY, endY) - 135;

    const omt = 1 - t;
    const x = omt * omt * startX + 2 * omt * t * ctrlX + t * t * endX;
    const y = omt * omt * startY + 2 * omt * t * ctrlY + t * t * endY;
    const arcBoost = Math.sin(Math.PI * rawT);
    const scale = rawT < 0.72 ? 0.95 + arcBoost * 0.45 : 1.15 - (rawT - 0.72) * 2.6;
    const rot = -20 + rawT * 48;

    flyer.style.left = `${x.toFixed(1)}px`;
    flyer.style.top = `${y.toFixed(1)}px`;
    flyer.style.transform = `translate(-50%, -50%) scale(${Math.max(0.36, scale).toFixed(
      2
    )}) rotate(${rot.toFixed(1)}deg)`;
    flyer.style.opacity = rawT > 0.9 ? String((1 - rawT) * 10) : "1";

    if (now - lastTrailTime > 38 && rawT < 0.96) {
      lastTrailTime = now;
      const v = variants[trailIdx % variants.length];
      trailIdx += 1;
      const jx = (Math.random() - 0.5) * 14;
      const jy = (Math.random() - 0.5) * 14;
      spawnCartSpark(x + jx, y + jy, v, (Math.random() - 0.5) * 22, 10 + Math.random() * 18);
    }

    if (rawT < 1) {
      requestAnimationFrame(step);
    } else {
      flyer.remove();
      triggerBump();
    }
  }

  requestAnimationFrame(step);
}
