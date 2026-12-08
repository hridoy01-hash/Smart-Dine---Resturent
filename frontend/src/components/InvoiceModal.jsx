// Admin: the invoice of one order, with a discount (manual amount or coupon code) and Print.
// The discount is saved on the order, so sales numbers and the customer's "My orders" match the invoice.
// Only the invoice paper is printed (see "@media print" in style.css).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { BrandMark } from "./Header.jsx";
import { useSettings } from "../settings.js";

const subtotalOf = (o) => (o.subtotal ?? o.items.reduce((s, i) => s + i.price * i.qty, 0));

export default function InvoiceModal({ order, onClose, onUpdated }) {
  const { businessName } = useSettings();
  const [mode, setMode] = useState(order.discountType || "none"); // none | manual | coupon
  const [amount, setAmount] = useState(order.discountType === "manual" ? String(order.discount) : "");
  const [code, setCode] = useState(order.discountType === "coupon" ? order.couponCode : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const closeRef = useRef(null);

  const subtotal = subtotalOf(order);
  const discount = order.discount || 0;
  const total = order.total;
  const number = order._id.slice(-5).toUpperCase();

  // page scroll lock, Escape closes, focus back afterwards
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && !busyRef.current && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      before?.focus?.();
    };
  }, [onClose]);

  async function save(body, okText) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const updated = await api(`/admin/orders/${order._id}/discount`, "PUT", body);
      onUpdated(updated);
      setMessage(okText);
      return updated;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function applyManual(e) {
    e.preventDefault();
    const n = Number(amount);
    if (!(n > 0)) return setError("Enter a discount greater than 0");
    if (n > subtotal) return setError(`The discount can't be more than ৳ ${subtotal}`);
    save({ mode: "manual", amount: n }, `৳ ${n} discount applied`);
  }

  function applyCoupon(e) {
    e.preventDefault();
    if (!code.trim()) return setError("Enter a coupon code");
    save({ mode: "coupon", code: code.trim() }, `Coupon ${code.trim().toUpperCase()} applied`);
  }

  async function removeDiscount() {
    if (await save({ mode: "none" }, "Discount removed")) {
      setAmount("");
      setCode("");
      setMode("none");
    }
  }

  function print() {
    document.body.classList.add("printing-invoice");
    const done = () => { document.body.classList.remove("printing-invoice"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000); // some browsers don't fire afterprint
  }

  const date = new Date(order.createdAt);

  return createPortal(
    <div className="invoice-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="invoice-modal" role="dialog" aria-modal="true" aria-label={`Invoice for order #${number}`}>
        <div className="invoice-top no-print">
          <h2><Icon name="receipt" size={20} /> Invoice #{number}</h2>
          <button ref={closeRef} className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close invoice"><Icon name="close" size={20} /></button>
        </div>

        <div className="invoice-body">
          {/* ---------- the paper (this part is printed) ---------- */}
          <div className="invoice-paper">
            <span className="inv-watermark" aria-hidden="true">PAID</span>
            <div className="inv-head">
              <div className="inv-brand"><BrandMark /> <strong>{businessName}</strong></div>
              <div className="inv-title">
                <strong>INVOICE</strong>
                <small>#{number}</small>
              </div>
            </div>

            <div className="inv-meta">
              <div><small>Billed to</small><strong>{order.user?.name || "Customer"}</strong>{order.user?.phone && <span>{order.user.phone}</span>}</div>
              <div><small>Table</small><strong>{order.table_no}</strong></div>
              <div><small>Date</small><strong>{date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</strong><span>{date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>
            </div>

            <table className="inv-items">
              <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
              <tbody>
                {order.items.map((it, i) => (
                  <tr key={i}><td>{it.name}</td><td>{it.qty}</td><td>৳ {it.price}</td><td>৳ {it.price * it.qty}</td></tr>
                ))}
              </tbody>
            </table>

            <div className="inv-totals">
              <div><span>Subtotal</span><span>৳ {subtotal}</span></div>
              {discount > 0 && (
                <div className="inv-discount">
                  <span>Discount {order.discountType === "coupon" ? `(coupon ${order.couponCode})` : ""}</span>
                  <span>− ৳ {discount}</span>
                </div>
              )}
              <div className="inv-grand"><span>Total</span><span>৳ {total}</span></div>
            </div>

            <p className="inv-thanks">Thank you for dining with us!</p>
          </div>

          {/* ---------- discount controls (not printed) ---------- */}
          <aside className="invoice-side no-print">
            <h3>Discount</h3>
            <div className="seg" role="tablist">
              {[["none", "None"], ["manual", "Amount"], ["coupon", "Coupon"]].map(([k, label]) => (
                <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? "seg-btn active" : "seg-btn"} onClick={() => { setMode(k); setError(""); setMessage(""); }}>
                  {label}
                </button>
              ))}
            </div>

            {mode === "none" && (
              discount > 0
                ? <button className="btn ghost block" onClick={removeDiscount} disabled={busy}>Remove the current discount</button>
                : <p className="muted small-note">No discount on this order.</p>
            )}

            {mode === "manual" && (
              <form onSubmit={applyManual}>
                <label>Discount amount (৳)
                  <input type="number" min="1" max={subtotal} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Up to ${subtotal}`} autoFocus />
                </label>
                <button className="btn block" disabled={busy}>{busy ? "Saving…" : "Apply discount"}</button>
              </form>
            )}

            {mode === "coupon" && (
              <form onSubmit={applyCoupon}>
                <label>Coupon code
                  <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. WELCOME10" maxLength={20} autoFocus />
                </label>
                <button className="btn block" disabled={busy}>{busy ? "Checking…" : "Apply coupon"}</button>
                <p className="muted small-note">Checked against this customer: expiry, minimum order and usage limits.</p>
              </form>
            )}

            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="ok" role="status">{message}</p>}

            <div className="invoice-sum">
              <div><span>Subtotal</span><span>৳ {subtotal}</span></div>
              <div><span>Discount</span><span>− ৳ {discount}</span></div>
              <div className="grand"><span>To pay</span><strong>৳ {total}</strong></div>
            </div>

            <button className="btn block print-btn" onClick={print} disabled={busy}><Icon name="printer" size={18} /> Print invoice</button>
          </aside>
        </div>
      </div>
    </div>,
    document.body
  );
}
