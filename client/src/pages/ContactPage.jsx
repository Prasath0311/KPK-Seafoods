import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../api/client";
import { useStore } from "../context/StoreContext";
import { bind3DTilt, refreshScrollReveals } from "../utils/animations";
import { WhatsAppLink } from "../components/WhatsAppConfirmModal";

export default function ContactPage() {
  const { storefront, showToast } = useStore();
  const { brand } = storefront;
  const location = useLocation();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("Home Delivery Order");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = "Contact Us — MarinaMarket Fish Market";
    refreshScrollReveals();
    bind3DTilt();
  }, []);

  useEffect(() => {
    if (location.hash === "#policies") {
      const el = document.getElementById("policies");
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }
  }, [location.hash]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.submitInquiry({ name: name.trim(), phone: phone.trim(), topic, message: message.trim() });
      showToast("Thank you! Our MarinaMarket team will contact you shortly.");
      setName("");
      setPhone("");
      setTopic("Home Delivery Order");
      setMessage("");
    } catch (err) {
      showToast(err.message || "Could not send inquiry. Please try WhatsApp.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main>
      <section className="page-banner text-center reveal-target">
        <div className="container">
          <h1 className="fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
            Contact MarinaMarket
          </h1>
          <p className="mx-auto mb-0" style={{ maxWidth: "600px", color: "var(--text-muted)", fontSize: "0.94rem" }}>
            Questions about bulk orders, daily boat catches, or express delivery? Our seafood desk is ready to help.
          </p>
        </div>
      </section>

      <section className="screen-section contact-section-main py-5" style={{ background: "rgba(252,248,242,0.5)" }}>
        <div className="container">
          <div className="row g-4 align-items-stretch">
            <div className="col-12 col-lg-6 reveal-stagger">
              <div className="surface-card card-3d h-100 p-4 p-lg-5">
                <h2 className="h3 fw-bold mb-2" style={{ color: "var(--obsidian)" }}>
                  Send Us a Message
                </h2>
                <p className="small mb-4" style={{ color: "var(--text-muted)" }}>
                  We respond to every order inquiry within 15 minutes during market hours (6 AM – 9 PM).
                </p>

                <form id="contactInquiryForm" onSubmit={handleSubmit}>
                  <div className="mb-3">
                    <label htmlFor="cName" className="form-label fw-semibold small">
                      Your Name
                    </label>
                    <input
                      id="cName"
                      type="text"
                      className="form-control rounded-3"
                      placeholder="e.g., Priya Sundar"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="mb-3">
                    <label htmlFor="cPhone" className="form-label fw-semibold small">
                      Phone / WhatsApp Number
                    </label>
                    <input
                      id="cPhone"
                      type="tel"
                      className="form-control rounded-3"
                      placeholder="+91 89251 89720"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <div className="mb-3">
                    <label htmlFor="cTopic" className="form-label fw-semibold small">
                      Inquiry Type
                    </label>
                    <select
                      id="cTopic"
                      className="form-select rounded-3"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                    >
                      <option>Home Delivery Order</option>
                      <option>Party / Bulk Seafood Order</option>
                      <option>Custom Fish Cutting Request</option>
                      <option>Order Support &amp; Feedback</option>
                    </select>
                  </div>
                  <div className="mb-4">
                    <label htmlFor="cMessage" className="form-label fw-semibold small">
                      Message
                    </label>
                    <textarea
                      id="cMessage"
                      rows="4"
                      className="form-control rounded-3"
                      placeholder="Tell us which fish or prawns you need..."
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn-primary-brand" disabled={submitting}>
                    {submitting ? "Sending..." : "Send Message →"}
                  </button>
                </form>
              </div>
            </div>

            <div className="col-12 col-lg-6 d-flex flex-column gap-4">
              <div className="surface-card card-3d p-4 p-lg-5 flex-grow-1 reveal-stagger">
                <h3 className="h4 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                  Visit Our Coastal Hub
                </h3>
                <p className="mb-2" style={{ fontSize: "0.94rem", color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Address:</strong> {brand.address}
                </p>
                <p className="mb-2" style={{ fontSize: "0.94rem", color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Phone:</strong> {brand.phone}
                </p>
                <p className="mb-4" style={{ fontSize: "0.94rem", color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Email:</strong> {brand.email}
                </p>
                <WhatsAppLink
                  text="Hello MarinaMarket Fish Market!"
                  contextLabel="Contact Support on WhatsApp"
                  className="btn-whatsapp"
                >
                  Chat on WhatsApp &rarr;
                </WhatsAppLink>
              </div>

              <div className="surface-card card-3d p-4 p-lg-5 reveal-stagger" id="policies">
                <h3 className="h5 fw-bold mb-3" style={{ color: "var(--obsidian)" }}>
                  Freshness &amp; Policy Promise
                </h3>
                <p className="small mb-2" style={{ color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Privacy Policy:</strong> Customer details are used strictly for order delivery and support.
                </p>
                <p className="small mb-2" style={{ color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Quality Guarantee:</strong> 100% no-questions-asked replacement or refund if freshness falls short.
                </p>
                <p className="small mb-0" style={{ color: "var(--text-muted)" }}>
                  <strong style={{ color: "var(--obsidian)" }}>Delivery Terms:</strong> Free delivery on orders ₹
                  {brand.freeDeliveryMin || 499} and above across serviceable zones.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
