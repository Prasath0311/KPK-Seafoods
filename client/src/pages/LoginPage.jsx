import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, getAuthToken } from "../api/client";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { resolveAssetUrl } from "../utils/assetUrl";

const TRACK_STAGES = ["Pending", "Packed on Ice", "Out for Delivery", "Delivered"];

function orderBadgeClass(st) {
  if (st === "Delivered") return "status-delivered";
  if (st === "Out for Delivery") return "status-delivery";
  if (st === "Packed on Ice") return "status-packed";
  return "status-pending";
}

export default function LoginPage() {
  const { storefront, user, setAuthSession, logoutUser, addToCart, openCart, showToast } = useStore();
  const { products, brand } = storefront;

  const [activeTab, setActiveTab] = useState("signin");
  const [otpMode, setOtpMode] = useState(false);
  const [showPass, setShowPass] = useState(false);

  // Sign In fields (strictly empty, zero hardcoded defaults)
  const [loginId, setLoginId] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [otpPhone, setOtpPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  // Sign Up fields (strictly empty, includes full address)
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [regPin, setRegPin] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");

  // Google Modal
  const [googleModalIntent, setGoogleModalIntent] = useState(null);
  const [customGoogleEmail, setCustomGoogleEmail] = useState("");
  const [busy, setBusy] = useState(false);

  // Member Profile & Orders state
  const [myOrders, setMyOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderTab, setOrderTab] = useState("all"); // all | active | previous
  const [selectedTrackOrderId, setSelectedTrackOrderId] = useState(null);
  const [trackIdInput, setTrackIdInput] = useState("");
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [trackingBusy, setTrackingBusy] = useState(false);

  // Profile Edit state (includes Full Address & Pincode)
  const [editingProfile, setEditingProfile] = useState(false);
  const [profName, setProfName] = useState("");
  const [profPhone, setProfPhone] = useState("");
  const [profAddress, setProfAddress] = useState("");
  const [profPin, setProfPin] = useState("");
  const [profSaving, setProfSaving] = useState(false);

  const loadMyOrders = useCallback(async () => {
    if (!user || !user.name || !getAuthToken()) {
      setMyOrders([]);
      return;
    }
    setOrdersLoading(true);
    try {
      const list = await api.getMyOrders();
      setMyOrders(Array.isArray(list) ? list : []);
    } catch (_) {
      setMyOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  }, [user]);

  useEffect(() => {
    document.title =
      user && user.name
        ? `My Profile (${user.name}) — MarinaMarket / K.P.K Sea Foods`
        : "Member Login — MarinaMarket / K.P.K Sea Foods";
    refreshScrollReveals();
    bind3DTilt();
  }, [user]);

  useEffect(() => {
    if (user && user.name) {
      setProfName(user.name || "");
      setProfPhone(user.phone || "");
      setProfAddress(user.address || "");
      setProfPin(user.pincode || "");
      loadMyOrders();
    } else {
      setMyOrders([]);
      setEditingProfile(false);
      setTrackedOrder(null);
      setSelectedTrackOrderId(null);
    }
  }, [user, loadMyOrders]);

  useEffect(() => {
    if (!googleModalIntent) return;
    const onKey = (e) => {
      if (e.key === "Escape") setGoogleModalIntent(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [googleModalIntent]);

  const handleGooglePick = async (name, email, phone) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.googleAuth({ name, email, phone });
      setAuthSession(res.token, res.user);
      const intent = googleModalIntent;
      setGoogleModalIntent(null);
      showToast(intent === "signup" ? `Account linked with ${email}!` : `Signed in as ${res.user.name}`);
    } catch (err) {
      showToast(err.message || "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCustomGoogle = async (e) => {
    e.preventDefault();
    const email = customGoogleEmail.trim();
    if (!email || busy) return;
    const name = email
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    setBusy(true);
    try {
      const res = await api.googleAuth({ name, email, phone: "" });
      setAuthSession(res.token, res.user);
      setGoogleModalIntent(null);
      setCustomGoogleEmail("");
      showToast(`Continued with ${email}`);
    } catch (err) {
      showToast(err.message || "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const passMismatch = regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;

  const handleSendOtp = async () => {
    if (!otpPhone.trim()) {
      showToast("Please enter your mobile number first");
      return;
    }
    try {
      const res = await api.sendOtp(otpPhone.trim());
      showToast(res.message || "OTP sent to your mobile!");
    } catch (err) {
      showToast(err.message || "Could not send OTP");
    }
  };

  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      let res;
      if (otpMode) {
        res = await api.verifyOtp(otpPhone.trim(), otpCode.trim());
      } else {
        res = await api.login({ identifier: loginId.trim(), password: loginPass });
      }
      setAuthSession(res.token, res.user);
      showToast("Signed in successfully!");
    } catch (err) {
      showToast(err.message || "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    if (regPassword !== regConfirmPassword) {
      showToast("Passwords must match!");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.register({
        name: regName.trim(),
        phone: regPhone.trim(),
        email: regEmail.trim(),
        address: regAddress.trim(),
        pincode: regPin.trim(),
        password: regPassword
      });
      setAuthSession(res.token, res.user);
      showToast("Account created! Welcome to MarinaMarket.");
    } catch (err) {
      showToast(err.message || "Could not create account");
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (profSaving) return;
    setProfSaving(true);
    try {
      const res = await api.updateProfile({
        name: profName.trim(),
        phone: profPhone.trim(),
        address: profAddress.trim(),
        pincode: profPin.trim()
      });
      setAuthSession(getAuthToken(), res.user);
      setEditingProfile(false);
      showToast("Profile & delivery address updated!");
      loadMyOrders();
    } catch (err) {
      showToast(err.message || "Could not update profile");
    } finally {
      setProfSaving(false);
    }
  };

  const handleTrackById = async (e) => {
    e.preventDefault();
    const id = trackIdInput.trim().toUpperCase();
    if (!id || trackingBusy) return;
    setTrackingBusy(true);
    try {
      const found = await api.trackOrder(id);
      setMyOrders((prev) =>
        prev.some((o) => o.id === found.id)
          ? prev.map((o) => (o.id === found.id ? found : o))
          : prev
      );
      if (myOrders.some((o) => o.id === found.id)) {
        setSelectedTrackOrderId(found.id);
        setTrackedOrder(null);
      } else {
        setSelectedTrackOrderId(null);
        setTrackedOrder(found);
      }
      showToast(`Order ${found.id}: ${found.status}`);
    } catch (err) {
      setTrackedOrder(null);
      showToast(err.message || "Order ID not found");
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleSelectOrderForTracking = async (order) => {
    setTrackedOrder(null);
    if (selectedTrackOrderId === order.id) {
      setSelectedTrackOrderId(null);
      return;
    }
    setSelectedTrackOrderId(order.id);
    try {
      const fresh = await api.getMyOrder(order.id);
      if (fresh && fresh.id) {
        setMyOrders((prev) => prev.map((o) => (o.id === fresh.id ? fresh : o)));
      }
    } catch (_) {}
  };

  const handleReorder = (order) => {
    const items = Array.isArray(order.items) ? order.items : [];
    if (!items.length) return;
    let addedCount = 0;
    items.forEach((it) => {
      const exists = products.some((p) => p.id === it.id);
      if (exists) {
        addToCart(it.id, null, it.qty || 1, { silent: true });
        addedCount += 1;
      }
    });
    if (addedCount > 0) {
      showToast(`✓ Added ${addedCount} item${addedCount > 1 ? "s" : ""} from ${order.id} to cart!`, "View Cart", openCart);
    } else {
      showToast("Items from this order are no longer in catalog.");
    }
  };

  const activeOrders = myOrders.filter((o) => o.status !== "Delivered");
  const pastOrders = myOrders.filter((o) => o.status === "Delivered");
  const displayedOrders =
    orderTab === "active" ? activeOrders : orderTab === "previous" ? pastOrders : myOrders;

  const isSignedIn = Boolean(user && user.name);

  if (isSignedIn) {
    return (
      <main className="auth-shell py-4 py-lg-5">
        <div className="container">
          <div className="profile-portal-wrap mx-auto" id="memberDashboardView">
            {/* Spacious Friendly Hero Card */}
            <section className="profile-hero-card mb-4">
              <div className="d-flex flex-column flex-md-row align-items-center align-items-md-center justify-content-between gap-3">
                <div className="d-flex flex-column flex-sm-row align-items-center gap-3 text-center text-sm-start">
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.name}
                      className="profile-hero-avatar object-fit-cover"
                    />
                  ) : (
                    <div className="profile-hero-avatar" id="memberInitialCircle">
                      {user.name.trim().charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="d-flex flex-wrap align-items-center justify-content-center justify-content-sm-start gap-2 mb-1">
                      <span className="profile-role-badge">
                        {user.provider === "google" ? "Google Verified Member" : "MarinaMarket Member"}
                      </span>
                      {user.pincode && (
                        <span className="profile-pin-badge" id="memberPinText">
                          PIN: {user.pincode}
                        </span>
                      )}
                    </div>
                    <h1 className="h3 fw-bold mb-1 text-white" id="memberNameText" style={{ fontFamily: "'Playfair Display', serif" }}>
                      Welcome back, {user.name}
                    </h1>
                    <div className="small" id="memberContactText" style={{ color: "rgba(247, 238, 222, 0.86)" }}>
                      {[user.email, user.phone].filter(Boolean).join(" • ")}
                    </div>
                    {user.address && (
                      <div className="small mt-1" style={{ color: "var(--gold-bright)" }}>
                        Deliver to: {user.address}
                        {user.pincode ? ` - ${user.pincode}` : ""}
                      </div>
                    )}
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-sm btn-warning rounded-pill px-3 py-2 fw-semibold text-dark"
                    onClick={() => setEditingProfile((v) => !v)}
                  >
                    {editingProfile ? "Cancel Edit" : "Edit Profile & Address"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light rounded-pill px-3 py-2 fw-semibold"
                    id="signOutBtn"
                    onClick={logoutUser}
                  >
                    Sign Out
                  </button>
                </div>
              </div>

              {/* Quick Summary Strip */}
              <div className="row g-2 g-sm-3 mt-3 pt-3 border-top border-light border-opacity-25">
                <div className="col-6 col-md-3">
                  <div className="profile-stat-tile">
                    <span className="profile-stat-label">Total Orders</span>
                    <strong className="profile-stat-value">{myOrders.length}</strong>
                  </div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="profile-stat-tile">
                    <span className="profile-stat-label">Active Tracking</span>
                    <strong className="profile-stat-value">{activeOrders.length}</strong>
                  </div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="profile-stat-tile">
                    <span className="profile-stat-label">Delivered</span>
                    <strong className="profile-stat-value">{pastOrders.length}</strong>
                  </div>
                </div>
                <div className="col-6 col-md-3">
                  <div className="profile-stat-tile">
                    <span className="profile-stat-label">Member Promo</span>
                    <strong className="profile-stat-value" style={{ color: "var(--gold-bright)" }}>
                      FRESH10
                    </strong>
                  </div>
                </div>
              </div>
            </section>

            <div className="row g-4 align-items-start">
              {/* Left Column: Account Details & Full Address Editor */}
              <div className="col-12 col-lg-4">
                <div className="profile-panel-card p-4">
                  <div className="d-flex align-items-center justify-content-between mb-3">
                    <h2 className="h5 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
                      My Details &amp; Address
                    </h2>
                    {!editingProfile && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                        style={{ color: "var(--crimson)" }}
                        onClick={() => setEditingProfile(true)}
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {editingProfile ? (
                    <form onSubmit={handleProfileSave} className="d-flex flex-column gap-3">
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="profNameInput">
                          Full Name
                        </label>
                        <input
                          id="profNameInput"
                          type="text"
                          className="form-control rounded-3"
                          placeholder="Your full name"
                          required
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="profPhoneInput">
                          Mobile / WhatsApp
                        </label>
                        <input
                          id="profPhoneInput"
                          type="tel"
                          className="form-control rounded-3"
                          placeholder="Enter mobile number"
                          value={profPhone}
                          onChange={(e) => setProfPhone(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="profAddressInput">
                          Delivery Address
                        </label>
                        <textarea
                          id="profAddressInput"
                          rows="3"
                          className="form-control rounded-3"
                          placeholder="House / Flat No., Street, Landmark, Area..."
                          value={profAddress}
                          onChange={(e) => setProfAddress(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="profPinInput">
                          Pincode
                        </label>
                        <input
                          id="profPinInput"
                          type="text"
                          className="form-control rounded-3"
                          placeholder="Enter 6-digit pincode"
                          value={profPin}
                          onChange={(e) => setProfPin(e.target.value)}
                        />
                      </div>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-outline-secondary rounded-pill flex-grow-1 fw-semibold"
                          onClick={() => setEditingProfile(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={profSaving}
                          className="btn-primary-brand flex-grow-1 justify-content-center py-2"
                        >
                          {profSaving ? "Saving..." : "Save Profile"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="d-flex flex-column gap-3">
                      <div className="profile-info-row">
                        <span className="profile-info-label">Full Name</span>
                        <span className="profile-info-value">{user.name}</span>
                      </div>
                      <div className="profile-info-row">
                        <span className="profile-info-label">Email</span>
                        <span className="profile-info-value text-break">{user.email || "—"}</span>
                      </div>
                      <div className="profile-info-row">
                        <span className="profile-info-label">Mobile / WhatsApp</span>
                        <span className="profile-info-value">{user.phone || "Not added yet"}</span>
                      </div>
                      <div className="profile-info-row">
                        <span className="profile-info-label">Delivery Address</span>
                        <span className="profile-info-value">
                          {user.address || "No street address saved yet — click Edit to add."}
                        </span>
                      </div>
                      <div className="profile-info-row">
                        <span className="profile-info-label">Delivery Pincode</span>
                        <span className="profile-info-value">{user.pincode || "Not set"}</span>
                      </div>

                      <div className="pt-2 d-flex flex-column gap-2">
                        <Link to="/shop" className="btn-primary-brand w-100 justify-content-center py-2">
                          Shop Fresh Catch &rarr;
                        </Link>
                        <Link
                          to="/checkout"
                          className="btn btn-outline-dark rounded-pill w-100 py-2 fw-semibold"
                          style={{ fontSize: "0.86rem" }}
                        >
                          Go to Checkout
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Order History + Click-to-Track Live Tracking */}
              <div className="col-12 col-lg-8">
                <div className="profile-panel-card p-4">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                    <div>
                      <h2 className="h5 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
                        My Orders &amp; Live Tracking
                      </h2>
                      <small className="text-muted">
                        Click on any order below to view live tracking for that order.
                      </small>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <form className="input-group input-group-sm" style={{ width: "225px" }} onSubmit={handleTrackById}>
                        <input
                          type="text"
                          className="form-control rounded-start-pill px-3"
                          placeholder="Track Order ID..."
                          value={trackIdInput}
                          onChange={(e) => setTrackIdInput(e.target.value)}
                        />
                        <button type="submit" disabled={trackingBusy} className="btn btn-dark rounded-end-pill px-3 fw-semibold">
                          Track
                        </button>
                      </form>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-2"
                        title="Refresh live order status"
                        onClick={loadMyOrders}
                      >
                        &#8635;
                      </button>
                    </div>
                  </div>

                  <div className="d-flex flex-wrap gap-2 mb-3">
                    <button
                      type="button"
                      className={`filter-pill py-1 px-3${orderTab === "all" ? " active" : ""}`}
                      style={{ fontSize: "0.78rem" }}
                      onClick={() => setOrderTab("all")}
                    >
                      All Orders ({myOrders.length})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill py-1 px-3${orderTab === "active" ? " active" : ""}`}
                      style={{ fontSize: "0.78rem" }}
                      onClick={() => setOrderTab("active")}
                    >
                      Active ({activeOrders.length})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill py-1 px-3${orderTab === "previous" ? " active" : ""}`}
                      style={{ fontSize: "0.78rem" }}
                      onClick={() => setOrderTab("previous")}
                    >
                      Delivered ({pastOrders.length})
                    </button>
                  </div>

                  {trackedOrder && (
                    <div className="mb-3">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <small className="fw-bold" style={{ color: "var(--crimson)" }}>
                          Live Tracking Lookup: {trackedOrder.id}
                        </small>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none text-muted"
                          onClick={() => setTrackedOrder(null)}
                        >
                          Clear &times;
                        </button>
                      </div>
                      <ProfileOrderCard
                        order={trackedOrder}
                        products={products}
                        brand={brand}
                        isTrackingOpen
                        onToggleTrack={() => setTrackedOrder(null)}
                        onReorder={handleReorder}
                      />
                    </div>
                  )}

                  <div className="d-flex flex-column gap-3">
                    {ordersLoading ? (
                      <div className="p-4 text-center rounded-4 border bg-light small text-muted">
                        Loading your orders &amp; live tracking...
                      </div>
                    ) : !displayedOrders.length ? (
                      <div className="p-4 text-center rounded-4 border bg-light">
                        <div className="fw-semibold small mb-1" style={{ color: "var(--obsidian)" }}>
                          {orderTab === "active"
                            ? "No active deliveries in progress right now."
                            : orderTab === "previous"
                            ? "No delivered orders yet."
                            : "No orders linked to your account yet."}
                        </div>
                        <small className="text-muted d-block mb-3">
                          Orders placed while signed in appear here automatically with live delivery updates.
                        </small>
                        <Link to="/shop" className="btn-primary-brand py-2 px-4" style={{ fontSize: "0.82rem" }}>
                          Order Fresh Seafood &rarr;
                        </Link>
                      </div>
                    ) : (
                      displayedOrders.map((o) => (
                        <ProfileOrderCard
                          key={o.id}
                          order={o}
                          products={products}
                          brand={brand}
                          isTrackingOpen={selectedTrackOrderId === o.id}
                          onToggleTrack={() => handleSelectOrderForTracking(o)}
                          onReorder={handleReorder}
                        />
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-shell">
      <div className="container">
        <div className="auth-card-wrap mx-auto reveal-target" style={{ maxWidth: "1020px" }}>
          <div className="row g-0">
            {/* Left Heritage Visual & Benefits Column (Desktop) */}
            <div className="col-lg-5 auth-heritage-side p-4 p-xl-5 d-none d-lg-flex flex-column justify-content-between">
              <div>
                <div className="d-flex align-items-center gap-3 mb-3">
                  <img src="/assets/images/kpk-logo.webp" alt="K.P.K Sea Foods Crest" className="auth-crest-badge" />
                  <div>
                    <div
                      className="h5 mb-0 fw-bold"
                      style={{ color: "var(--gold-bright)", fontFamily: "'Playfair Display',serif" }}
                    >
                      K.P.K Sea Foods
                    </div>
                    <small
                      style={{
                        color: "#e2b8b8",
                        letterSpacing: "0.12em",
                        textTransform: "uppercase",
                        fontSize: "0.64rem"
                      }}
                    >
                      MarinaMarket Fish Market
                    </small>
                  </div>
                </div>

                <h1 className="h3 fw-bold mb-2" style={{ color: "#ffffff" }}>
                  Boat-Fresh Seafood, One Tap Away
                </h1>
                <p className="mb-3" style={{ fontSize: "0.86rem", color: "rgba(247,238,222,0.84)", lineHeight: 1.5 }}>
                  Save your delivery address, track orders in real time, and reorder fresh coastal catches in seconds.
                </p>

                <div className="d-flex flex-column gap-2">
                  <div className="auth-perk-item">
                    <span className="auth-perk-dot">&#10003;</span>
                    <span>Instant 1-click reorder</span>
                  </div>
                  <div className="auth-perk-item">
                    <span className="auth-perk-dot">&#10003;</span>
                    <span>Free delivery above ₹499</span>
                  </div>
                  <div className="auth-perk-item">
                    <span className="auth-perk-dot">&#10003;</span>
                    <span>
                      Code <strong style={{ color: "var(--gold-bright)" }}>FRESH10</strong> for 10% off
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-center pt-2">
                <img
                  src="/assets/images/hero-platter.webp"
                  alt="Fresh coastal seafood platter"
                  className="img-fluid"
                  style={{ maxHeight: "146px", filter: "drop-shadow(0 12px 20px rgba(0,0,0,0.45))" }}
                />
              </div>
            </div>

            {/* Right Auth Forms Column */}
            <div className="col-12 col-lg-7 p-3 p-sm-4 px-xl-5 bg-white d-flex flex-column justify-content-center">
              <div id="authFormsView">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                  <div className="auth-tab-switch">
                    <button
                      type="button"
                      className={`auth-tab-btn${activeTab === "signin" ? " active" : ""}`}
                      id="tabSignInBtn"
                      onClick={() => setActiveTab("signin")}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      className={`auth-tab-btn${activeTab === "signup" ? " active" : ""}`}
                      id="tabSignUpBtn"
                      onClick={() => setActiveTab("signup")}
                    >
                      Create Account
                    </button>
                  </div>
                  <Link to="/admin/dashboard" className="text-decoration-none fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.78rem" }}>
                    Admin Portal &rarr;
                  </Link>
                </div>

                {activeTab === "signin" ? (
                  <form id="signInForm" autoComplete="off" onSubmit={handleSignInSubmit}>
                    <div className="d-flex align-items-center justify-content-between mb-3">
                      <h2 className="auth-heading mb-0">Welcome Back</h2>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                        style={{ color: "var(--crimson)", fontSize: "0.8rem" }}
                        id="toggleOtpModeBtn"
                        onClick={() => setOtpMode((v) => !v)}
                      >
                        {otpMode ? "Use Password Instead" : "Use Mobile OTP Instead"}
                      </button>
                    </div>

                    {!otpMode ? (
                      <div id="passwordLoginFields">
                        <div className="mb-3">
                          <label htmlFor="loginIdentifier" className="form-label auth-label">
                            Mobile Number or Email
                          </label>
                          <input
                            id="loginIdentifier"
                            type="text"
                            className="form-control auth-input"
                            placeholder="Enter email or mobile number"
                            autoComplete="off"
                            required
                            value={loginId}
                            onChange={(e) => setLoginId(e.target.value)}
                          />
                        </div>
                        <div className="mb-2">
                          <div className="d-flex justify-content-between align-items-center" style={{ marginBottom: "5px" }}>
                            <label htmlFor="loginPassword" className="form-label auth-label mb-0">
                              Password
                            </label>
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 text-decoration-none"
                              style={{ color: "var(--text-muted)", fontSize: "0.78rem", lineHeight: 1.3 }}
                              id="forgotPassBtn"
                              onClick={() => showToast("You can sign in using Mobile OTP or Google Account.")}
                            >
                              Need help?
                            </button>
                          </div>
                          <div className="input-group auth-input-group">
                            <input
                              id="loginPassword"
                              type={showPass ? "text" : "password"}
                              className="form-control auth-input"
                              placeholder="Enter your password"
                              autoComplete="new-password"
                              required
                              value={loginPass}
                              onChange={(e) => setLoginPass(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-outline-secondary auth-group-btn"
                              id="togglePassVisBtn"
                              aria-label="Toggle Password Visibility"
                              onClick={() => setShowPass((v) => !v)}
                            >
                              {showPass ? "Hide" : "Show"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div id="otpLoginFields">
                        <div className="mb-3">
                          <label htmlFor="otpPhoneInput" className="form-label auth-label">
                            Registered Mobile Number
                          </label>
                          <div className="input-group auth-input-group">
                            <input
                              id="otpPhoneInput"
                              type="tel"
                              className="form-control auth-input"
                              placeholder="Enter mobile number"
                              required
                              value={otpPhone}
                              onChange={(e) => setOtpPhone(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-dark auth-group-btn"
                              id="sendOtpBtn"
                              onClick={handleSendOtp}
                            >
                              Send OTP
                            </button>
                          </div>
                        </div>
                        <div className="mb-2">
                          <label htmlFor="otpCodeInput" className="form-label auth-label">
                            4-Digit OTP
                          </label>
                          <input
                            id="otpCodeInput"
                            type="text"
                            maxLength={4}
                            className="form-control auth-input"
                            placeholder="Enter 4-digit OTP"
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    <div className="d-flex align-items-center justify-content-between mb-3">
                      <div className="form-check mb-0">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="rememberMeCheck"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                        />
                        <label className="form-check-label" htmlFor="rememberMeCheck" style={{ color: "var(--text-muted)", fontSize: "0.82rem" }}>
                          Keep me signed in
                        </label>
                      </div>
                    </div>

                    <button type="submit" disabled={busy} className="btn-primary-brand auth-submit-btn w-100 justify-content-center mb-2">
                      {busy ? "Signing In..." : "Sign In to MarinaMarket →"}
                    </button>

                    <div className="d-flex align-items-center gap-2 my-2">
                      <hr className="flex-grow-1 my-1" style={{ borderColor: "var(--border-light)" }} />
                      <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>or continue quickly</span>
                      <hr className="flex-grow-1 my-1" style={{ borderColor: "var(--border-light)" }} />
                    </div>

                    <div className="row gx-3 gy-2">
                      <div className="col-7">
                        <button
                          type="button"
                          className="auth-social-btn w-100 d-inline-flex align-items-center justify-content-center gap-2"
                          onClick={() => setGoogleModalIntent("signin")}
                        >
                          <GoogleSvg />
                          <span>Sign in with Google</span>
                        </button>
                      </div>
                      <div className="col-5">
                        <Link
                          to="/shop"
                          className="auth-social-btn w-100 d-inline-flex align-items-center justify-content-center text-decoration-none"
                        >
                          <span className="d-none d-sm-inline">Browse as&nbsp;</span>Guest
                        </Link>
                      </div>
                    </div>
                  </form>
                ) : (
                  <form id="signUpForm" autoComplete="off" onSubmit={handleSignUpSubmit}>
                    <h2 className="auth-heading mb-3">Create Your Account</h2>
                    <div className="row gx-3 gy-2">
                      <div className="col-12 col-sm-6">
                        <label htmlFor="regName" className="form-label auth-label">
                          Full Name
                        </label>
                        <input
                          id="regName"
                          type="text"
                          className="form-control auth-input"
                          placeholder="Full name"
                          required
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-6">
                        <label htmlFor="regPhone" className="form-label auth-label">
                          Mobile Number
                        </label>
                        <input
                          id="regPhone"
                          type="tel"
                          className="form-control auth-input"
                          placeholder="Mobile number"
                          required
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-8">
                        <label htmlFor="regEmail" className="form-label auth-label">
                          Email Address
                        </label>
                        <input
                          id="regEmail"
                          type="email"
                          className="form-control auth-input"
                          placeholder="Email address"
                          autoComplete="off"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                        />
                      </div>
                      <div className="col-12 col-sm-4">
                        <label htmlFor="regPin" className="form-label auth-label">
                          Pincode
                        </label>
                        <input
                          id="regPin"
                          type="text"
                          className="form-control auth-input"
                          placeholder="Pincode"
                          required
                          value={regPin}
                          onChange={(e) => setRegPin(e.target.value)}
                        />
                      </div>
                      <div className="col-12">
                        <label htmlFor="regAddress" className="form-label auth-label">
                          Delivery Address
                        </label>
                        <input
                          id="regAddress"
                          type="text"
                          className="form-control auth-input"
                          placeholder="House / Flat No., Street, Landmark, Area"
                          value={regAddress}
                          onChange={(e) => setRegAddress(e.target.value)}
                        />
                      </div>
                      <div className="col-6">
                        <label htmlFor="regPassword" className="form-label auth-label">
                          Create Password
                        </label>
                        <input
                          id="regPassword"
                          type="password"
                          className="form-control auth-input"
                          placeholder="Min 6 characters"
                          autoComplete="new-password"
                          minLength={6}
                          required
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                        />
                      </div>
                      <div className="col-6">
                        <label htmlFor="regConfirmPassword" className="form-label auth-label">
                          Confirm Password
                        </label>
                        <input
                          id="regConfirmPassword"
                          type="password"
                          className="form-control auth-input"
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          minLength={6}
                          required
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                        />
                      </div>
                      {passMismatch && (
                        <div className="col-12" id="regPassMismatchError">
                          <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.78rem" }}>
                            Passwords do not match.
                          </small>
                        </div>
                      )}
                    </div>

                    <button type="submit" disabled={busy} className="btn-primary-brand auth-submit-btn w-100 justify-content-center mt-3">
                      {busy ? "Creating Account..." : "Create Account & Start Shopping →"}
                    </button>

                    <div className="d-flex align-items-center gap-2 my-2">
                      <hr className="flex-grow-1 my-1" style={{ borderColor: "var(--border-light)" }} />
                      <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>or quick sign up</span>
                      <hr className="flex-grow-1 my-1" style={{ borderColor: "var(--border-light)" }} />
                    </div>

                    <button
                      type="button"
                      className="auth-social-btn w-100 d-inline-flex align-items-center justify-content-center gap-2"
                      onClick={() => setGoogleModalIntent("signup")}
                    >
                      <GoogleSvg />
                      <span>Continue with Google Account</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Google Account Chooser Modal */}
      {googleModalIntent && (
        <>
          <div
            className="modal fade show d-block"
            id="googleAccountModal"
            tabIndex="-1"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setGoogleModalIntent(null);
            }}
          >
            <div className="modal-dialog modal-dialog-centered modal-sm">
              <div className="modal-content rounded-4 border-0 shadow-lg p-4">
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <GoogleSvg width={20} height={20} />
                    <strong id="googleModalTitle" style={{ fontSize: "0.95rem", color: "var(--obsidian)" }}>
                      {googleModalIntent === "signup" ? "Continue with Google" : "Sign in with Google"}
                    </strong>
                  </div>
                  <button type="button" className="btn-close" aria-label="Close" onClick={() => setGoogleModalIntent(null)} />
                </div>

                <div className="d-flex flex-column gap-2 mb-3">
                  <button
                    type="button"
                    className="btn btn-light border rounded-3 text-start d-flex align-items-center gap-2 p-2"
                    onClick={() => handleGooglePick("Priya Sundar", "priya.sundar@gmail.com", "+91 86086 08292")}
                  >
                    <span
                      className="rounded-circle text-white fw-bold d-inline-flex align-items-center justify-content-center flex-shrink-0"
                      style={{ width: "32px", height: "32px", background: "var(--crimson)" }}
                    >
                      P
                    </span>
                    <span className="lh-sm">
                      <strong className="d-block small">Priya Sundar</strong>
                      <small className="text-muted">priya.sundar@gmail.com</small>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-light border rounded-3 text-start d-flex align-items-center gap-2 p-2"
                    onClick={() => handleGooglePick("Ramesh Kumar", "ramesh.k@gmail.com", "+91 98401 44521")}
                  >
                    <span
                      className="rounded-circle text-white fw-bold d-inline-flex align-items-center justify-content-center flex-shrink-0"
                      style={{ width: "32px", height: "32px", background: "#1d4ed8" }}
                    >
                      R
                    </span>
                    <span className="lh-sm">
                      <strong className="d-block small">Ramesh Kumar</strong>
                      <small className="text-muted">ramesh.k@gmail.com</small>
                    </span>
                  </button>
                </div>

                <form id="customGoogleEmailForm" className="border-top pt-3" onSubmit={handleCustomGoogle}>
                  <label className="form-label small fw-semibold mb-1" htmlFor="customGoogleEmail">
                    Or use another Gmail
                  </label>
                  <div className="input-group input-group-sm">
                    <input
                      id="customGoogleEmail"
                      type="email"
                      className="form-control"
                      placeholder="name@gmail.com"
                      required
                      value={customGoogleEmail}
                      onChange={(e) => setCustomGoogleEmail(e.target.value)}
                    />
                    <button type="submit" className="btn btn-dark fw-semibold">
                      Continue
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <div className="modal-backdrop fade show" onClick={() => setGoogleModalIntent(null)} />
        </>
      )}
    </main>
  );
}

function ProfileOrderCard({ order, products, brand, isTrackingOpen = false, onToggleTrack, onReorder }) {
  const activeStageIdx = Math.max(0, TRACK_STAGES.indexOf(order.status));
  const items = Array.isArray(order.items) ? order.items : [];
  const whatsappText = encodeURIComponent(
    `Hello MarinaMarket! I would like live tracking for my order ${order.id} (${order.status}).`
  );

  return (
    <article
      className="profile-order-card p-3"
      style={
        isTrackingOpen
          ? {
              borderColor: "var(--crimson)",
              boxShadow: "0 10px 26px rgba(143, 22, 38, 0.14)"
            }
          : { cursor: "pointer" }
      }
      onClick={onToggleTrack}
    >
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 mb-2 border-bottom">
        <div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <strong style={{ color: "var(--crimson)", fontSize: "0.92rem" }}>{order.id}</strong>
            <span className={`admin-status-badge ${orderBadgeClass(order.status)}`}>{order.status}</span>
            <span className="badge rounded-pill bg-white border text-dark" style={{ fontSize: "0.68rem" }}>
              {order.method || "UPI"}
            </span>
          </div>
          <small className="text-muted" style={{ fontSize: "0.74rem" }}>
            {order.createdAtLabel || "Recent Order"}
            {order.slot ? ` • ${order.slot}` : ""}
          </small>
        </div>
        <div className="d-flex align-items-center gap-2">
          <div className="text-end">
            <div className="fw-bold" style={{ color: "var(--obsidian)", fontSize: "1rem" }}>
              ₹{Number(order.total) || 0}
            </div>
            {order.discount > 0 && (
              <small className="text-success d-block" style={{ fontSize: "0.7rem" }}>
                Saved ₹{order.discount} ({order.promoCode || "FRESH10"})
              </small>
            )}
          </div>
          <button
            type="button"
            className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold ${
              isTrackingOpen ? "btn-dark" : "btn-outline-danger"
            }`}
            style={{ fontSize: "0.72rem" }}
            onClick={(e) => {
              e.stopPropagation();
              if (onToggleTrack) onToggleTrack();
            }}
          >
            {isTrackingOpen ? "Hide Tracking ▲" : "Track Order ▾"}
          </button>
        </div>
      </div>

      {/* 4-Stage Visual Order Tracker (Shown ONLY for the clicked/selected order) */}
      {isTrackingOpen && (
        <div className="py-2 mb-2 rounded-3 bg-white border px-2" onClick={(e) => e.stopPropagation()}>
          <div className="d-flex align-items-center justify-content-between px-1 mb-1">
            <small className="fw-bold" style={{ color: "var(--crimson)", fontSize: "0.72rem" }}>
              Live Tracking for {order.id}
            </small>
            <small className="text-muted" style={{ fontSize: "0.7rem" }}>
              Current: {order.status}
            </small>
          </div>
          <div className="order-tracker-steps">
            {TRACK_STAGES.map((stage, idx) => {
              const isDone = idx < activeStageIdx || (idx === activeStageIdx && order.status === "Delivered");
              const isCurrent = idx === activeStageIdx && order.status !== "Delivered";
              return (
                <div
                  key={stage}
                  className={`order-track-step${isDone ? " done" : ""}${isCurrent ? " current" : ""}`}
                >
                  <span className="order-track-dot">{isDone ? "✓" : idx + 1}</span>
                  <span className="order-track-label">{stage}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ordered Items List */}
      <div className="d-flex flex-column gap-2 mb-2">
        {items.map((it, i) => {
          const prod = products.find((p) => p.id === it.id);
          return (
            <div
              key={`${it.id}-${i}`}
              className="d-flex align-items-center justify-content-between gap-2 p-2 rounded-3 bg-white border"
            >
              <Link
                to={`/product?id=${encodeURIComponent(it.id)}`}
                className="d-flex align-items-center gap-2 text-decoration-none"
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={resolveAssetUrl((prod && prod.image) || "/assets/images/fish-king.webp")}
                  alt={it.name}
                  style={{ width: "42px", height: "34px", objectFit: "contain", mixBlendMode: "multiply" }}
                />
                <div>
                  <div className="fw-semibold small" style={{ color: "var(--obsidian)" }}>
                    {it.name}
                  </div>
                  <small className="text-muted" style={{ fontSize: "0.72rem" }}>
                    {it.qty} &times; ₹{it.price}
                    {it.cut ? ` • ${it.cut}` : ""}
                  </small>
                </div>
              </Link>
              <strong className="small" style={{ color: "var(--crimson-dark)" }}>
                ₹{(Number(it.qty) || 1) * (Number(it.price) || 0)}
              </strong>
            </div>
          );
        })}
      </div>

      {/* Address & Actions */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-1">
        <small className="text-muted" style={{ fontSize: "0.74rem" }}>
          <strong style={{ color: "var(--obsidian)" }}>Deliver to:</strong> {order.address}
        </small>
        <div className="d-flex align-items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {isTrackingOpen && (
            <a
              href={`https://wa.me/${(brand && brand.whatsappNumber) || "918608608292"}?text=${whatsappText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm btn-outline-success rounded-pill px-2 py-0 fw-semibold"
              style={{ fontSize: "0.74rem" }}
            >
              Track on WhatsApp
            </a>
          )}
          <button
            type="button"
            className="btn btn-sm btn-dark rounded-pill px-3 py-0 fw-semibold"
            style={{ fontSize: "0.74rem" }}
            onClick={() => onReorder(order)}
          >
            Reorder Items
          </button>
        </div>
      </div>
    </article>
  );
}

function GoogleSvg({ width = 17, height = 17 }) {
  return (
    <svg viewBox="0 0 24 24" width={width} height={height} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6.1 12 6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-3.8 0-5.1-2.5-5.4-3.8l-3.2 2.5c1.5 3 4.6 5.1 8.6 5.1z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.9c0-.6-.1-1-.1-1.4H12v3.9h5.4c-.3 1.4-1.1 2.5-2.2 3.2l3 2.5c1.8-1.7 2.9-4.1 2.9-8.2z"
      />
    </svg>
  );
}
