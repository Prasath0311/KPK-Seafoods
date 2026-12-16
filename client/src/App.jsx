import React, { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import CartDrawer from "./components/CartDrawer";
import CoastalAmbientBg from "./components/CoastalAmbientBg";
import FavDrawer from "./components/FavDrawer";
import FishChatbot from "./components/FishChatbot";
import Footer from "./components/Footer";
import Header from "./components/Header";
import MobileBottomNav from "./components/MobileBottomNav";
import MobileMenuDrawer from "./components/MobileMenuDrawer";
import SearchModal from "./components/SearchModal";
import SmilingFishCursor from "./components/SmilingFishCursor";
import ToastMessage from "./components/ToastMessage";
import { StoreProvider, useStore } from "./context/StoreContext";
import AboutPage from "./pages/AboutPage";
import AdminPage from "./pages/AdminPage";
import BlogPage from "./pages/BlogPage";
import CategoriesPage from "./pages/CategoriesPage";
import CheckoutPage from "./pages/CheckoutPage";
import ContactPage from "./pages/ContactPage";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import ShopPage from "./pages/ShopPage";

function ScrollToTopOnNavigate() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
}

function AppShell() {
  const { activePage, adminSession } = useStore();
  const isAdminWorkspace = activePage === "admin" && Boolean(adminSession);

  useEffect(() => {
    if (isAdminWorkspace) {
      document.body.classList.add("saas-admin-body");
    } else {
      document.body.classList.remove("saas-admin-body");
    }
    return () => {
      document.body.classList.remove("saas-admin-body");
    };
  }, [isAdminWorkspace]);

  return (
    <>
      <ScrollToTopOnNavigate />
      {!isAdminWorkspace && <CoastalAmbientBg />}
      {!isAdminWorkspace && <Header />}

      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/index.html" element={<Navigate to="/home" replace />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/shop.html" element={<Navigate to="/shop" replace />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/categories.html" element={<Navigate to="/categories" replace />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/about.html" element={<Navigate to="/about" replace />} />
        <Route path="/blog" element={<BlogPage />} />
        <Route path="/blog.html" element={<Navigate to="/blog" replace />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/contact.html" element={<Navigate to="/contact" replace />} />
        <Route path="/product" element={<ProductDetailPage />} />
        <Route path="/product.html" element={<Navigate to="/product" replace />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/checkout.html" element={<Navigate to="/checkout" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login.html" element={<Navigate to="/login" replace />} />
        <Route path="/profile" element={<LoginPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:tab" element={<AdminPage />} />
        <Route path="/admin.html" element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>

      {!isAdminWorkspace && (
        <>
          <Footer />
          <MobileBottomNav />
          <MobileMenuDrawer />
          <CartDrawer />
          <FavDrawer />
          <SearchModal />
          <FishChatbot />
          <SmilingFishCursor />
        </>
      )}
      <ToastMessage />
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
