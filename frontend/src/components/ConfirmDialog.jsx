// A nice "Are you sure?" pop-up that replaces window.confirm().
//
// Usage inside any component:
//   const confirm = useConfirm();
//   if (!(await confirm({ title: "Cancel order?", message: "...", confirmLabel: "Yes, cancel" }))) return;

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";

const ConfirmContext = createContext(null);

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null); // { title, message, confirmLabel, cancelLabel, tone, resolve }
  const [closing, setClosing] = useState(false);

  const confirm = useCallback(
    (options) => new Promise((resolve) => setDialog({ tone: "danger", ...options, resolve })),
    []
  );

  const close = useCallback((answer) => {
    setClosing(true);
    setTimeout(() => {
      setDialog((d) => { d?.resolve(answer); return null; });
      setClosing(false);
    }, 160); // let the closing animation play
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && <Modal dialog={dialog} closing={closing} onClose={close} />}
    </ConfirmContext.Provider>
  );
}

function Modal({ dialog, closing, onClose }) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    const before = document.activeElement;
    cancelRef.current?.focus(); // the safe choice gets the focus
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKey(e) {
      if (e.key === "Escape") onClose(false);
      if (e.key === "Tab") {
        // keep the keyboard focus inside the pop-up
        const order = [cancelRef.current, confirmRef.current];
        const i = order.indexOf(document.activeElement);
        e.preventDefault();
        order[(i + (e.shiftKey ? order.length - 1 : 1)) % order.length]?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      before?.focus?.();
    };
  }, [onClose]);

  const tone = dialog.tone;

  return (
    <div className={`modal-backdrop ${closing ? "closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div className={`modal ${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-text">
        <div className="modal-icon"><Icon name={dialog.icon || (tone === "danger" ? "alert" : "settings")} size={26} /></div>
        <h2 id="modal-title">{dialog.title}</h2>
        {dialog.message && <p id="modal-text">{dialog.message}</p>}
        <div className="modal-actions">
          <button ref={cancelRef} className="btn ghost" onClick={() => onClose(false)}>{dialog.cancelLabel || "Keep it"}</button>
          <button ref={confirmRef} className={`btn ${tone === "danger" ? "solid-danger" : ""}`} onClick={() => onClose(true)}>
            {dialog.confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
