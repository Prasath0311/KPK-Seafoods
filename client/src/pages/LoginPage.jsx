import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, getAuthToken } from "../api/client";
import SecretInput from "../components/SecretInput";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { resolveAssetUrl } from "../utils/assetUrl";
import { formatOrderDate } from "../utils/dateFormat";
import { formatOfferValidityLabel } from "../utils/pricing";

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
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawRedirect = searchParams.get("redirect") || "";
  const safeRedirect =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.startsWith("/login")
      ? rawRedirect
      : "";

  const [activeTab, setActiveTab] = useState("signin");
  const [signInMode, setSignInMode] = useState("password"); // password | otp | forgot
  const [showPass, setShowPass] = useState(false);

  // Sign In & Password Reset fields (strictly empty, real email required)
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginOtp, setLoginOtp] = useState("");
  const [resetNewPass, setResetNewPass] = useState("");
  const [resetConfirmPass, setResetConfirmPass] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  // Sign Up fields (strictly empty, includes full address & 6-digit email verification OTP)
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regOtp, setRegOtp] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [regPin, setRegPin] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");

  const [otpSending, setOtpSending] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);

  // Member Profile & Orders state
  const [myOrders, setMyOrders] = useState([]);
  const [myOffers, setMyOffers] = useState({ eligibleOffers: [], lockedOffers: [], stats: null });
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

  // In-profile Change Password state
  const [changingPassword, setChangingPassword] = useState(false);
  const [curPassword, setCurPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passSaving, setPassSaving] = useState(false);
  const [passFeedback, setPassFeedback] = useState("");

  const loadMyOrders = useCallback(async () => {
    if (!user || !user.name || !getAuthToken()) {
      setMyOrders([]);
      setMyOffers({ eligibleOffers: [], lockedOffers: [], stats: null });
      return;
    }
    setOrdersLoading(true);
    try {
      const [ordersRes, offersRes] = await Promise.allSettled([api.getMyOrders(), api.getMyOffers()]);
      setMyOrders(
        ordersRes.status === "fulfilled" && Array.isArray(ordersRes.value) ? ordersRes.value : []
      );
      if (offersRes.status === "fulfilled" && offersRes.value) {
        setMyOffers({
          eligibleOffers: Array.isArray(offersRes.value.eligibleOffers) ? offersRes.value.eligibleOffers : [],
          lockedOffers: Array.isArray(offersRes.value.lockedOffers) ? offersRes.value.lockedOffers : [],
          stats: offersRes.value.stats || null
        });
      }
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
    if (user && user.name && getAuthToken() && safeRedirect) {
      navigate(safeRedirect, { replace: true });
    }
  }, [user, safeRedirect, navigate]);

  const completeAuthSuccess = async (res, message) => {
    await setAuthSession(res.token, res.user);
    setAuthError("");
    setOtpFeedback("");
    showToast(message);
    if (safeRedirect) {
      navigate(safeRedirect, { replace: true });
    }
  };

  const passMismatch = regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;
  const resetPassMismatch = resetConfirmPass.length > 0 && resetNewPass !== resetConfirmPass;
  const profilePassMismatch = confirmNewPassword.length > 0 && newPassword !== confirmNewPassword;

  const handleSendCustomerOtp = async (emailValue, purpose) => {
    const email = String(emailValue || "").trim().toLowerCase();
    if (!email) {
      setAuthError("Please enter a valid email address first.");
      showToast("Please enter your email address first");
      return;
    }
    if (otpSending) return;
    setOtpSending(true);
    setAuthError("");
    setOtpFeedback("");
    try {
      const res = await api.sendEmailOtp(email, purpose);
      const msg = (res && res.message) || "6-digit OTP sent to your email!";
      setOtpFeedback(msg);
      showToast(msg);
    } catch (err) {
      const msg = (err && err.message) || "Could not send verification email";
      setAuthError(msg);
      showToast(msg);
    } finally {
      setOtpSending(false);
    }
  };

  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setAuthError("");

    if (signInMode === "forgot" && resetNewPass !== resetConfirmPass) {
      setAuthError("New password and confirm password do not match.");
      showToast("Passwords must match!");
      return;
    }

    setBusy(true);
    try {
      if (signInMode === "otp") {
        const res = await api.emailOtpLogin(loginEmail.trim(), loginOtp.trim());
        await completeAuthSuccess(res, "Signed in with email OTP!");
      } else if (signInMode === "forgot") {
        const res = await api.resetCustomerPassword({
          email: loginEmail.trim(),
          otp: loginOtp.trim(),
          newPassword: resetNewPass,
          confirmPassword: resetConfirmPass
        });
        await completeAuthSuccess(res, res.message || "Password reset and signed in!");
      } else {
        const res = await api.login({ email: loginEmail.trim(), password: loginPass });
        await completeAuthSuccess(res, "Signed in successfully!");
      }
    } catch (err) {
      const msg = (err && err.message) || "Sign in failed";
      setAuthError(msg);
      showToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (regPassword !== regConfirmPassword) {
      setAuthError("Passwords do not match.");
      showToast("Passwords must match!");
      return;
    }
    if (!/^\d{6}$/.test(regOtp.trim())) {
      setAuthError("Please enter the 6-digit OTP sent to your email address.");
      showToast("Enter the 6-digit email OTP");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.register({
        name: regName.trim(),
        phone: regPhone.trim(),
        email: regEmail.trim(),
        otp: regOtp.trim(),
        address: regAddress.trim(),
        pincode: regPin.trim(),
        password: regPassword,
        confirmPassword: regConfirmPassword
      });
      await completeAuthSuccess(res, "Account verified & created! Welcome to MarinaMarket.");
    } catch (err) {
      const msg = (err && err.message) || "Could not create account";
      setAuthError(msg);
      showToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleProfileChangePassword = async (e) => {
    e.preventDefault();
    setPassFeedback("");
    if (newPassword.length < 6) {
      setPassFeedback("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPassFeedback("New password and confirm password do not match.");
      showToast("Passwords do not match!");
      return;
    }
    if (passSaving) return;
    setPassSaving(true);
    try {
      const res = await api.changeCustomerPassword({
        currentPassword: curPassword,
        newPassword,
        confirmPassword: confirmNewPassword
      });
      setCurPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setChangingPassword(false);
      showToast((res && res.message) || "Password changed successfully!");
    } catch (err) {
      const msg = (err && err.message) || "Failed to update password";
      setPassFeedback(msg);
      showToast(msg);
    } finally {
      setPassSaving(false);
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
    } catch (_) { }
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
                    className="btn btn-sm btn-light rounded-pill px-3 py-2 fw-semibold text-dark"
                    onClick={() => {
                      setPassFeedback("");
                      setChangingPassword((v) => !v);
                    }}
                  >
                    {changingPassword ? "Close Password" : "Change Password"}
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
                    <span className="profile-stat-label">
                      {myOffers.eligibleOffers.some((o) => o.scope === "customer") ? "Personal Offer Code" : "Member Promo"}
                    </span>
                    <strong className="profile-stat-value" style={{ color: "var(--gold-bright)" }}>
                      {(myOffers.eligibleOffers[0] && myOffers.eligibleOffers[0].code) || "FRESH10"}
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

                {/* My Offer Codes Card */}
                {(myOffers.eligibleOffers.length > 0 || myOffers.lockedOffers.length > 0) && (
                  <div className="profile-panel-card p-4 mt-3">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <h2 className="h6 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
                        My Offer Codes &amp; Rewards
                      </h2>
                      <span className="badge rounded-pill text-bg-danger">
                        {myOffers.eligibleOffers.length} Unlocked
                      </span>
                    </div>
                    {myOffers.eligibleOffers.length > 0 && (
                      <div className="d-flex flex-column gap-2 mb-2">
                        {myOffers.eligibleOffers.map((of) => (
                          <div
                            key={of.id || of.code}
                            className="p-2 rounded-3 border d-flex align-items-center justify-content-between gap-2"
                            style={{ background: "#fff9ec", borderColor: "rgba(212,164,72,0.45)" }}
                          >
                            <div>
                              <div className="fw-bold small" style={{ color: "var(--crimson-dark)" }}>
                                {of.code} &bull; {of.discountPercent}% OFF
                              </div>
                              <div style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                                {of.title}
                                {of.scope === "customer"
                                  ? " • Exclusive for your account"
                                  : of.scope === "new_user"
                                    ? " • New User First Order"
                                    : ""}
                                {of.validUntil ? ` • ${formatOfferValidityLabel(of)}` : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-dark rounded-pill px-2 py-0"
                              style={{ fontSize: "0.72rem" }}
                              onClick={() => {
                                if (navigator.clipboard) navigator.clipboard.writeText(of.code).catch(() => { });
                                showToast(`Copied ${of.code} (${of.discountPercent}% OFF) — apply at checkout!`);
                              }}
                            >
                              Copy
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {myOffers.lockedOffers.length > 0 && (
                      <div className="d-flex flex-column gap-1">
                        {myOffers.lockedOffers.slice(0, 2).map((lo) => (
                          <div
                            key={lo.id}
                            className="p-2 rounded-3 small"
                            style={{ background: "#f8fafc", color: "#475569", fontSize: "0.76rem" }}
                          >
                            <strong>{lo.discountPercent}% OFF Locked:</strong> {lo.hint}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Change Password Card */}
                <div className="profile-panel-card p-4 mt-3">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <h2 className="h6 fw-bold mb-0" style={{ color: "var(--obsidian)" }}>
                      Account Password
                    </h2>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                      style={{ color: "var(--crimson)" }}
                      onClick={() => {
                        setPassFeedback("");
                        setChangingPassword((v) => !v);
                      }}
                    >
                      {changingPassword ? "Cancel" : "Change"}
                    </button>
                  </div>
                  {!changingPassword ? (
                    <p className="small text-muted mb-0">
                      Update your password anytime using your current password and confirm password.
                    </p>
                  ) : (
                    <form id="customerChangePasswordForm" autoComplete="off" onSubmit={handleProfileChangePassword} className="d-flex flex-column gap-2 mt-2">
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="custCurPass">
                          Current Password
                        </label>
                        <SecretInput
                          id="custCurPass"
                          className="form-control form-control-sm rounded-3"
                          placeholder="Enter current password (leave blank if OTP-only account)"
                          value={curPassword}
                          onChange={(e) => setCurPassword(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="custNewPass">
                          New Password
                        </label>
                        <SecretInput
                          id="custNewPass"
                          className="form-control form-control-sm rounded-3"
                          placeholder="Min 6 characters"
                          minLength={6}
                          required
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label small fw-semibold mb-1" htmlFor="custConfirmPass">
                          Confirm New Password
                        </label>
                        <SecretInput
                          id="custConfirmPass"
                          className="form-control form-control-sm rounded-3"
                          placeholder="Re-enter new password"
                          minLength={6}
                          required
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                        />
                      </div>
                      {profilePassMismatch && (
                        <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.76rem" }}>
                          Passwords do not match.
                        </small>
                      )}
                      {passFeedback && (
                        <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.76rem" }}>
                          {passFeedback}
                        </small>
                      )}
                      <button
                        type="submit"
                        disabled={passSaving || profilePassMismatch}
                        className="btn-primary-brand w-100 justify-content-center py-2 mt-1"
                        style={{ fontSize: "0.84rem" }}
                      >
                        {passSaving ? "Updating Password..." : "Update Password"}
                      </button>
                    </form>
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
                {safeRedirect === "/checkout" && (
                  <div
                    className="alert py-2 px-3 mb-3 rounded-3 small fw-semibold"
                    style={{
                      background: "rgba(181, 45, 58, 0.08)",
                      border: "1px solid rgba(181, 45, 58, 0.25)",
                      color: "var(--crimson-dark)"
                    }}
                  >
                    Sign in or create a verified account to complete payment. Your guest cart items will be preserved.
                  </div>
                )}

                <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                  <div className="auth-tab-switch">
                    <button
                      type="button"
                      className={`auth-tab-btn${activeTab === "signin" ? " active" : ""}`}
                      id="tabSignInBtn"
                      onClick={() => {
                        setActiveTab("signin");
                        setAuthError("");
                        setOtpFeedback("");
                      }}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      className={`auth-tab-btn${activeTab === "signup" ? " active" : ""}`}
                      id="tabSignUpBtn"
                      onClick={() => {
                        setActiveTab("signup");
                        setAuthError("");
                        setOtpFeedback("");
                      }}
                    >
                      Create Account
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="alert alert-danger py-2 px-3 rounded-3 small mb-3" role="alert">
                    {authError}
                  </div>
                )}
                {otpFeedback && (
                  <div className="alert alert-success py-2 px-3 rounded-3 small mb-3" role="status">
                    {otpFeedback}
                  </div>
                )}

                {activeTab === "signin" ? (
                  <form id="signInForm" autoComplete="off" onSubmit={handleSignInSubmit}>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                      <h2 className="auth-heading mb-0">
                        {signInMode === "forgot"
                          ? "Reset Password"
                          : signInMode === "otp"
                            ? "Email OTP Login"
                            : "Welcome Back"}
                      </h2>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                        style={{ color: "var(--crimson)", fontSize: "0.8rem" }}
                        id="toggleOtpModeBtn"
                        onClick={() => {
                          setAuthError("");
                          setOtpFeedback("");
                          setSignInMode((prev) => (prev === "otp" ? "password" : "otp"));
                        }}
                      >
                        {signInMode === "otp" ? "Use Password Instead" : "Login with Email OTP"}
                      </button>
                    </div>

                    <div className="mb-3">
                      <label htmlFor="loginEmail" className="form-label auth-label">
                        Registered Email Address
                      </label>
                      {signInMode === "password" ? (
                        <input
                          id="loginEmail"
                          name="kpk_cust_signin_field"
                          type="email"
                          className="form-control auth-input"
                          placeholder="you@example.com"
                          autoComplete="new-password"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          data-bwignore="true"
                          data-form-type="other"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                        />
                      ) : (
                        <div className="input-group auth-input-group">
                          <input
                            id="loginEmail"
                            name="kpk_cust_signin_otp_field"
                            type="email"
                            className="form-control auth-input"
                            placeholder="you@example.com"
                            autoComplete="new-password"
                            data-lpignore="true"
                            data-1p-ignore="true"
                            data-bwignore="true"
                            data-form-type="other"
                            required
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-dark auth-group-btn"
                            id="sendOtpBtn"
                            disabled={otpSending}
                            onClick={() =>
                              handleSendCustomerOtp(loginEmail, signInMode === "forgot" ? "reset" : "login")
                            }
                          >
                            {otpSending ? "Sending..." : "Send 6-Digit OTP"}
                          </button>
                        </div>
                      )}
                    </div>

                    {signInMode === "password" && (
                      <div id="passwordLoginFields" className="mb-2">
                        <div className="d-flex justify-content-between align-items-center" style={{ marginBottom: "5px" }}>
                          <label htmlFor="loginPassword" className="form-label auth-label mb-0">
                            Password
                          </label>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                            style={{ color: "var(--crimson)", fontSize: "0.78rem", lineHeight: 1.3 }}
                            id="forgotPassBtn"
                            onClick={() => {
                              setAuthError("");
                              setOtpFeedback("");
                              setSignInMode("forgot");
                            }}
                          >
                            Forgot Password?
                          </button>
                        </div>
                        <div className="input-group auth-input-group">
                          <SecretInput
                            id="loginPassword"
                            revealed={showPass}
                            className="form-control auth-input"
                            placeholder="Enter your password"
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
                    )}

                    {(signInMode === "otp" || signInMode === "forgot") && (
                      <div id="otpLoginFields">
                        <div className="mb-3">
                          <label htmlFor="otpCodeInput" className="form-label auth-label">
                            6-Digit Email OTP
                          </label>
                          <input
                            id="otpCodeInput"
                            type="text"
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            className="form-control auth-input"
                            placeholder="Enter 6-digit OTP from your email"
                            required
                            value={loginOtp}
                            onChange={(e) => setLoginOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          />
                        </div>

                        {signInMode === "forgot" && (
                          <div className="row gx-3 gy-2 mb-2">
                            <div className="col-12 col-sm-6">
                              <label htmlFor="resetNewPass" className="form-label auth-label">
                                New Password
                              </label>
                              <SecretInput
                                id="resetNewPass"
                                className="form-control auth-input"
                                placeholder="Min 6 characters"
                                minLength={6}
                                required
                                value={resetNewPass}
                                onChange={(e) => setResetNewPass(e.target.value)}
                              />
                            </div>
                            <div className="col-12 col-sm-6">
                              <label htmlFor="resetConfirmPass" className="form-label auth-label">
                                Confirm Password
                              </label>
                              <SecretInput
                                id="resetConfirmPass"
                                className="form-control auth-input"
                                placeholder="Re-enter password"
                                minLength={6}
                                required
                                value={resetConfirmPass}
                                onChange={(e) => setResetConfirmPass(e.target.value)}
                              />
                            </div>
                            {resetPassMismatch && (
                              <div className="col-12">
                                <small className="fw-semibold" style={{ color: "var(--crimson)", fontSize: "0.78rem" }}>
                                  Passwords do not match.
                                </small>
                              </div>
                            )}
                          </div>
                        )}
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
                      {signInMode === "forgot" && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                          style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}
                          onClick={() => {
                            setAuthError("");
                            setOtpFeedback("");
                            setSignInMode("password");
                          }}
                        >
                          &larr; Back to Password Login
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy || (signInMode === "forgot" && resetPassMismatch)}
                      className="btn-primary-brand auth-submit-btn w-100 justify-content-center mb-2"
                    >
                      {busy
                        ? "Please wait..."
                        : signInMode === "forgot"
                          ? "Reset Password & Sign In →"
                          : signInMode === "otp"
                            ? "Verify OTP & Sign In →"
                            : "Sign In to MarinaMarket →"}
                    </button>

                    <div className="mt-3 pt-2 border-top d-flex align-items-center justify-content-between gap-2">
                      <small style={{ color: "var(--text-muted)", fontSize: "0.76rem" }}>
                        Browsing first? Guests can add to Cart &amp; Favourites.
                      </small>
                      <Link
                        to="/shop"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 fw-semibold flex-shrink-0"
                        style={{ fontSize: "0.76rem" }}
                      >
                        Continue as Guest
                      </Link>
                    </div>
                  </form>
                ) : (
                  <form id="signUpForm" autoComplete="off" onSubmit={handleSignUpSubmit}>
                    <h2 className="auth-heading mb-1">Create Verified Account</h2>
                    <p className="mb-3" style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
                      One account per verified email address. Click Send OTP to verify your inbox.
                    </p>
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
                      <div className="col-12">
                        <label htmlFor="regEmail" className="form-label auth-label">
                          Real Email Address
                        </label>
                        <div className="input-group auth-input-group">
                          <input
                            id="regEmail"
                            name="kpk_cust_signup_field"
                            type="email"
                            className="form-control auth-input"
                            placeholder="yourname@domain.com"
                            autoComplete="new-password"
                            data-lpignore="true"
                            data-1p-ignore="true"
                            data-bwignore="true"
                            data-form-type="other"
                            required
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-dark auth-group-btn"
                            id="sendSignupOtpBtn"
                            disabled={otpSending}
                            onClick={() => handleSendCustomerOtp(regEmail, "signup")}
                          >
                            {otpSending ? "Sending..." : "Send OTP"}
                          </button>
                        </div>
                      </div>
                      <div className="col-12 col-sm-6">
                        <label htmlFor="regOtp" className="form-label auth-label">
                          6-Digit Email OTP
                        </label>
                        <input
                          id="regOtp"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          className="form-control auth-input"
                          placeholder="Enter 6-digit email OTP"
                          required
                          value={regOtp}
                          onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        />
                      </div>
                      <div className="col-12 col-sm-6">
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
                        <SecretInput
                          id="regPassword"
                          className="form-control auth-input"
                          placeholder="Min 6 characters"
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
                        <SecretInput
                          id="regConfirmPassword"
                          className="form-control auth-input"
                          placeholder="Re-enter password"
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

                    <button
                      type="submit"
                      disabled={busy || passMismatch}
                      className="btn-primary-brand auth-submit-btn w-100 justify-content-center mt-3"
                    >
                      {busy ? "Verifying & Creating Account..." : "Verify Email & Create Account →"}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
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
            Ordered: {formatOrderDate(order)}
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
            className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold ${isTrackingOpen ? "btn-dark" : "btn-outline-danger"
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
              href={`https://wa.me/${(brand && brand.whatsappNumber) || "918925189720"}?text=${whatsappText}`}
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
