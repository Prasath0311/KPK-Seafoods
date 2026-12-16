import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, getAdminToken, getAuthToken, setAdminToken, setAuthToken } from "../api/client";
import { animateCatchToCart } from "../utils/animations";

const CART_KEY = "oceanfresh_cart_v1";
const WISHLIST_KEY = "oceanfresh_wishlist_v1";
const USER_KEY = "oceanfresh_user_v1";
const ADMIN_SESSION_KEY = "kpk_admin_session_v1";

const FALLBACK_BRAND = {
  name: "MarinaMarket",
  subname: "Fish Market",
  tagline: "Fresh. Healthy. Delicious.",
  logo: "/assets/images/kpk-logo.webp",
  phone: "+91 86086 08292",
  email: "support@MarinaMarket.in",
  address: "89/20, Arunachallam St, Chintadripet, Chennai, Greater Chennai, Tamil Nadu 600002",
  whatsappNumber: "918608608292",
  freeDeliveryMin: 499
};

const FALLBACK_TICKER = [
  "Free Home Delivery above ₹499",
  "Fresh & Hygienic Seafood",
  "100% Quality Guarantee"
];

function readInitialCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [
    { id: "king-fish", qty: 1 },
    { id: "prawns-jumbo", qty: 1 }
  ];
}

function readInitialWishlist() {
  try {
    const raw = localStorage.getItem(WISHLIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

function readInitialUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

function readInitialAdminSession() {
  try {
    const token = getAdminToken();
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (token && raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const location = useLocation();

  const [storefront, setStorefront] = useState({
    brand: FALLBACK_BRAND,
    tickerSlides: FALLBACK_TICKER,
    categories: [],
    products: [],
    varieties: [],
    testimonials: [],
    userReviews: [],
    defaultTestimonials: [],
    blogPosts: []
  });
  const [loadingStorefront, setLoadingStorefront] = useState(true);

  const [cart, setCart] = useState(readInitialCart);
  const [wishlist, setWishlist] = useState(readInitialWishlist);
  const [user, setUser] = useState(readInitialUser);
  const [adminSession, setAdminSession] = useState(readInitialAdminSession);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isFavOpen, setIsFavOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [toast, setToast] = useState({ visible: false, msg: "", actionLabel: "", onAction: null });
  const toastTimerRef = useRef(null);

  const reloadStorefront = useCallback(async () => {
    try {
      const data = await api.getStorefront();
      setStorefront({
        brand: data.brand || FALLBACK_BRAND,
        tickerSlides:
          Array.isArray(data.tickerSlides) && data.tickerSlides.length
            ? data.tickerSlides
            : FALLBACK_TICKER,
        categories: Array.isArray(data.categories) ? data.categories : [],
        products: Array.isArray(data.products) ? data.products : [],
        varieties: Array.isArray(data.varieties) ? data.varieties : [],
        testimonials: Array.isArray(data.testimonials) ? data.testimonials : [],
        userReviews: Array.isArray(data.userReviews) ? data.userReviews : [],
        defaultTestimonials: Array.isArray(data.defaultTestimonials) ? data.defaultTestimonials : [],
        blogPosts: Array.isArray(data.blogPosts) ? data.blogPosts : []
      });
    } catch (err) {
      console.error("[Storefront] Load error:", err);
    } finally {
      setLoadingStorefront(false);
    }
  }, []);

  useEffect(() => {
    reloadStorefront();
  }, [reloadStorefront]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    api
      .getMe()
      .then((res) => {
        if (res && res.user) {
          setUser(res.user);
          try {
            localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          } catch (_) {}
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const adminTok = getAdminToken();
    if (!adminTok) return;
    api
      .getAdminMe()
      .then((res) => {
        if (res && res.admin) {
          setAdminSession((prev) => {
            const next = { ...(prev || {}), ...res.admin };
            try {
              localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(next));
            } catch (_) {}
            return next;
          });
        }
      })
      .catch((err) => {
        if (err && (err.status === 401 || err.status === 403)) {
          setAdminToken("");
          setAdminSession(null);
          try {
            localStorage.removeItem(ADMIN_SESSION_KEY);
          } catch (_) {}
        }
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (_) {}
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
    } catch (_) {}
  }, [wishlist]);

  useEffect(() => {
    setIsCartOpen(false);
    setIsFavOpen(false);
    setIsMobileMenuOpen(false);
    setIsSearchOpen(false);
  }, [location.pathname, location.search]);

  const showToast = useCallback((msg, actionLabel = "", onAction = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ visible: true, msg, actionLabel, onAction });
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, actionLabel ? 2900 : 2200);
  }, []);

  const hideToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast((prev) => ({ ...prev, visible: false }));
  }, []);

  const openCart = useCallback(() => {
    setIsFavOpen(false);
    setIsMobileMenuOpen(false);
    setIsSearchOpen(false);
    setIsCartOpen(true);
  }, []);

  const openFavs = useCallback(() => {
    setIsCartOpen(false);
    setIsMobileMenuOpen(false);
    setIsSearchOpen(false);
    setIsFavOpen(true);
  }, []);

  const openMobileMenu = useCallback(() => {
    setIsCartOpen(false);
    setIsFavOpen(false);
    setIsSearchOpen(false);
    setIsMobileMenuOpen(true);
  }, []);

  const openSearch = useCallback(() => {
    setIsCartOpen(false);
    setIsFavOpen(false);
    setIsMobileMenuOpen(false);
    setIsSearchOpen(true);
  }, []);

  const addToCart = useCallback(
    (productId, triggerEl = null, qty = 1, options = {}) => {
      const p = storefront.products.find((item) => item.id === productId);
      if (!p) return;

      const addQty = Math.max(1, Math.floor(Number(qty) || 1));
      let nextCart = [];

      setCart((prev) => {
        const existing = prev.find((i) => i.id === productId);
        if (existing) {
          nextCart = prev.map((i) => (i.id === productId ? { ...i, qty: i.qty + addQty } : i));
        } else {
          nextCart = [...prev, { id: productId, qty: addQty }];
        }

        if (!options.silent) {
          const totalQty = nextCart.reduce((sum, item) => sum + item.qty, 0);
          const totalValue = nextCart.reduce((sum, item) => {
            const prod = storefront.products.find((it) => it.id === item.id);
            return sum + (prod ? prod.price * item.qty : 0);
          }, 0);
          const qtyLabel = addQty > 1 ? `${addQty} × ` : "";
          showToast(
            `✓ ${qtyLabel}${p.name} added • ${totalQty} item${totalQty > 1 ? "s" : ""} (₹${totalValue})`,
            "View Cart",
            openCart
          );
        }
        return nextCart;
      });

      if (triggerEl) {
        animateCatchToCart(triggerEl);
      }
    },
    [storefront.products, showToast, openCart]
  );

  const incrementCart = useCallback((productId) => {
    setCart((prev) => prev.map((i) => (i.id === productId ? { ...i, qty: i.qty + 1 } : i)));
  }, []);

  const decrementCart = useCallback((productId) => {
    setCart((prev) =>
      prev
        .map((i) => (i.id === productId ? { ...i, qty: i.qty - 1 } : i))
        .filter((i) => i.qty > 0)
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    (productId) => {
      const p = storefront.products.find((item) => item.id === productId);
      setWishlist((prev) => {
        const adding = !prev.includes(productId);
        if (adding) {
          showToast(p ? `${p.name} added to favourites` : "Added to favourites");
          return [...prev, productId];
        } else {
          showToast(p ? `${p.name} removed from favourites` : "Removed from favourites");
          return prev.filter((id) => id !== productId);
        }
      });
    },
    [storefront.products, showToast]
  );

  const clearWishlist = useCallback(() => {
    setWishlist([]);
    showToast("Cleared all favourites");
  }, [showToast]);

  const moveAllWishlistToCart = useCallback(() => {
    wishlist.forEach((id) => addToCart(id, null, 1, { silent: true }));
    showToast("All favourites moved to cart!");
  }, [wishlist, addToCart, showToast]);

  const setAuthSession = useCallback((token, userObj) => {
    setAuthToken(token || "");
    setUser(userObj || null);
    try {
      if (userObj) localStorage.setItem(USER_KEY, JSON.stringify(userObj));
      else localStorage.removeItem(USER_KEY);
    } catch (_) {}
  }, []);

  const logoutUser = useCallback(() => {
    setAuthSession("", null);
    showToast("Signed out");
  }, [setAuthSession, showToast]);

  const setAdminAuth = useCallback((token, adminObj) => {
    setAdminToken(token || "");
    setAdminSession(adminObj || null);
    try {
      if (adminObj) localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminObj));
      else localStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (_) {}
  }, []);

  const logoutAdmin = useCallback(() => {
    setAdminAuth("", null);
    showToast("Signed out of Admin Console");
  }, [setAdminAuth, showToast]);

  const activePage = useMemo(() => {
    const p = location.pathname.toLowerCase().replace(/\/+$/, "") || "/";
    if (p === "/shop" || p === "/product") return "shop";
    if (p === "/categories") return "categories";
    if (p === "/about") return "about";
    if (p === "/blog") return "blog";
    if (p === "/contact") return "contact";
    if (p === "/checkout") return "checkout";
    if (p === "/login" || p === "/profile") return "login";
    if (p === "/admin" || p.startsWith("/admin/")) return "admin";
    return "home";
  }, [location.pathname]);

  const totalCartQty = useMemo(() => cart.reduce((sum, item) => sum + item.qty, 0), [cart]);

  const value = {
    storefront,
    loadingStorefront,
    reloadStorefront,
    activePage,
    cart,
    totalCartQty,
    addToCart,
    incrementCart,
    decrementCart,
    clearCart,
    wishlist,
    toggleWishlist,
    clearWishlist,
    moveAllWishlistToCart,
    user,
    setAuthSession,
    logoutUser,
    adminSession,
    setAdminAuth,
    logoutAdmin,
    isCartOpen,
    setIsCartOpen,
    openCart,
    isFavOpen,
    setIsFavOpen,
    openFavs,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    openMobileMenu,
    isSearchOpen,
    setIsSearchOpen,
    openSearch,
    toast,
    showToast,
    hideToast
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
