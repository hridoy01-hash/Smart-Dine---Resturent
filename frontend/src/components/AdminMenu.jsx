// Admin: add, edit, remove dishes and change availability.

import { useState, useEffect } from "react";
import { api } from "../api.js";
import { percentOff } from "../pricing.js";
import FoodPhoto from "./FoodPhoto.jsx";
import { TableSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import AdminCategories from "./AdminCategories.jsx";

const AVAILABILITY = [
  { value: "available", label: "Available" },
  { value: "late", label: "Late" },
  { value: "not_available", label: "Not available" },
];

const EMPTY = { name: "", description: "", price: "", comparePrice: "", category: "", image: "", availability: "available" };

export default function AdminMenu() {
  const [items, setItems] = useState(null); // null = loading
  const [categories, setCategories] = useState(null); // null = loading
  const confirm = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null); // null = we are adding a NEW dish
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = () => api("/menu").then(setItems).catch((e) => setError(e.message));
  const loadCategories = () => api("/categories").then(setCategories).catch((e) => { setCategories([]); setError(e.message); });
  useEffect(() => { load(); loadCategories(); }, []);

  const categoryNames = (categories || []).map((c) => c.name);

  // New dish form: pick the first category once they load (or if the chosen one was removed)
  useEffect(() => {
    if (editingId || !categories) return;
    if (!categoryNames.includes(form.category)) setForm((f) => ({ ...f, category: categoryNames[0] || "" }));
  }, [categories]); // eslint-disable-line react-hooks/exhaustive-deps

  // after a rename, dish names in the table change too
  const reloadAll = () => Promise.all([loadCategories(), load()]);

  // handy: update("name") gives a function for the Name input
  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  // Save button (add OR update)
  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (form.comparePrice !== "" && Number(form.comparePrice) > 0 && !(Number(form.comparePrice) > Number(form.price))) {
      return setError("Compare price must be higher than the sale price (or leave it empty)");
    }
    try {
      if (editingId) {
        await api(`/admin/menu/${editingId}`, "PUT", form);
        setMessage("Dish updated");
      } else {
        await api("/admin/menu", "POST", form);
        setMessage("Dish added");
      }
      cancelEdit();
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  // Edit button: copy the dish into the form
  function startEdit(item) {
    setEditingId(item._id);
    setForm({
      name: item.name,
      description: item.description || "",
      price: item.price,
      comparePrice: item.comparePrice || "",
      category: item.category || categoryNames[0] || "",
      image: item.image || "",
      availability: item.availability || "available",
    });
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({ ...EMPTY, category: categoryNames[0] || "" });
  }

  // Availability drop-down: saves right away
  async function changeAvailability(item, value) {
    setError("");
    try {
      await api(`/admin/menu/${item._id}`, "PUT", { availability: value });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(item) {
    const ok = await confirm({
      title: `Remove ${item.name}?`,
      message: "The dish disappears from the menu right away. Old orders keep their copy of it.",
      confirmLabel: "Remove dish",
      cancelLabel: "Keep it",
      icon: "trash",
    });
    if (!ok) return;
    setError("");
    try {
      await api(`/admin/menu/${item._id}`, "DELETE");
      setMessage("Dish removed");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <AdminCategories categories={categories} items={items} onChange={reloadAll} />

      <section className="panel">
        <h2>{editingId ? "Edit dish" : "Add a new dish"}</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <label>Name
              <input value={form.name} onChange={update("name")} required />
            </label>
            <label>Sale price (৳)
              <input type="number" min="1" step="any" value={form.price} onChange={update("price")} required />
            </label>
            <label>Compare price (৳) <small className="muted">optional</small>
              <input type="number" min="0" step="any" value={form.comparePrice} onChange={update("comparePrice")} placeholder="Original price, e.g. 350" />
              <small className={`field-hint${form.comparePrice !== "" && Number(form.comparePrice) > 0 && !percentOff(form.price, form.comparePrice) ? " bad" : ""}`}>
                {percentOff(form.price, form.comparePrice)
                  ? `Customers see ৳ ${form.comparePrice} struck through · ${percentOff(form.price, form.comparePrice)}% off`
                  : form.comparePrice !== "" && Number(form.comparePrice) > 0
                    ? "Must be higher than the sale price"
                    : "Shown struck through next to the sale price"}
              </small>
            </label>
            <label>Category
              <select value={form.category} onChange={update("category")} required>
                {categoryNames.length === 0 && <option value="">Add a category first</option>}
                {/* an old dish whose category no longer exists still shows it until changed */}
                {form.category && !categoryNames.includes(form.category) && <option value={form.category}>{form.category} (removed)</option>}
                {categoryNames.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label>Image link (URL)
              <input type="url" value={form.image} onChange={update("image")} placeholder="https://example.com/pizza.jpg" />
            </label>
            <label>Availability
              <select value={form.availability} onChange={update("availability")}>
                {AVAILABILITY.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </label>
          </div>
          <label>Description
            <input value={form.description} onChange={update("description")} />
          </label>
          {form.image && <FoodPhoto image={form.image} name="Preview" className="preview" />}

          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}

          <div className="form-actions">
            <button className="btn">{editingId ? "Save changes" : "Add dish"}</button>
            {editingId && <button type="button" className="btn ghost" onClick={cancelEdit}>Cancel</button>}
          </div>
        </form>
      </section>

      {items === null && <TableSkeleton rows={6} cols={5} />}
      {items && items.length === 0 && <div className="empty-box"><p>No dishes yet. Add your first dish above.</p></div>}
      {items && items.length > 0 && <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Dish</th><th>Category</th><th>Price</th><th>Availability</th><th></th></tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item._id}>
                <td><span className="item-line"><FoodPhoto image={item.image} emoji={item.emoji} name={item.name} className="tiny" /> {item.name}</span></td>
                <td>{item.category}</td>
                <td>
                  <span className="price-stack">
                    <strong>৳ {item.price}</strong>
                    {percentOff(item.price, item.comparePrice) && <s className="compare-price">৳ {item.comparePrice}</s>}
                  </span>
                </td>
                <td>
                  <select value={item.availability || "available"} onChange={(e) => changeAvailability(item, e.target.value)}>
                    {AVAILABILITY.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </td>
                <td>
                  <div className="row-actions">
                    <button className="btn ghost small" onClick={() => startEdit(item)}>Edit</button>
                    <button className="btn danger small" onClick={() => handleDelete(item)}>Remove</button>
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
