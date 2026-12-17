import React, { useId } from "react";

const SUPPORTS_TEXT_SECURITY =
  typeof window !== "undefined" &&
  Boolean(window.CSS && typeof window.CSS.supports === "function" && window.CSS.supports("-webkit-text-security", "disc"));

/**
 * Masked password input that renders text + CSS `-webkit-text-security: disc`
 * on Chromium/WebKit browsers so the browser password manager does not show
 * saved admin credential popovers across customer or staff login forms.
 */
export default function SecretInput({
  revealed = false,
  className = "form-control",
  onCopy,
  onCut,
  name,
  autoComplete,
  ...rest
}) {
  const uid = useId();
  const useMaskedText = SUPPORTS_TEXT_SECURITY;
  const resolvedType = revealed || useMaskedText ? "text" : "password";
  const maskedClass = !revealed && useMaskedText ? " kpk-secret-masked" : "";

  return (
    <input
      {...rest}
      type={resolvedType}
      name={name || `kpk_sec_${uid.replace(/[^a-zA-Z0-9_-]/g, "")}`}
      className={`${className}${maskedClass}`}
      autoComplete={autoComplete || (useMaskedText ? "off" : "new-password")}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      data-lpignore="true"
      data-1p-ignore="true"
      data-bwignore="true"
      data-form-type="other"
      onCopy={(e) => {
        if (!revealed) e.preventDefault();
        if (typeof onCopy === "function") onCopy(e);
      }}
      onCut={(e) => {
        if (!revealed) e.preventDefault();
        if (typeof onCut === "function") onCut(e);
      }}
    />
  );
}
