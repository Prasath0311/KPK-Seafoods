import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, getAdminToken, getAuthToken, setAdminToken, setAuthToken } from "../api/client";
import { animateCatchToCart } from "../utils/animations";
import { getEffectivePrice } from "../utils/pricing";

const GUEST_CART_KEY = "oceanfresh_guest_cart_v2";
const LEGACY_CART_KEY = "oceanfresh_cart_v1";
const GUEST_WISHLIST_KEY = "kpk_guest_wishlist_v2";
const LEGACY_WISHLIST_KEY = "oceanfresh_wishlist_v1";
const USER_KEY = "oceanfresh_user_v1";
const ADMIN_SESSION_KEY = "kpk_admin_session_v1";

const FALLBACK_BRAND = {
  name: "MarinaMarket",
  subname: "Fish Market",
  tagline: "Fresh. Healthy. Delicious.",
  logo: "/assets/images/kpk-logo.webp",
  phone: "+91 89251 89720",
  email: "support@MarinaMarket.in",
  address: "89/20, Arunachallam St, Chintadripet, Chennai, Greater Chennai, Tamil Nadu 600002",
  whatsappNumber: "918925189720",
  freeDeliveryMin: 499
};

const FALLBACK_TICKER = [
  "Free Home Delivery above ₹499",
  "Fresh & Hygienic Seafood",
  "100% Quality Guarantee"
];

function readGuestCart() {
  try {
    localStorage.removeItem(LEGACY_CART_KEY);
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((i) => i && i.id)
          .map((i) => ({ id: String(i.id), qty: Math.max(1, Math.floor(Number(i.qty) || 1)) }));
      }
    }
  } catch (_) { }
  return [];
}

function writeGuestCart(items) {
  try {
    if (!items || !items.length) localStorage.removeItem(GUEST_CART_KEY);
    else localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch (_) { }
}

function readInitialCart() {
  // Logged-in customers load their cart from PostgreSQL (/api/cart);
  // guests start empty (0 items) unless they explicitly added items.
  if (getAuthToken()) return [];
  return readGuestCart();
}

function readGuestWishlist() {
  try {
    localStorage.removeItem(LEGACY_WISHLIST_KEY);
    const raw = localStorage.getItem(GUEST_WISHLIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map((id) => String(id || "").trim()).filter(Boolean)));
      }
    }
  } catch (_) { }
  return [];
}

function writeGuestWishlist(items) {
  try {
    if (!items || !items.length) localStorage.removeItem(GUEST_WISHLIST_KEY);
    else localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(items));
  } catch (_) { }
}

function readInitialWishlist() {
  if (getAuthToken()) return [];
  return readGuestWishlist();
}

function readInitialUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) { }
  return null;
}

function readInitialAdminSession() {
  try {
    const token = getAdminToken();
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (token && raw) return JSON.parse(raw);
  } catch (_) { }
  return null;
}

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  const [storefront, setStorefront] = useState({
    brand: FALLBACK_BRAND,
    tickerSlides: FALLBACK_TICKER,
    categories: [],
    products: [],
    varieties: [],
    testimonials: [],
    userReviews: [],
    defaultTestimonials: [],
    blogPosts: [],
    newUserOffers: []
  });
  const [loadingStorefront, setLoadingStorefront] = useState(true);

  const [cart, setCart] = useState(readInitialCart);
  const cartRef = useRef(cart);
  cartRef.current = cart;

  const [wishlist, setWishlist] = useState(readInitialWishlist);
  const wishlistRef = useRef(wishlist);
  wishlistRef.current = wishlist;

  const [user, setUser] = useState(readInitialUser);
  const activeUserIdRef = useRef(user && user.id ? String(user.id) : null);
  const [adminSession, setAdminSession] = useState(readInitialAdminSession);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isFavOpen, setIsFavOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [toast, setToast] = useState({ visible: false, msg: "", actionLabel: "", onAction: null });
  const [whatsappPrompt, setWhatsappPrompt] = useState(null);
  const toastTimerRef = useRef(null);

  const openWhatsAppConfirm = useCallback(({ url, label = "Chat on WhatsApp", number = "", message = "" } = {}) => {
    if (!url) return;
    setWhatsappPrompt({ url, label, number, message });
  }, []);

  const closeWhatsAppConfirm = useCallback(() => {
    setWhatsappPrompt(null);
  }, []);

  const persistCart = useCallback((nextCart, explicitToken = "") => {
    cartRef.current = nextCart;
    setCart(nextCart);
    const tok = explicitToken || getAuthToken();
    if (tok && activeUserIdRef.current) {
      writeGuestCart([]);
      api.saveCart(nextCart).catch(() => { });
    } else {
      writeGuestCart(nextCart);
    }
  }, []);

  const persistWishlist = useCallback((nextList, explicitToken = "") => {
    wishlistRef.current = nextList;
    setWishlist(nextList);
    const tok = explicitToken || getAuthToken();
    if (tok && activeUserIdRef.current) {
      writeGuestWishlist([]);
      api.saveWishlist(nextList).catch(() => { });
    } else {
      writeGuestWishlist(nextList);
    }
  }, []);

  const reloadStorefront = useCallback(async (opts = { fresh: true }) => {
    try {
      const data = await api.getStorefront(opts);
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
        blogPosts: Array.isArray(data.blogPosts) ? data.blogPosts : [],
        newUserOffers: Array.isArray(data.newUserOffers) ? data.newUserOffers : []
      });
    } catch (err) {
      console.error("[Storefront] Load error:", err);
    } finally {
      setLoadingStorefront(false);
    }
  }, []);

  useEffect(() => {
    reloadStorefront({ fresh: false });
  }, [reloadStorefront]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    let cancelled = false;
    Promise.all([
      api.getMe(),
      api.getCart().catch(() => ({ items: [] })),
      api.getWishlist().catch(() => ({ items: [] }))
    ])
      .then(([meRes, cartRes, wishRes]) => {
        if (cancelled) return;
        if (meRes && meRes.user) {
          activeUserIdRef.current = String(meRes.user.id);
          setUser(meRes.user);
          try {
            localStorage.setItem(USER_KEY, JSON.stringify(meRes.user));
          } catch (_) { }
          const dbItems = Array.isArray(cartRes && cartRes.items) ? cartRes.items : [];
          cartRef.current = dbItems;
          setCart(dbItems);
          writeGuestCart([]);
          const dbWish = Array.isArray(wishRes && wishRes.items) ? wishRes.items : [];
          wishlistRef.current = dbWish;
          setWishlist(dbWish);
          writeGuestWishlist([]);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err && (err.status === 401 || err.status === 403)) {
          activeUserIdRef.current = null;
          setAuthToken("");
          setUser(null);
          try {
            localStorage.removeItem(USER_KEY);
          } catch (_) { }
          cartRef.current = [];
          setCart([]);
          wishlistRef.current = [];
          setWishlist([]);
        }
      });
    return () => {
      cancelled = true;
    };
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
            } catch (_) { }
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
          } catch (_) { }
        }
      });
  }, []);

  useEffect(() => {
    if (!getAuthToken() || !activeUserIdRef.current) {
      writeGuestCart(cart);
    }
  }, [cart]);

  useEffect(() => {
    if (!getAuthToken() || !activeUserIdRef.current) {
      writeGuestWishlist(wishlist);
    }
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
      const prev = cartRef.current;
      const existing = prev.find((i) => i.id === productId);
      const nextCart = existing
        ? prev.map((i) => (i.id === productId ? { ...i, qty: i.qty + addQty } : i))
        : [...prev, { id: productId, qty: addQty }];

      persistCart(nextCart);

      if (!options.silent) {
        const totalQty = nextCart.reduce((sum, item) => sum + item.qty, 0);
        const totalValue = nextCart.reduce((sum, item) => {
          const prod = storefront.products.find((it) => it.id === item.id);
          return sum + (prod ? getEffectivePrice(prod) * item.qty : 0);
        }, 0);
        const qtyLabel = addQty > 1 ? `${addQty} × ` : "";
        showToast(
          `✓ ${qtyLabel}${p.name} added • ${totalQty} item${totalQty > 1 ? "s" : ""} (₹${totalValue})`,
          "View Cart",
          openCart
        );
      }

      if (triggerEl) {
        animateCatchToCart(triggerEl);
      }
    },
    [storefront.products, persistCart, showToast, openCart]
  );

  const incrementCart = useCallback(
    (productId) => {
      const nextCart = cartRef.current.map((i) => (i.id === productId ? { ...i, qty: i.qty + 1 } : i));
      persistCart(nextCart);
    },
    [persistCart]
  );

  const decrementCart = useCallback(
    (productId) => {
      const nextCart = cartRef.current
        .map((i) => (i.id === productId ? { ...i, qty: i.qty - 1 } : i))
        .filter((i) => i.qty > 0);
      persistCart(nextCart);
    },
    [persistCart]
  );

  const clearCart = useCallback(() => {
    cartRef.current = [];
    setCart([]);
    writeGuestCart([]);
    if (getAuthToken() && activeUserIdRef.current) {
      api.clearServerCart().catch(() => { });
    }
  }, []);

  const toggleWishlist = useCallback(
    (productId) => {
      const p = storefront.products.find((item) => item.id === productId);
      const prev = wishlistRef.current;
      const adding = !prev.includes(productId);
      const nextList = adding ? [...prev, productId] : prev.filter((id) => id !== productId);
      persistWishlist(nextList);
      if (adding) {
        showToast(p ? `${p.name} added to favourites` : "Added to favourites");
      } else {
        showToast(p ? `${p.name} removed from favourites` : "Removed from favourites");
      }
    },
    [storefront.products, persistWishlist, showToast]
  );

  const clearWishlist = useCallback(() => {
    persistWishlist([]);
    showToast("Cleared all favourites");
  }, [persistWishlist, showToast]);

  const moveAllWishlistToCart = useCallback(() => {
    const currentWish = wishlistRef.current;
    if (!currentWish.length) return;
    const nextCart = [...cartRef.current];
    for (const id of currentWish) {
      const p = storefront.products.find((item) => item.id === id);
      if (!p) continue;
      const idx = nextCart.findIndex((i) => i.id === id);
      if (idx >= 0) {
        nextCart[idx] = { ...nextCart[idx], qty: nextCart[idx].qty + 1 };
      } else {
        nextCart.push({ id, qty: 1 });
      }
    }
    persistCart(nextCart);
    showToast("All favourites moved to cart!");
  }, [storefront.products, persistCart, showToast]);

  const setAuthSession = useCallback(async (token, userObj) => {
    const prevUserId = activeUserIdRef.current;
    const nextUserId = userObj && userObj.id ? String(userObj.id) : null;
    activeUserIdRef.current = nextUserId;

    setAuthToken(token || "");

    if (!nextUserId || !token) {
      setUser(null);
      try {
        localStorage.removeItem(USER_KEY);
      } catch (_) { }
      cartRef.current = [];
      setCart([]);
      writeGuestCart([]);
      wishlistRef.current = [];
      setWishlist([]);
      writeGuestWishlist([]);
      return;
    }

    if (nextUserId !== prevUserId) {
      const rawGuestCart = readGuestCart();
      const guestItems = rawGuestCart.length ? rawGuestCart : !prevUserId ? cartRef.current : [];
      const rawGuestWish = readGuestWishlist();
      const guestWish = rawGuestWish.length ? rawGuestWish : !prevUserId ? wishlistRef.current : [];
      writeGuestCart([]);
      writeGuestWishlist([]);

      try {
        const [cartRes, wishRes] = await Promise.all([
          guestItems.length ? api.mergeCart(guestItems) : api.getCart(),
          guestWish.length ? api.mergeWishlist(guestWish) : api.getWishlist()
        ]);
        const items = Array.isArray(cartRes && cartRes.items) ? cartRes.items : [];
        cartRef.current = items;
        setCart(items);
        const favIds = Array.isArray(wishRes && wishRes.items) ? wishRes.items : [];
        wishlistRef.current = favIds;
        setWishlist(favIds);
      } catch (_) {
        // Leave existing in-memory items intact on transient network failure
      }
    }

    setUser(userObj);
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(userObj));
    } catch (_) { }
  }, []);

  const logoutUser = useCallback(() => {
    setAuthSession("", null);
    showToast("Signed out");
  }, [setAuthSession, showToast]);

  useEffect(() => {
    const p = location.pathname.toLowerCase();
    if (p !== "/admin" && !p.startsWith("/admin/")) {
      try {
        sessionStorage.setItem("kpk_last_public_route", `${location.pathname}${location.search || ""}` || "/home");
        sessionStorage.removeItem("kpk_admin_signed_out");
      } catch (_) { }
    }
  }, [location.pathname, location.search]);

  const setAdminAuth = useCallback((token, adminObj) => {
    setAdminToken(token || "");
    setAdminSession(adminObj || null);
    try {
      if (adminObj) {
        localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminObj));
        sessionStorage.removeItem("kpk_admin_signed_out");
      } else {
        localStorage.removeItem(ADMIN_SESSION_KEY);
      }
    } catch (_) { }
  }, []);

  const logoutAdmin = useCallback(() => {
    try {
      sessionStorage.setItem("kpk_admin_signed_out", "1");
    } catch (_) { }
    setAdminAuth("", null);
    if (location.pathname.toLowerCase().startsWith("/admin")) {
      navigate("/admin", { replace: true });
    }
    showToast("Signed out of Admin Console");
  }, [setAdminAuth, showToast, location.pathname, navigate]);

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

  const value = useMemo(
    () => ({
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
      hideToast,
      whatsappPrompt,
      openWhatsAppConfirm,
      closeWhatsAppConfirm
    }),
    [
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
      isFavOpen,
      openCart,
      openFavs,
      isMobileMenuOpen,
      openMobileMenu,
      isSearchOpen,
      openSearch,
      toast,
      showToast,
      hideToast,
      whatsappPrompt,
      openWhatsAppConfirm,
      closeWhatsAppConfirm
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
