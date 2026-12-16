import React from "react";
import { useStore } from "../context/StoreContext";

export default function ToastMessage() {
  const { toast, hideToast } = useStore();

  return (
    <div id="oceanfreshToast" className={`toast-msg${toast.visible ? " show" : ""}`}>
      <span>{toast.msg}</span>
      {toast.actionLabel && typeof toast.onAction === "function" && (
        <button
          type="button"
          className="toast-cart-link"
          onClick={() => {
            hideToast();
            toast.onAction();
          }}
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
}
