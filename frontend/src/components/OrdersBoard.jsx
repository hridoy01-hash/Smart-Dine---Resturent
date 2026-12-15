// The order list. Used by the admin AND by staff.
// The backend decides what each person may see:
//   admin = phone number, prices, total and ratings are included
//   staff = they are NOT sent, so we simply don't show them
//
// canCancel, canInvoice and canAssign are true only on the admin page (staff can never cancel or see prices).
// Even the admin can't cancel once the order is served.
//
// New orders wait for the admin: the admin approves an order by assigning it to ONE staff member.
// A staff member only ever receives the orders assigned to them (the server filters them).
//
// Orders come one page at a time from the server (GET /manage/orders?page=&limit=&status=).

import { useState, useEffect, useCallback, useRef } from "react";
import OrderTracker, { STEPS } from "./OrderTracker.jsx";
import { OrderTiming, EtaEditor } from "./OrderTiming.jsx";
import Stars from "./Stars.jsx";
import FoodPhoto from "./FoodPhoto.jsx";
import Pagination, { usePerPage, toPage } from "./Pagination.jsx";
import { OrdersSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import { api } from "../api.js";
import { useLiveRefresh } from "../socket.js";
import Icon from "./Icon.jsx";
import InvoiceModal from "./InvoiceModal.jsx";
import { fmtDateTime } from "../time.js";

// what the button says, and which step comes next
const NEXT = {
  placed: { status: "preparing", button: "Start preparing" },
  preparing: { status: "ready", button: "Mark as ready" },
  ready: { status: "served", button: "Mark as served" },
};

// filter tabs: the 4 steps + cancelled (the admin also gets "Needs approval")
const TABS = [{ key: "all", label: "All" }, ...STEPS, { key: "cancelled", label: "Cancelled" }];
const ADMIN_TABS = [TABS[0], { key: "unassigned", label: "Needs approval" }, ...TABS.slice(1)];

const isActive = (o) => o.status !== "cancelled" && o.status !== "served";

// Admin: approve a new order by choosing a staff member, or move it to someone else
function AssignBox({ order, staff, onAssigned }) {
  const current = order.assignedTo?._id || "";
  const [open, setOpen] = useState(!current);
  const [choice, setChoice] = useState(current);
  const [eta, setEta] = useState("15"); // estimated minutes, asked when approving
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setChoice(current); setOpen(!current); }, [current]);

  async function save(e) {
    e.preventDefault();
    if (!choice) return setError("Choose a staff member");
    setBusy(true);
    setError("");
    try {
      const body = { staffId: choice };
      if (!current) {
        const n = Number(eta);
        if (!Number.isInteger(n) || n < 1 || n > 240) { setBusy(false); return setError("Estimated time: whole minutes from 1 to 240"); }
        body.etaMinutes = n;
      }
      onAssigned(await api(`/admin/orders/${order._id}/assign`, "PUT", body));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="assigned-to">
        <Icon name="user" size={16} />
        <span>Assigned to <strong>{order.assignedTo?.name || "a removed staff member"}</strong></span>
        {isActive(order) && <button className="link-btn" onClick={() => setOpen(true)}>Change</button>}
      </div>
    );
  }

  const noStaff = staff && staff.length === 0;
  const etaNum = Number(eta) || 0;
  const bump = (d) => { setEta(String(Math.min(240, Math.max(1, etaNum + d)))); setError(""); };

  // Approve a NEW order: staff + estimated time
  if (!current) {
    return (
      <form className="approve-card" onSubmit={save}>
        <div className="approve-head">
          <span className="approve-icon" aria-hidden="true"><Icon name="bag" size={18} /></span>
          <div>
            <strong>New order</strong>
            <small>Choose who handles it and when it will be ready</small>
          </div>
        </div>

        {noStaff ? (
          <p className="muted small-note">Add a staff member first (Staff section), then approve this order.</p>
        ) : (
          <>
            <label className="approve-field">
              <span className="approve-label">Assign to</span>
              <span className="select-wrap">
                <Icon name="user" size={16} />
                <select value={choice} onChange={(e) => { setChoice(e.target.value); setError(""); }} disabled={!staff}>
                  <option value="">{staff ? "Choose staff…" : "Loading staff…"}</option>
                  {(staff || []).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
              </span>
            </label>

            <div className="approve-field">
              <span className="approve-label" id={`eta-l-${order._id}`}>Ready in</span>
              <div className="eta-picker">
                <div className="eta-quick" role="group" aria-labelledby={`eta-l-${order._id}`}>
                  {[10, 15, 20, 30].map((m) => (
                    <button type="button" key={m} className={etaNum === m ? "active" : ""} aria-pressed={etaNum === m} onClick={() => { setEta(String(m)); setError(""); }}>{m}</button>
                  ))}
                </div>
                <div className="eta-stepper">
                  <button type="button" onClick={() => bump(-1)} aria-label="One minute less">−</button>
                  <input type="number" min="1" max="240" step="1" inputMode="numeric" value={eta} onChange={(e) => { setEta(e.target.value); setError(""); }} aria-label="Estimated minutes" />
                  <button type="button" onClick={() => bump(1)} aria-label="One minute more">+</button>
                </div>
              </div>
            </div>

            <button className="btn block approve-btn" disabled={busy || !choice}>
              {busy ? "Approving…" : <><Icon name="check" size={16} /> Approve{etaNum ? ` · ready in ${etaNum} min` : ""}</>}
            </button>
          </>
        )}
        {error && <p className="error small-note" role="alert">{error}</p>}
      </form>
    );
  }

  // Move an approved order to another staff member
  return (
    <form className="assign-box" onSubmit={save}>
      <div className="assign-row">
        <select value={choice} onChange={(e) => { setChoice(e.target.value); setError(""); }} aria-label="Staff member" disabled={!staff}>
          <option value="">{staff ? "Choose staff…" : "Loading staff…"}</option>
          {(staff || []).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <button className="btn small" disabled={busy || !choice || choice === current}>{busy ? "Saving…" : "Reassign"}</button>
        <button type="button" className="btn ghost small" onClick={() => { setOpen(false); setChoice(current); setError(""); }}>Cancel</button>
      </div>
      {error && <p className="error small-note" role="alert">{error}</p>}
    </form>
  );
}

export default function OrdersBoard({ canCancel = false, canInvoice = false, canAssign = false, canComplete = false, storageKey = "orders", showTitle = true }) {
  const [data, setData] = useState(null); // null = loading
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = usePerPage(storageKey, 10);
  const [error, setError] = useState("");         // a button (assign, cancel ...) failed
  const [loadError, setLoadError] = useState(""); // loading the list failed (cleared by the next good load)
  const [busyId, setBusyId] = useState(null);
  const [invoice, setInvoice] = useState(null); // order whose invoice is open
  const [staff, setStaff] = useState(null);     // staff list (admin only), for assigning
  const [notice, setNotice] = useState("");     // e.g. "Table 5 is free again"
  const confirm = useConfirm();

  const latest = useRef(0); // ignore answers to older requests (e.g. after switching page)

  const load = useCallback(
    () => {
      const id = ++latest.current;
      return api(`/manage/orders?page=${page}&limit=${perPage}&status=${filter}`)
        .then((raw) => {
          if (id !== latest.current) return;
          const res = toPage(raw, page, perPage, (o) => filter === "all" || o.status === filter);
          if (Array.isArray(raw)) {
            // older backend: count the tabs ourselves
            res.counts = { all: raw.length };
            for (const o of raw) res.counts[o.status] = (res.counts[o.status] || 0) + 1;
          }
          setData(res);
          setLoadError("");
          if (res.page !== page) setPage(res.page); // the page we were on no longer exists
        })
        .catch((e) => id === latest.current && setLoadError(e.message));
    },
    [page, perPage, filter]
  );

  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load, ["order:changed"]); // new orders and changes appear by themselves (live)

  useEffect(() => {
    if (canAssign) api("/admin/staff").then(setStaff).catch(() => setStaff([]));
  }, [canAssign]);

  // show the skeleton when the page, size or filter changes
  function go(fn) { setData(null); fn(); }

  function replaceOrder(updated) {
    setData((d) => d && { ...d, items: d.items.map((o) => (o._id === updated._id ? updated : o)) });
  }

  async function moveToNext(order) {
    setError("");
    setBusyId(order._id);
    try {
      replaceOrder(await api(`/manage/orders/${order._id}/status`, "PUT", { status: NEXT[order.status].status }));
      load(); // tab counts change too
    } catch (err) {
      setError(err.message);
      load(); // refresh, the order may have been cancelled or changed
    } finally {
      setBusyId(null);
    }
  }

  // Admin: the customer has finished (and paid). Frees the table when no other order is open there.
  // (Printing the invoice never frees a table.)
  async function completeOrder(order) {
    const ok = await confirm({
      title: `Complete Table ${order.table_no}'s order?`,
      message: "Mark this order as completed (the customer has finished and paid). If it is the last open order at this table, the table becomes free for the next customer and the customer is taken off it.",
      confirmLabel: "Complete order",
      cancelLabel: "Not yet",
      tone: "neutral",
      icon: "check",
    });
    if (!ok) return;
    setError("");
    setNotice("");
    setBusyId(order._id);
    try {
      const res = await api(`/admin/orders/${order._id}/complete`, "PUT");
      replaceOrder(res.order);
      setNotice(res.released
        ? `Order completed. Table ${order.table_no} is free again.`
        : res.stillOpen > 0
          ? `Order completed. Table ${order.table_no} stays booked: ${res.stillOpen} more open order${res.stillOpen === 1 ? "" : "s"} there.`
          : "Order completed.");
      load();
    } catch (err) {
      setError(err.message);
      load();
    } finally {
      setBusyId(null);
    }
  }

  async function cancelOrder(order) {
    const ok = await confirm({
      title: `Cancel Table ${order.table_no}'s order?`,
      message: `Order #${order._id.slice(-5).toUpperCase()} for ${order.user?.name || "this customer"} will be cancelled. This can’t be undone.`,
      confirmLabel: "Yes, cancel order",
      cancelLabel: "Keep order",
    });
    if (!ok) return;
    setError("");
    setBusyId(order._id);
    try {
      replaceOrder(await api(`/admin/orders/${order._id}/cancel`, "PUT"));
      load();
    } catch (err) {
      setError(err.message);
      load();
    } finally {
      setBusyId(null);
    }
  }

  const counts = data?.counts || {};
  const tabs = canAssign ? ADMIN_TABS : TABS;
  const orders = data?.items || [];

  return (
    <>
      {showTitle && <h1 className="page-title">Orders</h1>}
      {error && <p className="error">{error}</p>}
      {loadError && !data && (
        <div className="error load-error">
          <span>{loadError}</span>
          <button className="btn small" onClick={load}>Try again</button>
        </div>
      )}
      {loadError && data && <p className="stale-note" role="status"><Icon name="alert" size={14} /> Connection problem. Showing the last update, retrying…</p>}
      {notice && <p className="ok" role="status">{notice}</p>}

      <div className="tabs" role="tablist">
        {tabs.map((s) => (
          <button
            key={s.key}
            role="tab"
            aria-selected={filter === s.key}
            className={`tab${filter === s.key ? " active" : ""}${s.key === "unassigned" && counts.unassigned > 0 ? " attention" : ""}`}
            onClick={() => filter !== s.key && go(() => { setFilter(s.key); setPage(1); })}
          >
            {s.label} <span className="count">{counts[s.key] ?? "·"}</span>
          </button>
        ))}
      </div>

      {data === null && !loadError && <OrdersSkeleton count={Math.min(perPage, 6)} grid />}

      {data && orders.length === 0 && (
        <div className="empty-box">
          <p>{canAssign
            ? (filter === "unassigned" ? "No new orders waiting for approval." : "No orders here right now.")
            : (filter === "all" ? "No orders assigned to you yet. New orders appear here when the admin assigns them to you." : "No orders here right now.")}</p>
        </div>
      )}

      {data && (
        <div className="orders-grid">
          {orders.map((order, index) => {
            const cancelled = order.status === "cancelled";
            const busy = busyId === order._id;
            const waiting = !order.assignedTo && order.status === "placed"; // admin hasn't approved it yet

            return (
              <article className={`order-card${cancelled ? " cancelled" : ""}${waiting && canAssign ? " needs-approval" : ""}`} key={order._id} style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
                <div className="order-top">
                  <div className="table-badge">
                    <small>Table</small>
                    <strong>{order.table_no}</strong>
                  </div>
                  <div className="who">
                    <strong>{order.user?.name || "Customer"}</strong>
                    {order.user?.phone && <small className="muted">{order.user.phone}</small>}
                    <small className="muted">
                      #{order._id.slice(-5).toUpperCase()} · {fmtDateTime(order.createdAt)}
                    </small>
                  </div>
                  {order.total !== undefined && (
                    <strong className={cancelled ? "price struck" : "price"}>৳ {order.total}</strong>
                  )}
                </div>

                <ul className="order-items">
                  {order.items.map((it, i) => (
                    <li key={i}>
                      <span className="item-line"><FoodPhoto image={it.image} emoji={it.emoji} name={it.name} className="tiny" /> {it.name} × {it.qty}</span>
                      {it.price !== undefined && <span>৳ {it.price * it.qty}</span>}
                    </li>
                  ))}
                  {order.discount > 0 && (
                    <li className="discount-line">
                      <span><Icon name="ticket" size={15} /> {order.discountType === "coupon" ? `Coupon ${order.couponCode}` : "Discount"}</span>
                      <span>− ৳ {order.discount}</span>
                    </li>
                  )}
                </ul>

                {order.note && (
                  <p className="order-note"><Icon name="edit" size={15} /> <span><b>Customer note:</b> {order.note}</span></p>
                )}

                {/* the customer's rating (admin only, the server does not send it to staff) */}
                {order.rating && (
                  <div className="review">
                    <Stars value={order.rating} />
                    {order.feedback && <span>“{order.feedback}”</span>}
                  </div>
                )}

                {canAssign && (isActive(order) || order.assignedTo) && (
                  <AssignBox order={order} staff={staff} onAssigned={(u) => { replaceOrder(u); load(); }} />
                )}

                {canInvoice && !cancelled && (
                  <button className="btn ghost small invoice-btn" onClick={() => setInvoice(order)}>
                    <Icon name="receipt" size={16} /> Invoice{order.discount > 0 ? "" : " / discount"}
                  </button>
                )}

                {cancelled ? (
                  <p className="cancelled-note">Cancelled{order.cancelledBy ? ` by ${order.cancelledBy}` : ""}</p>
                ) : (
                  <>
                    <OrderTracker order={order} />
                    <OrderTiming order={order} viewer="staff" />
                    <EtaEditor order={order} onSaved={replaceOrder} />
                    <div className="card-actions">
                      {waiting ? (
                        <p className="waiting-note">Waiting for approval</p>
                      ) : NEXT[order.status] ? (
                        <button className="btn block" disabled={busy} onClick={() => moveToNext(order)}>
                          {busy ? "Saving…" : NEXT[order.status].button}
                        </button>
                      ) : order.completedAt ? (
                        <p className="completed"><Icon name="check" size={16} /> Completed</p>
                      ) : canComplete ? (
                        <button className="btn block complete-btn" disabled={busy} onClick={() => completeOrder(order)}>
                          {busy ? "Saving…" : <><Icon name="check" size={16} /> Complete order</>}
                        </button>
                      ) : (
                        <p className="completed">Served</p>
                      )}
                      {canCancel && NEXT[order.status] && (
                        <button className="btn danger block" disabled={busy} onClick={() => cancelOrder(order)}>Cancel order</button>
                      )}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}

      {invoice && (
        <InvoiceModal
          order={invoice}
          onClose={() => setInvoice(null)}
          onUpdated={(updated) => { setInvoice(updated); replaceOrder(updated); }}
        />
      )}

      {data && (
        <Pagination
          page={data.page}
          pages={data.pages}
          total={data.total}
          perPage={perPage}
          label="orders"
          onPage={(p) => go(() => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); })}
          onPerPage={(n) => go(() => { setPerPage(n); setPage(1); })}
        />
      )}
    </>
  );
}
