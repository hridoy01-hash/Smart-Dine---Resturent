// Admin: add, rename and remove menu categories.
// Customers see these as the filter pills on the menu page.

import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";

export default function AdminCategories({ categories, items, onChange }) {
  const confirm = useConfirm();
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [moving, setMoving] = useState(null); // category being removed that still has dishes

  const dishCount = (cat) => (items || []).filter((i) => i.category === cat.name).length;

  async function run(action, okText) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await action();
      setMessage(okText);
      await onChange();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    if (await run(() => api("/admin/categories", "POST", { name: clean }), `"${clean}" added`)) setName("");
  }

  function startEdit(cat) {
    setEditingId(cat._id);
    setEditName(cat.name);
    setError("");
    setMessage("");
  }

  async function saveEdit(e, cat) {
    e.preventDefault();
    const clean = editName.trim();
    if (!clean || clean === cat.name) return setEditingId(null);
    if (await run(() => api(`/admin/categories/${cat._id}`, "PUT", { name: clean }), `Renamed to "${clean}"`)) setEditingId(null);
  }

  async function handleDelete(cat) {
    const used = dishCount(cat);
    if (used > 0) {
      setError("");
      setMessage("");
      if (categories.length < 2) {
        setError(`"${cat.name}" has ${used} dish${used > 1 ? "es" : ""}. Add another category to move ${used > 1 ? "them" : "it"} to first.`);
        return;
      }
      setMoving(cat); // ask where the dishes should go
      return;
    }
    const ok = await confirm({
      title: `Remove "${cat.name}"?`,
      message: "Customers will no longer see this category on the menu.",
      confirmLabel: "Remove category",
      cancelLabel: "Keep it",
      icon: "trash",
    });
    if (ok) run(() => api(`/admin/categories/${cat._id}`, "DELETE"), `"${cat.name}" removed`);
  }

  // Move the dishes to another category, then remove this one
  async function moveAndDelete(cat, target) {
    const used = dishCount(cat);
    const ok = await run(
      () => api(`/admin/categories/${cat._id}?moveTo=${encodeURIComponent(target._id)}`, "DELETE"),
      `"${cat.name}" removed. ${used} dish${used > 1 ? "es" : ""} moved to "${target.name}".`
    );
    if (ok) setMoving(null);
  }

  return (
    <section className="panel cat-panel">
      <div className="cat-head">
        <div>
          <h2>Categories</h2>
          <p className="muted">Shown to customers as filters on the menu, in this order.</p>
        </div>
        <form className="cat-add" onSubmit={handleAdd}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category, e.g. Desserts" maxLength={30} aria-label="New category name" />
          <button className="btn" disabled={busy || !name.trim()}><Icon name="plus" size={16} strokeWidth={2.4} /> Add</button>
        </form>
      </div>

      {categories === null ? (
        <p className="muted">Loading categories…</p>
      ) : categories.length === 0 ? (
        <p className="muted">No categories yet. Add one above.</p>
      ) : (
        <ul className="cat-list">
          {categories.map((cat) => (
            <li key={cat._id} className="cat-chip">
              {editingId === cat._id ? (
                <form className="cat-edit" onSubmit={(e) => saveEdit(e, cat)}>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={30}
                    autoFocus
                    aria-label={`New name for ${cat.name}`}
                    onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                  />
                  <button className="cat-icon ok" disabled={busy} aria-label="Save name"><Icon name="check" size={15} strokeWidth={2.4} /></button>
                  <button type="button" className="cat-icon" onClick={() => setEditingId(null)} aria-label="Cancel"><Icon name="close" size={15} /></button>
                </form>
              ) : (
                <>
                  <span className="cat-name">{cat.name}</span>
                  <span className="cat-count" title="Dishes in this category">{dishCount(cat)}</span>
                  <button className="cat-icon" onClick={() => startEdit(cat)} aria-label={`Rename ${cat.name}`}><Icon name="edit" size={15} /></button>
                  <button className="cat-icon danger" onClick={() => handleDelete(cat)} disabled={busy} aria-label={`Remove ${cat.name}`}><Icon name="trash" size={15} /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && !moving && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}

      {moving && (
        <MoveDishesDialog
          category={moving}
          dishes={dishCount(moving)}
          options={categories.filter((c) => c._id !== moving._id)}
          busy={busy}
          error={error}
          onCancel={() => { setMoving(null); setError(""); }}
          onConfirm={(target) => moveAndDelete(moving, target)}
        />
      )}
    </section>
  );
}

// Pop-up: "N dishes are in X. Move them to [ ... ] and remove X"
function MoveDishesDialog({ category, dishes, options, busy, error, onCancel, onConfirm }) {
  const [targetId, setTargetId] = useState(options[0]?._id || "");
  const target = options.find((c) => c._id === targetId);
  const cancelRef = useRef(null);
  const escRef = useRef(null);
  escRef.current = () => !busy && onCancel(); // always the latest values

  // focus, page scroll lock and Escape: set up once while the pop-up is open
  useEffect(() => {
    const before = document.activeElement;
    cancelRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && escRef.current();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      before?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal neutral move-modal" role="dialog" aria-modal="true" aria-labelledby="move-title">
        <div className="modal-icon"><Icon name="alert" size={26} /></div>
        <h2 id="move-title">Remove "{category.name}"?</h2>
        <p>
          {dishes} dish{dishes > 1 ? "es are" : " is"} in this category. Choose where {dishes > 1 ? "they" : "it"} should go,
          so customers can still order {dishes > 1 ? "them" : "it"}.
        </p>
        <label className="move-label">Move dishes to
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)} disabled={busy}>
            {options.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button ref={cancelRef} className="btn ghost" onClick={onCancel} disabled={busy}>Keep it</button>
          <button className="btn solid-danger" onClick={() => target && onConfirm(target)} disabled={busy || !target}>
            {busy ? "Moving…" : "Move & remove"}
          </button>
        </div>
      </div>
    </div>
  );
}
