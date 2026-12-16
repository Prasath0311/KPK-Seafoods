import React from "react";

function SilhouetteSvg({ color }) {
  return (
    <svg viewBox="0 0 80 38" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M56 19C46 6 24 6 12 19C24 32 46 32 56 19ZM56 19L74 8L68 19L74 30L56 19Z"
        fill={color}
      />
      <circle cx="23" cy="17" r="2.2" fill="#FFFDF8" />
    </svg>
  );
}

function KelpSvg() {
  return (
    <svg viewBox="0 0 120 260" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M22 260 C10 210 38 175 18 128 C6 96 34 62 20 20"
        stroke="#0e7490"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d="M56 260 C72 205 40 165 62 115 C76 80 50 48 64 10"
        stroke="#b8862d"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path
        d="M90 260 C78 220 102 185 88 145 C78 118 98 92 86 64"
        stroke="#8f1626"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function CoastalAmbientBg() {
  return (
    <div id="coastalAmbientBg" className="coastal-ambient-bg" aria-hidden="true">
      <div className="ambient-wave-pattern" />
      <div className="ambient-caustic c1" />
      <div className="ambient-caustic c2" />
      <div className="ambient-caustic c3" />
      <div className="ambient-kelp k-left">
        <KelpSvg />
      </div>
      <div className="ambient-kelp k-right">
        <KelpSvg />
      </div>
      <div className="ambient-swim-fish f1">
        <SilhouetteSvg color="#b8862d" />
      </div>
      <div className="ambient-swim-fish f2">
        <SilhouetteSvg color="#8f1626" />
      </div>
      <div className="ambient-swim-fish f3">
        <SilhouetteSvg color="#0284c7" />
      </div>
      <div className="ambient-swim-fish f4">
        <SilhouetteSvg color="#b8862d" />
      </div>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={`ambient-ocean-bubble b${i + 1}`} />
      ))}
    </div>
  );
}
