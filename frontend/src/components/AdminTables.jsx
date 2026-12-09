// Admin › Tables & QR codes
// Every table with its status (available / booked / disabled), who booked it and their open orders,
// its QR code (view, download, print, regenerate), and add / edit / enable / disable / remove / release.
// Bookings show up live (Socket.IO "tables:changed" / "order:changed").

import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useLiveRefresh } from "../socket.js";
import Icon from "./Icon.jsx";
import { TableSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import TableQrModal from "./TableQrModal.jsx";

const STATUS = {
  available: { label: "Available", cls: "active" },
  seated: { label: "Seated", cls: "seated" },
  booked: { label: "Booked", cls: "used" },
  disabled: { label: "Disabled", cls: "paused" },
};

const ORDER_STEP = { placed: "Placed", preparing: "Preparing", ready: "Ready", served: "Served, not completed" };

function ago(d) {
  if (!d) return "";
  const min = Math.round((Date.now() - new Date(d)) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(d).toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function AdminTables() {
  const [tables, setTables] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [qrFor, setQrFor] = useState(null);
  const [editing, setEditing] = useState(null); // { id, number, label }
  const [form, setForm] = useState({ number: "", label: "" });
  const [adding, setAdding] = useState(false);
  const confirm = useConfirm();
  const closeQr = useCallback(() => setQrFor(null), []); // stable, so the pop-up keeps focus during refreshes

  const [loadError, setLoadError] = useState("");
  const load = useCallback(() => api("/admin/tables").then((t) => { setTables(t); setLoadError(""); }).catch((e) => setLoadError(e.message)), []);

  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load, ["tables:changed", "order:changed"]);

  async function run(id, fn, okText) {
    setError("");
    setMessage("");
    setBusyId(id);
    try {
      await fn();
      if (okText) setMessage(okText);
      await load();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function addTable(e) {
    e.preventDefault();
    setAdding(true);
    const ok = await run("new", () => api("/admin/tables", "POST", { number: form.number, label: form.label }), "Table added with its own QR code. Print it from the table card.");
    if (ok) setForm({ number: "", label: "" });
    setAdding(false);
  }

  async function saveEdit(e) {
    e.preventDefault();
    const t = tables.find((x) => x._id === editing.id);
    const renumbered = Number(editing.number) !== t.number;
    const ok = await run(editing.id, () => api(`/admin/tables/${editing.id}`, "PUT", { number: editing.number, label: editing.label }),
      renumbered ? `Saved. The QR code still works, but print it again: the printed card shows the old number.` : "Table saved");
    if (ok) setEditing(null);
  }

  async function toggleActive(t) {
    if (t.active) {
      const ok = await confirm({
        title: `Disable Table ${t.number}?`,
        message: "Its QR code stops working and nobody can order from it until you enable it again.",
        confirmLabel: "Disable table",
        cancelLabel: "Keep it on",
        tone: "neutral",
      });
      if (!ok) return;
    }
    run(t._id, () => api(`/admin/tables/${t._id}`, "PUT", { active: !t.active }), t.active ? `Table ${t.number} disabled` : `Table ${t.number} enabled`);
  }

  async function release(t) {
    const open = t.openOrders.length;
    const ok = await confirm({
      title: `Release Table ${t.number}?`,
      message: open
        ? `${t.bookedBy?.name || "The customer"} still has ${open} open order${open === 1 ? "" : "s"} at this table. Releasing frees the table and takes the customer off it (they have to scan again to order); the orders themselves are not changed.`
        : "The table becomes available for the next customer. The current customer is taken off this table and has to scan its QR code again to order.",
      confirmLabel: "Release table",
      cancelLabel: "Keep booked",
      tone: open ? "danger" : "neutral",
    });
    if (ok) run(t._id, () => api(`/admin/tables/${t._id}/release`, "POST"), `Table ${t.number} is available again`);
  }

  async function remove(t) {
    const ok = await confirm({
      title: `Remove Table ${t.number}?`,
      message: "Its QR code stops working for good. Past orders keep their table number.",
      confirmLabel: "Remove table",
      cancelLabel: "Keep table",
    });
    if (ok) run(t._id, () => api(`/admin/tables/${t._id}`, "DELETE"), `Table ${t.number} removed`);
  }

  const list = tables || [];
  const count = (s) => list.filter((t) => t.status === s).length;
  const suspicious = list.filter((t) => t.failedScans > 0);

  return (
    <>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">Tables</div><div className="stat-value">{tables ? list.length : "·"}</div><div className="stat-note">{count("disabled")} disabled</div></div>
        <div className="stat-card"><div className="stat-label">Available</div><div className="stat-value good">{tables ? count("available") + count("seated") : "·"}</div><div className="stat-note">{count("seated") > 0 ? `${count("seated")} with someone seated` : "ready for customers"}</div></div>
        <div className="stat-card"><div className="stat-label">Booked</div><div className="stat-value warn">{tables ? count("booked") : "·"}</div><div className="stat-note">freed when the order is completed</div></div>
      </div>

      {suspicious.length > 0 && (
        <div className="security-alert" role="alert">
          <Icon name="alert" size={20} />
          <div>
            <strong>Invalid QR scans</strong>
            <p>
              {suspicious.map((t) => `Table ${t.number}: ${t.failedScans} (last ${ago(t.lastFailedAt)})`).join(" · ")}.
              {" "}Someone used an old or fake link. If it keeps happening, regenerate that table’s QR code.
            </p>
          </div>
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {loadError && !tables && (
        <div className="error load-error">
          <span>{loadError}</span>
          <button className="btn small" onClick={load}>Try again</button>
        </div>
      )}
      {loadError && tables && <p className="stale-note" role="status"><Icon name="alert" size={14} /> Connection problem. Showing the last update, retrying…</p>}
      {message && <p className="ok" role="status">{message}</p>}

      <form className="panel table-add" onSubmit={addTable}>
        <h2>Add a table</h2>
        <div className="table-add-row">
          <label>Table number
            <input type="number" min="1" max="9999" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} placeholder="Next free number" />
          </label>
          <label>Name (optional)
            <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Window seat" maxLength={40} />
          </label>
          <button className="btn" disabled={adding}><Icon name="plus" size={16} /> {adding ? "Adding…" : "Add table"}</button>
        </div>
        <p className="muted small-note">A secret QR code is made automatically for every new table.</p>
      </form>

      {tables === null && !error && !loadError && <TableSkeleton rows={4} />}
      {tables && list.length === 0 && <div className="empty-box"><p>No tables yet. Add your first table above.</p></div>}

      <div className="tables-grid">
        {list.map((t) => {
          const st = STATUS[t.status];
          const busy = busyId === t._id;
          const isEditing = editing?.id === t._id;
          return (
            <article key={t._id} className={`table-card ${t.status}`}>
              <div className="table-card-top">
                <div className="table-num"><small>Table</small><strong>{t.number}</strong></div>
                <div className="table-card-title">
                  <strong>{t.label || `Table ${t.number}`}</strong>
                  <span className={`status-pill ${st.cls}`}>{st.label}</span>
                </div>
                <button className="icon-btn qr-open" onClick={() => setQrFor(t)} aria-label={`QR code of table ${t.number}`} title="QR code"><Icon name="image" size={20} /></button>
              </div>

              {isEditing ? (
                <form className="table-edit" onSubmit={saveEdit}>
                  <label>Number<input type="number" min="1" max="9999" value={editing.number} onChange={(e) => setEditing({ ...editing, number: e.target.value })} required /></label>
                  <label>Name<input value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} maxLength={40} /></label>
                  <div className="table-edit-actions">
                    <button className="btn small" disabled={busy}>Save</button>
                    <button type="button" className="btn ghost small" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
              ) : t.status === "booked" ? (
                <div className="booking">
                  <div className="booking-who">
                    <Icon name="user" size={16} />
                    <span><strong>{t.bookedBy?.name || "Customer"}</strong>{t.bookedBy?.phone && <small> · {t.bookedBy.phone}</small>}</span>
                    <small className="muted">since {ago(t.bookedAt)}</small>
                  </div>
                  {t.openOrders.length > 0 ? (
                    <ul className="booking-orders">
                      {t.openOrders.map((o) => (
                        <li key={o._id}><span>#{o._id.slice(-5).toUpperCase()} · {ORDER_STEP[o.status] || o.status}</span><strong>৳ {o.total}</strong></li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted small-note">No open orders (completed or cancelled). You can release this table.</p>
                  )}
                </div>
              ) : t.status === "seated" ? (
                <div className="booking seated">
                  <div className="booking-who">
                    <Icon name="user" size={16} />
                    <span><strong>{t.seatedBy?.name || "A customer"}</strong>{t.seatedBy?.phone && <small> · {t.seatedBy.phone}</small>}</span>
                    <small className="muted">active {ago(t.seatedAt)}</small>
                  </div>
                  <p className="muted small-note">Scanned the QR and is looking at the menu. Not booked yet: the table is booked when they place an order.</p>
                </div>
              ) : (
                <p className="muted table-idle">{t.status === "disabled" ? "QR code switched off. Nobody can order here." : "Free. It is booked automatically when a customer orders here."}</p>
              )}

              <p className="table-scans muted">
                Scanned {t.scans || 0} time{t.scans === 1 ? "" : "s"}{t.lastScanAt ? ` · last ${ago(t.lastScanAt)}` : ""}
                {t.failedScans > 0 && <span className="scan-warn"> · {t.failedScans} invalid</span>}
              </p>

              {!isEditing && (
                <div className="table-actions">
                  {t.status === "booked" && <button className="btn small" disabled={busy} onClick={() => release(t)}>Release table</button>}
                  <button className="btn ghost small" disabled={busy} onClick={() => setQrFor(t)}>QR code</button>
                  <button className="btn ghost small" disabled={busy} onClick={() => setEditing({ id: t._id, number: t.number, label: t.label || "" })}>Edit</button>
                  <button className="btn ghost small" disabled={busy || t.status === "booked"} onClick={() => toggleActive(t)} title={t.status === "booked" ? "Release the table first" : ""}>{t.active ? "Disable" : "Enable"}</button>
                  <button className="btn ghost small danger-text" disabled={busy || t.status === "booked"} onClick={() => remove(t)} title={t.status === "booked" ? "Release the table first" : ""} aria-label={`Remove table ${t.number}`}><Icon name="trash" size={16} /></button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {qrFor && <TableQrModal table={qrFor} onClose={closeQr} onChanged={load} />}
    </>
  );
}
