import React, { useEffect, useRef } from "react";

export default function SmilingFishCursor() {
  const cursorRef = useRef(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    if (!cursor) return;

    let isDesktopCapable =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 992;
    let isDesktopMouse = false;
    let lastX = -100;
    let lastY = -100;
    let curX = -100;
    let curY = -100;
    let curLean = 0;
    let cursorRafPending = false;
    let lastBubbleTime = 0;

    function deactivateCursor() {
      isDesktopMouse = false;
      document.body.classList.remove("fish-cursor-active");
      cursor.style.display = "none";
    }

    function checkDesktopCapable() {
      isDesktopCapable =
        window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 992;
      if (!isDesktopCapable) deactivateCursor();
      return isDesktopCapable;
    }

    function spawnBubble(x, y) {
      const bubble = document.createElement("span");
      bubble.className = "cursor-bubble";
      const size = 5 + Math.random() * 7;
      const driftX = (Math.random() - 0.5) * 26;
      const driftX2 = driftX + (Math.random() - 0.5) * 20;
      bubble.style.width = `${size}px`;
      bubble.style.height = `${size}px`;
      bubble.style.left = `${x + (Math.random() - 0.5) * 16}px`;
      bubble.style.top = `${y + (Math.random() - 0.5) * 14}px`;
      bubble.style.setProperty("--drift-x", `${driftX}px`);
      bubble.style.setProperty("--drift-x2", `${driftX2}px`);
      document.body.appendChild(bubble);
      setTimeout(() => bubble.remove(), 820);
    }

    function spawnClickGlowBurst(x, y) {
      const ring = document.createElement("span");
      ring.className = "cursor-click-glow";
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.body.appendChild(ring);
      setTimeout(() => ring.remove(), 500);

      const count = 16;
      for (let i = 0; i < count; i++) {
        const b = document.createElement("span");
        b.className = "cursor-bubble glow-burst";
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 22 + Math.random() * 34;
        const bx = Math.cos(angle) * dist;
        const by = Math.sin(angle) * dist;
        const size = 6 + Math.random() * 9;
        b.style.width = `${size}px`;
        b.style.height = `${size}px`;
        b.style.left = `${x}px`;
        b.style.top = `${y}px`;
        b.style.setProperty("--burst-x", `${bx.toFixed(1)}px`);
        b.style.setProperty("--burst-y", `${by.toFixed(1)}px`);
        b.style.setProperty("--burst-x2", `${(bx * 1.4).toFixed(1)}px`);
        b.style.setProperty("--burst-y2", `${(by * 1.4 - 12).toFixed(1)}px`);
        document.body.appendChild(b);
        setTimeout(() => b.remove(), 740);
      }
    }

    const onPointerMove = (e) => {
      if (e.pointerType !== "mouse" || !isDesktopCapable) {
        if (isDesktopMouse) deactivateCursor();
        return;
      }

      if (!isDesktopMouse) {
        isDesktopMouse = true;
        document.body.classList.add("fish-cursor-active");
        cursor.style.display = "block";
        cursor.style.opacity = "1";
      }

      const dx = e.clientX - lastX;
      curLean = Math.max(-14, Math.min(14, dx * 0.5));
      curX = e.clientX;
      curY = e.clientY;

      if (!cursorRafPending) {
        cursorRafPending = true;
        requestAnimationFrame(() => {
          cursorRafPending = false;
          cursor.style.left = "0px";
          cursor.style.top = "0px";
          cursor.style.transform = `translate3d(${curX}px, ${curY}px, 0) translate(-50%, -50%) rotate(${curLean}deg)`;
        });
      }

      const hoverTarget = e.target.closest("a, button, input, select, textarea, .card-3d");
      cursor.classList.toggle("is-pointer", Boolean(hoverTarget));

      const now = performance.now();
      const dist = Math.hypot(dx, e.clientY - lastY);
      if (now - lastBubbleTime > 38 && dist > 3) {
        spawnBubble(e.clientX, e.clientY);
        if (dist > 16) spawnBubble(e.clientX, e.clientY);
        lastBubbleTime = now;
      }

      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerDown = (e) => {
      if (e.pointerType !== "mouse" || !isDesktopCapable) {
        if (isDesktopMouse) deactivateCursor();
        return;
      }
      cursor.classList.add("is-clicking");
      spawnClickGlowBurst(e.clientX, e.clientY);
      setTimeout(() => cursor.classList.remove("is-clicking"), 220);
    };

    const onMouseLeave = () => {
      cursor.style.opacity = "0";
    };

    const onMouseEnter = () => {
      if (isDesktopMouse) cursor.style.opacity = "1";
    };

    window.addEventListener("resize", checkDesktopCapable, { passive: true });
    document.addEventListener("touchstart", deactivateCursor, { passive: true });
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    document.addEventListener("mouseenter", onMouseEnter);

    return () => {
      deactivateCursor();
      window.removeEventListener("resize", checkDesktopCapable);
      document.removeEventListener("touchstart", deactivateCursor);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("mouseleave", onMouseLeave);
      document.removeEventListener("mouseenter", onMouseEnter);
    };
  }, []);

  return (
    <div id="fishCursor" ref={cursorRef} className="fish-cursor">
      <svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="curStandFishGrad" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#F87171" />
            <stop offset="55%" stopColor="#B91C1C" />
            <stop offset="100%" stopColor="#6E1010" />
          </radialGradient>
        </defs>
        <path
          d="M26 48 L15 61 L32 54 L49 61 L38 48 Z"
          fill="#E5B95C"
          stroke="#18120B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M27 12 C29 3, 35 3, 37 12 Z"
          fill="#F0C975"
          stroke="#18120B"
          strokeWidth="1.6"
        />
        <ellipse
          cx="32"
          cy="31"
          rx="18"
          ry="20"
          fill="url(#curStandFishGrad)"
          stroke="#18120B"
          strokeWidth="1.9"
        />
        <ellipse cx="32" cy="36" rx="12" ry="12" fill="#FFF3DA" opacity="0.94" />
        <path d="M14 29 C5 25, 4 34, 14 36 Z" fill="#E5B95C" stroke="#18120B" strokeWidth="1.5" />
        <path d="M50 29 C59 25, 60 34, 50 36 Z" fill="#E5B95C" stroke="#18120B" strokeWidth="1.5" />
        <circle cx="25.5" cy="24" r="4.2" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.4" />
        <circle cx="25.5" cy="24.2" r="2.2" fill="#0B0E12" />
        <circle cx="24.7" cy="23.2" r="0.9" fill="#FFFFFF" />
        <circle cx="38.5" cy="24" r="4.2" fill="#FFFFFF" stroke="#18120B" strokeWidth="1.4" />
        <circle cx="38.5" cy="24.2" r="2.2" fill="#0B0E12" />
        <circle cx="37.7" cy="23.2" r="0.9" fill="#FFFFFF" />
        <ellipse cx="19" cy="29.5" rx="2.4" ry="1.4" fill="#F0C975" opacity="0.88" />
        <ellipse cx="45" cy="29.5" rx="2.4" ry="1.4" fill="#F0C975" opacity="0.88" />
        <path d="M24 31 Q32 39 40 31 Z" fill="#18120B" />
        <path d="M27.5 33.5 Q32 36.5 36.5 33.5 C35 35.8 29 35.8 27.5 33.5 Z" fill="#F87171" />
      </svg>
    </div>
  );
}
