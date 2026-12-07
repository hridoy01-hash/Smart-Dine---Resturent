// Admin: see, add, edit and remove staff.

import { useState, useEffect } from "react";
import { api } from "../api.js";
import Avatar from "./Avatar.jsx";
import { TableSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";

const EMPTY = { name: "", phone: "", password: "" };

export default function AdminStaff() {
  const [staff, setStaff] = useState(null); // null = loading
  const confirm = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null); // null = we are adding NEW staff
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = () => api("/admin/staff").then(setStaff).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      if (editingId) {
        await api(`/admin/staff/${editingId}`, "PUT", form);
        setMessage("Staff updated");
      } else {
        await api("/admin/staff", "POST", form);
        setMessage("Staff added");
      }
      cancelEdit();
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function startEdit(person) {
    setEditingId(person._id);
    setForm({ name: person.name, phone: person.phone, password: "" }); // password stays empty
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(EMPTY);
  }

  async function handleRemove(person) {
    const ok = await confirm({
      title: `Remove ${person.name}?`,
      message: "They will be logged out and won’t be able to log in any more.",
      confirmLabel: "Remove staff",
      cancelLabel: "Keep",
      icon: "trash",
    });
    if (!ok) return;
    setError("");
    try {
      await api(`/admin/staff/${person._id}`, "DELETE");
      setMessage("Staff removed");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <section className="panel">
        <h2>{editingId ? "Edit staff" : "Add a staff member"}</h2>
        <p className="muted hint-line">
          Staff log in at <strong>/staff/login</strong>. They can see table numbers, customer names and
          ordered items, and update the order step. They cannot see phone numbers or prices.
        </p>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <label>Full name
              <input value={form.name} onChange={update("name")} required />
            </label>
            <label>Phone number (their login)
              <input type="tel" value={form.phone} onChange={update("phone")} required />
            </label>
            <label>{editingId ? "New password" : "Password"}
              <input
                type="password"
                value={form.password}
                onChange={update("password")}
                minLength={6}
                required={!editingId}
                placeholder={editingId ? "Leave empty to keep the same" : ""}
              />
            </label>
          </div>

          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}

          <div className="form-actions">
            <button className="btn">{editingId ? "Save changes" : "Add staff"}</button>
            {editingId && <button type="button" className="btn ghost" onClick={cancelEdit}>Cancel</button>}
          </div>
        </form>
      </section>

      {staff === null && <TableSkeleton rows={3} cols={4} />}
      {staff && <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Phone</th><th>Added on</th><th></th></tr>
          </thead>
          <tbody>
            {staff.length === 0 && (
              <tr><td colSpan="4" className="muted">No staff yet. Add your first staff member above.</td></tr>
            )}
            {staff.map((person) => (
              <tr key={person._id}>
                <td><span className="item-line"><Avatar user={person} size={30} /> {person.name}</span></td>
                <td>{person.phone}</td>
                <td>{new Date(person.createdAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</td>
                <td>
                  <div className="row-actions">
                    <button className="btn ghost small" onClick={() => startEdit(person)}>Edit</button>
                    <button className="btn danger small" onClick={() => handleRemove(person)}>Remove</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </>
  );
}
