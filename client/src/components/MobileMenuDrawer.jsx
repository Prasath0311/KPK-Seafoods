import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext";
import { applyImageFallback, resolveAssetUrl } from "../utils/assetUrl";

const NAV_ITEMS = [
  { to: "/home", key: "home", label: "Home" },
  { to: "/shop", key: "shop", label: "Shop" },
  { to: "/categories", key: "categories", label: "Categories" },
  { to: "/about", key: "about", label: "About Us" },
  { to: "/blog", key: "blog", label: "Blog" },
  { to: "/contact", key: "contact", label: "Contact" }
];

export default function MobileMenuDrawer() {
  const {
    storefront,
    activePage,
    user,
    isMobileMenuOpen,
    setIsMobileMenuOpen
  } = useStore();

  const { brand } = storefront;
  const logoSrc = resolveAssetUrl(brand.logo || "/assets/images/kpk-logo.webp");

  const close = () => setIsMobileMenuOpen(false);

  return (
    <>
      <div
        className={`offcanvas offcanvas-start${isMobileMenuOpen ? " show" : ""}`}
        tabIndex="-1"
        id="mobileMenuDrawer"
        aria-labelledby="mobileMenuLabel"
        aria-hidden={!isMobileMenuOpen}
        style={{
          background: "var(--cream-bg)",
          width: "min(300px,84vw)",
          zIndex: 10050,
          visibility: isMobileMenuOpen ? "visible" : "hidden"
        }}
      >
        <div className="offcanvas-header bg-white border-bottom py-3">
          <div className="d-flex align-items-center gap-2" id="mobileMenuLabel">
            <img
              src={logoSrc}
              alt="K.P.K Sea Foods Logo"
              className="brand-logo-img"
              onError={(e) => applyImageFallback(e, "/assets/images/kpk-logo.webp")}
            />
            <div className="d-flex flex-column">
              <span className="brand-title">{brand.name || "MarinaMarket"}</span>
              <span className="brand-subtitle">{brand.subname || "Fish Market"}</span>
            </div>
          </div>
          <button type="button" className="btn-close" aria-label="Close Menu" onClick={close} />
        </div>

        <div className="offcanvas-body d-flex flex-column justify-content-between p-3">
          <ul className="list-unstyled d-flex flex-column gap-2 mb-4">
            {NAV_ITEMS.map((item) => {
              const isAct = activePage === item.key;
              return (
                <li key={item.key}>
                  <Link
                    to={item.to}
                    data-nav-page={item.key}
                    onClick={close}
                    className={`d-flex align-items-center justify-content-between px-3 py-2 rounded-3 fw-semibold${
                      isAct ? " text-white" : ""
                    }`}
                    style={isAct ? { background: "var(--crimson)" } : { color: "var(--obsidian)" }}
                  >
                    {item.label} <span>&rsaquo;</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="border-top pt-3 d-flex flex-column gap-2">
            <Link
              to="/login"
              data-nav-page="login"
              onClick={close}
              className="btn btn-outline-danger rounded-pill w-100 py-2 fw-semibold"
              style={{ fontSize: "0.84rem" }}
            >
              {user && user.name ? `My Profile (${user.name})` : "User Login / Account"}
            </Link>
            <a
              href={`https://wa.me/${brand.whatsappNumber || "918608608292"}?text=Hello%20MarinaMarket!`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp w-100 justify-content-center py-2"
              style={{ fontSize: "0.84rem" }}
            >
              WhatsApp Support
            </a>
          </div>
        </div>
      </div>
      {isMobileMenuOpen && <div className="offcanvas-backdrop fade show" onClick={close} />}
    </>
  );
}
