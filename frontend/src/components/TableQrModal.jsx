// Admin: one table's QR code. View, download (PNG card), print, copy the link, or regenerate it.
// The secret token is fetched only here (GET /admin/tables/:id/qr) and never kept anywhere else.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import { useSettings } from "../settings.js";

const qrLink = (number, token) => `${window.location.origin}/t/${number}/${token}`;

// A printable / downloadable card: business name, "TABLE 5", the QR code and a short hint
async function cardPng({ qr, number, label, businessName }) {
  const img = new Image();
  img.src = qr;
  await img.decode();

  const W = 900, H = 1200;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#1e6b4f";
  g.lineWidth = 10;
  g.strokeRect(30, 30, W - 60, H - 60);

  g.textAlign = "center";
  g.fillStyle = "#1c2430";
  g.font = "600 44px Georgia, serif";
  g.fillText(businessName, W / 2, 130);
  g.fillStyle = "#1e6b4f";
  g.font = "800 110px Arial, sans-serif";
  g.fillText(`TABLE ${number}`, W / 2, 260);
  if (label) {
    g.fillStyle = "#66707d";
    g.font = "500 36px Arial, sans-serif";
    g.fillText(label, W / 2, 315);
  }
  g.drawImage(img, (W - 640) / 2, 350, 640, 640);
  g.fillStyle = "#1c2430";
  g.font = "700 42px Arial, sans-serif";
  g.fillText("Scan to see the menu and order", W / 2, 1070);
  g.fillStyle = "#66707d";
  g.font = "400 30px Arial, sans-serif";
  g.fillText("Your order goes straight to this table", W / 2, 1120);
  return c.toDataURL("image/png");
}

export default function TableQrModal({ table, onClose, onChanged }) {
  const { businessName } = useSettings();
  const confirm = useConfirm();
  const [data, setData] = useState(null); // { number, token, qrVersion, qrCreatedAt }
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(null);
  const busyRef = useRef(false);
  busyRef.current = busy;

  async function load() {
    setError("");
    setQr("");
    try {
      const d = await api(`/admin/tables/${table._id}/qr`);
      setData(d);
      setQr(await QRCode.toDataURL(qrLink(d.number, d.token), { width: 640, margin: 1, errorCorrectionLevel: "M", color: { dark: "#1c2430", light: "#ffffff" } }));
    } catch (err) {
      setData(null);
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, [table._id]); // eslint-disable-line react-hooks/exhaustive-deps

  // scroll lock, Escape closes, focus back afterwards
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // (not while a confirm dialog is open on top)
    const onKey = (e) => e.key === "Escape" && !busyRef.current && !document.querySelector(".modal-backdrop") && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      before?.focus?.();
    };
  }, [onClose]);

  async function download() {
    const png = await cardPng({ qr, number: data.number, label: table.label, businessName });
    const a = document.createElement("a");
    a.href = png;
    a.download = `table-${data.number}-qr.png`;
    a.click();
  }

  function print() {
    document.body.classList.add("printing-qr");
    const done = () => { document.body.classList.remove("printing-qr"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(qrLink(data.number, data.token));
      setMessage("Link copied. Keep it private: anyone with it can order as this table.");
    } catch {
      setError("Couldn’t copy the link on this browser.");
    }
  }

  async function regenerate() {
    const ok = await confirm({
      title: `New QR code for Table ${table.number}?`,
      message: "The old QR code stops working right away, and customers using it must scan the new one. Print and stick the new QR code on the table.",
      confirmLabel: "Make a new QR code",
      cancelLabel: "Keep the current one",
    });
    if (!ok) return;
    setBusy(true);
    setMessage("");
    try {
      await api(`/admin/tables/${table._id}/regenerate`, "POST");
      await load();
      setMessage("New QR code made. The old one no longer works: print this one.");
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="invoice-backdrop qr-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="qr-modal" role="dialog" aria-modal="true" aria-label={`QR code of table ${table.number}`}>
        <div className="invoice-top no-print">
          <h2><Icon name="table" size={20} /> Table {table.number} QR code</h2>
          <button ref={closeRef} className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>

        <div className="qr-body">
          {/* this card is what gets printed */}
          <div className="qr-card">
            <p className="qr-card-brand">{businessName}</p>
            <p className="qr-card-table">TABLE {data?.number ?? table.number}</p>
            {table.label && <p className="qr-card-label">{table.label}</p>}
            <div className="qr-card-code">
              {qr ? <img src={qr} alt={`QR code for table ${table.number}`} /> : <span className="qr-loading">{error ? "—" : "Loading…"}</span>}
            </div>
            <p className="qr-card-hint"><strong>Scan to see the menu and order</strong><br />Your order goes straight to this table</p>
          </div>

          <div className="qr-side no-print">
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="ok" role="status">{message}</p>}
            <button className="btn block" onClick={print} disabled={!qr || busy}><Icon name="printer" size={18} /> Print</button>
            <button className="btn ghost block" onClick={download} disabled={!qr || busy}><Icon name="image" size={18} /> Download PNG</button>
            <button className="btn ghost block" onClick={copyLink} disabled={!data || busy}><Icon name="copy" size={18} /> Copy link</button>
            <hr />
            <button className="btn danger block" onClick={regenerate} disabled={busy}>{busy ? "Working…" : "Regenerate QR code"}</button>
            <p className="muted small-note">
              Regenerate if the QR code was photographed, shared or misused. The old code and every session made from it stop working.
              {data?.qrCreatedAt && <> Current code made {new Date(data.qrCreatedAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })} (version {data.qrVersion}).</>}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
