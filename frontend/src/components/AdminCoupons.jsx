// Admin › Coupons & discounts
//   - totals of every discount given (coupons + manual invoice discounts)
//   - make / edit / pause / delete coupon codes, for every customer or chosen customers
//   - the latest discounted orders
// Manual discounts are given on an order's invoice (Orders › Invoice).

import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { TableSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import { couponTerms, couponValue, formatDate } from "../coupons.js";

const EMPTY = {
  code: "", title: "", type: "percent", value: "", minOrder: "", maxDiscount: "",
  expiresAt: "", usageLimit: "", perCustomer: "1", audience: "all", customers: [], active: true,
};

// no 0/O or 1/I, so codes are easy to read out loud
function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

const toDateInput = (d) => {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

function statusOf(c) {
  if (!c.active) return { key: "paused", label: "Paused" };
  if (c.expiresAt && new Date(c.expiresAt) < new Date()) return { key: "expired", label: "Expired" };
  if (c.usageLimit > 0 && c.used >= c.usageLimit) return { key: "used", label: "Used up" };
  return { key: "active", label: "Active" };
}

export default function AdminCoupons() {
  const confirm = useConfirm();
  const [data, setData] = useState(null); // { coupons, stats, recent }
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = () => api("/admin/coupons").then(setData).catch((e) => { setError(e.message); setData({ coupons: [], stats: {}, recent: [] }); });
  useEffect(() => {
    load();
    api("/admin/customers").then(setCustomers).catch(() => setCustomers([]));
  }, []);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // customer picker
  const chosen = form.customers.map((id) => customers.find((c) => c._id === id) || { _id: id, name: "Customer", phone: "" });
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => !form.customers.includes(c._id) && (c.name.toLowerCase().includes(q) || (c.phone || "").includes(q)))
      .slice(0, 6);
  }, [search, customers, form.customers]);

  const addCustomer = (id) => { setForm((f) => ({ ...f, customers: [...f.customers, id] })); setSearch(""); };
  const removeCustomer = (id) => setForm((f) => ({ ...f, customers: f.customers.filter((x) => x !== id) }));

  function startEdit(c) {
    setEditingId(c._id);
    setForm({
      code: c.code, title: c.title || "", type: c.type, value: String(c.value),
      minOrder: c.minOrder ? String(c.minOrder) : "", maxDiscount: c.maxDiscount ? String(c.maxDiscount) : "",
      expiresAt: toDateInput(c.expiresAt), usageLimit: c.usageLimit ? String(c.usageLimit) : "",
      perCustomer: String(c.perCustomer ?? 1), audience: c.audience,
      customers: (c.customers || []).map((u) => (typeof u === "string" ? u : u._id)), active: c.active,
    });
    setError("");
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY);
    setSearch("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (form.audience === "selected" && form.customers.length === 0) return setError("Choose at least one customer");
    setBusy(true);
    try {
      const body = {
        ...form,
        code: form.code.trim().toUpperCase(),
        // the coupon works until the END of the chosen day (your local time)
        expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null,
      };
      if (editingId) await api(`/admin/coupons/${editingId}`, "PUT", body);
      else await api("/admin/coupons", "POST", body);
      setMessage(editingId ? `Coupon ${body.code} updated` : `Coupon ${body.code} created`);
      resetForm();
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(c) {
    setError("");
    try {
      await api(`/admin/coupons/${c._id}`, "PUT", { active: !c.active });
      setMessage(`${c.code} ${c.active ? "paused" : "turned on"}`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(c) {
    const ok = await confirm({
      title: `Delete coupon ${c.code}?`,
      message: c.used > 0
        ? `It was used on ${c.used} order${c.used > 1 ? "s" : ""}. Those orders keep their discount, but nobody can use the code any more.`
        : "Nobody will be able to use this code any more.",
      confirmLabel: "Delete coupon",
      cancelLabel: "Keep it",
      icon: "trash",
    });
    if (!ok) return;
    setError("");
    try {
      await api(`/admin/coupons/${c._id}`, "DELETE");
      if (editingId === c._id) resetForm();
      setMessage(`Coupon ${c.code} deleted`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function copyCode(code) {
    try { await navigator.clipboard.writeText(code); setMessage(`${code} copied`); } catch { /* ignore */ }
  }

  const stats = data?.stats || {};
  const activeCount = (data?.coupons || []).filter((c) => statusOf(c).key === "active").length;
  const preview = form.value ? couponValue({ ...form, value: Number(form.value), maxDiscount: Number(form.maxDiscount) || 0 }) : "—";

  return (
    <>
      {/* ---------- totals ---------- */}
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Total discount given</div>
          <div className="stat-value">৳ {(stats.totalDiscount || 0).toLocaleString()}</div>
          <div className="stat-note">on {stats.discountedOrders || 0} order{stats.discountedOrders === 1 ? "" : "s"}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Through coupons</div>
          <div className="stat-value">৳ {(stats.couponDiscount || 0).toLocaleString()}</div>
          <div className="stat-note">{activeCount} active coupon{activeCount === 1 ? "" : "s"}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Manual (on invoices)</div>
          <div className="stat-value">৳ {(stats.manualDiscount || 0).toLocaleString()}</div>
          <div className="stat-note">Orders › Invoice</div>
        </div>
      </div>

      {/* ---------- create / edit ---------- */}
      <section className="panel">
        <div className="panel-head">
          <span className="panel-icon gold"><Icon name="ticket" size={20} /></span>
          <div>
            <h2>{editingId ? `Edit coupon ${form.code}` : "Create a coupon"}</h2>
            <p className="muted">Customers enter the code in their order before placing it. Their available coupons also show on their home page.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <label>Code
              <div className="code-field">
                <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/\s/g, "") }))} placeholder="e.g. WELCOME10" maxLength={20} required />
                <button type="button" className="btn ghost small" onClick={() => setForm((f) => ({ ...f, code: randomCode() }))}>Generate</button>
              </div>
            </label>
            <label>Title (customers see this)
              <input value={form.title} onChange={set("title")} placeholder="e.g. Weekend treat" maxLength={60} />
            </label>
            <label>Discount type
              <select value={form.type} onChange={set("type")}>
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed amount (৳)</option>
              </select>
            </label>
            <label>{form.type === "percent" ? "Percent off" : "Amount off (৳)"}
              <input type="number" min="1" max={form.type === "percent" ? 100 : undefined} step="any" value={form.value} onChange={set("value")} required />
            </label>
            {form.type === "percent" && (
              <label>Max discount (৳)
                <input type="number" min="0" step="any" value={form.maxDiscount} onChange={set("maxDiscount")} placeholder="No limit" />
              </label>
            )}
            <label>Minimum order (৳)
              <input type="number" min="0" step="any" value={form.minOrder} onChange={set("minOrder")} placeholder="None" />
            </label>
            <label>Valid until
              <input type="date" value={form.expiresAt} onChange={set("expiresAt")} min={editingId ? undefined : toDateInput(new Date())} />
            </label>
            <label>Total uses (everyone)
              <input type="number" min="0" value={form.usageLimit} onChange={set("usageLimit")} placeholder="Unlimited" />
            </label>
            <label>Uses per customer
              <input type="number" min="0" value={form.perCustomer} onChange={set("perCustomer")} placeholder="Unlimited" />
            </label>
          </div>

          <fieldset className="audience">
            <legend>Who can use it</legend>
            <div className="seg">
              <button type="button" className={form.audience === "all" ? "seg-btn active" : "seg-btn"} onClick={() => setForm((f) => ({ ...f, audience: "all" }))}>
                <Icon name="users" size={16} /> Every customer
              </button>
              <button type="button" className={form.audience === "selected" ? "seg-btn active" : "seg-btn"} onClick={() => setForm((f) => ({ ...f, audience: "selected" }))}>
                <Icon name="user" size={16} /> Specific customers
              </button>
            </div>

            {form.audience === "selected" && (
              <div className="picker">
                {chosen.length > 0 && (
                  <ul className="picked">
                    {chosen.map((c) => (
                      <li key={c._id}>
                        <span>{c.name}{c.phone && <small> · {c.phone}</small>}</span>
                        <button type="button" onClick={() => removeCustomer(c._id)} aria-label={`Remove ${c.name}`}><Icon name="close" size={14} /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="picker-search">
                  <Icon name="search" size={17} />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customers by name or phone" aria-label="Search customers" />
                </div>
                {matches.length > 0 && (
                  <ul className="picker-results">
                    {matches.map((c) => (
                      <li key={c._id}>
                        <button type="button" onClick={() => addCustomer(c._id)}>
                          <span><strong>{c.name}</strong> <small className="muted">{c.phone}</small></span>
                          <Icon name="plus" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {search.trim() && matches.length === 0 && <p className="muted small-note">No customers match “{search.trim()}”.</p>}
              </div>
            )}
          </fieldset>

          <label className="check-line">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Active (customers can use it now)
          </label>

          <div className="coupon-preview">
            <Icon name="ticket" size={18} />
            <span><strong>{form.code || "CODE"}</strong> · {preview} · {couponTerms({ minOrder: Number(form.minOrder) || 0, expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59` : null })}</span>
          </div>

          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}

          <div className="form-actions">
            <button className="btn" disabled={busy}>{busy ? "Saving…" : editingId ? "Save changes" : "Create coupon"}</button>
            {editingId && <button type="button" className="btn ghost" onClick={resetForm}>Cancel</button>}
          </div>
        </form>
      </section>

      {/* ---------- coupon list ---------- */}
      <h2 className="sub-title">Coupons</h2>
      {data === null && <TableSkeleton rows={4} cols={6} />}
      {data && data.coupons.length === 0 && <div className="empty-box"><p>No coupons yet. Create your first one above.</p></div>}
      {data && data.coupons.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Code</th><th>Discount</th><th>For</th><th>Used</th><th>Valid until</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {data.coupons.map((c) => {
                const st = statusOf(c);
                return (
                  <tr key={c._id}>
                    <td>
                      <button className="code-chip" onClick={() => copyCode(c.code)} title="Copy code"><code>{c.code}</code><Icon name="copy" size={13} /></button>
                      {c.title && <div className="muted small-note">{c.title}</div>}
                    </td>
                    <td>
                      {couponValue(c)}
                      {c.minOrder > 0 && <div className="muted small-note">Min. ৳ {c.minOrder}</div>}
                    </td>
                    <td>
                      {c.audience === "all"
                        ? "Everyone"
                        : <span title={(c.customers || []).map((u) => u.name).join(", ")}>{(c.customers || []).length} customer{(c.customers || []).length === 1 ? "" : "s"}</span>}
                    </td>
                    <td>
                      {c.used}{c.usageLimit > 0 ? ` / ${c.usageLimit}` : ""}
                      {c.discountGiven > 0 && <div className="muted small-note">৳ {c.discountGiven} off</div>}
                    </td>
                    <td>{c.expiresAt ? formatDate(c.expiresAt) : "No expiry"}</td>
                    <td><span className={`status-pill ${st.key}`}>{st.label}</span></td>
                    <td>
                      <div className="row-actions">
                        <button className="btn ghost small" onClick={() => toggleActive(c)}>{c.active ? "Pause" : "Turn on"}</button>
                        <button className="btn ghost small" onClick={() => startEdit(c)}>Edit</button>
                        <button className="btn danger small" onClick={() => handleDelete(c)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ---------- latest discounts ---------- */}
      {data && data.recent.length > 0 && (
        <>
          <h2 className="sub-title">Latest discounts</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Order</th><th>Customer</th><th>Type</th><th>Subtotal</th><th>Discount</th><th>Paid</th></tr></thead>
              <tbody>
                {data.recent.map((o) => (
                  <tr key={o._id}>
                    <td>#{o._id.slice(-5).toUpperCase()}<div className="muted small-note">Table {o.table_no} · {formatDate(o.createdAt)}</div></td>
                    <td>{o.user?.name || "Customer"}<div className="muted small-note">{o.user?.phone}</div></td>
                    <td>
                      {o.discountType === "coupon" ? <code className="code-inline">{o.couponCode}</code> : "Manual"}
                      <div className="muted small-note">by {o.discountBy === "admin" ? "admin" : "customer"}</div>
                    </td>
                    <td>৳ {o.subtotal ?? o.total + o.discount}</td>
                    <td className="discount-cell">− ৳ {o.discount}</td>
                    <td><strong>৳ {o.total}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
