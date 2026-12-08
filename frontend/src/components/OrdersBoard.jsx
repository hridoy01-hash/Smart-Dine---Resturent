// The order list. Used by the admin AND by staff.
// The backend decides what each person may see:
//   admin = phone number, prices, total and ratings are included
//   staff = they are NOT sent, so we simply don't show them
//
// canCancel and canInvoice are true only on the admin page (staff can never cancel or see prices).
// Even the admin can't cancel once the order is served.
//
// Orders come one page at a time from the server (GET /manage/orders?page=&limit=&status=).

import { useState, useEffect, useCallback, useRef } from "react";
import OrderTracker, { STEPS } from "./OrderTracker.jsx";
import Stars from "./Stars.jsx";
import FoodPhoto from "./FoodPhoto.jsx";
import Pagination, { usePerPage, toPage } from "./Pagination.jsx";
import { OrdersSkeleton } from "./Skeleton.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import InvoiceModal from "./InvoiceModal.jsx";

// what the button says, and which step comes next
const NEXT = {
  placed: { status: "preparing", button: "Start preparing" },
  preparing: { status: "ready", button: "Mark as ready" },
  ready: { status: "served", button: "Mark as served" },
};

// filter tabs: the 4 steps + cancelled
const TABS = [{ key: "all", label: "All" }, ...STEPS, { key: "cancelled", label: "Cancelled" }];

export default function OrdersBoard({ canCancel = false, canInvoice = false, storageKey = "orders", showTitle = true }) {
  const [data, setData] = useState(null); // null = loading
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = usePerPage(storageKey, 10);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [invoice, setInvoice] = useState(null); // order whose invoice is open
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
          if (res.page !== page) setPage(res.page); // the page we were on no longer exists
        })
        .catch((e) => setError(e.message));
    },
    [page, perPage, filter]
  );

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000); // new orders appear by themselves
    return () => clearInterval(timer);
  }, [load]);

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
  const orders = data?.items || [];

  return (
    <>
      {showTitle && <h1 className="page-title">Orders</h1>}
      {error && <p className="error">{error}</p>}

      <div className="tabs" role="tablist">
        {TABS.map((s) => (
          <button
            key={s.key}
            role="tab"
            aria-selected={filter === s.key}
            className={filter === s.key ? "tab active" : "tab"}
            onClick={() => filter !== s.key && go(() => { setFilter(s.key); setPage(1); })}
          >
            {s.label} <span className="count">{counts[s.key] ?? "·"}</span>
          </button>
        ))}
      </div>

      {data === null && <OrdersSkeleton count={Math.min(perPage, 6)} grid />}

      {data && orders.length === 0 && <div className="empty-box"><p>No orders here right now.</p></div>}

      {data && (
        <div className="orders-grid">
          {orders.map((order, index) => {
            const cancelled = order.status === "cancelled";
            const busy = busyId === order._id;

            return (
              <article className={cancelled ? "order-card cancelled" : "order-card"} key={order._id} style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
                <div className="order-top">
                  <div className="table-badge">
                    <small>Table</small>
                    <strong>{order.table_no}</strong>
                  </div>
                  <div className="who">
                    <strong>{order.user?.name || "Customer"}</strong>
                    {order.user?.phone && <small className="muted">{order.user.phone}</small>}
                    <small className="muted">
                      #{order._id.slice(-5).toUpperCase()} · {new Date(order.createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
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

                {/* the customer's rating (admin only, the server does not send it to staff) */}
                {order.rating && (
                  <div className="review">
                    <Stars value={order.rating} />
                    {order.feedback && <span>“{order.feedback}”</span>}
                  </div>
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
                    <OrderTracker status={order.status} />
                    <div className="card-actions">
                      {NEXT[order.status] ? (
                        <button className="btn block" disabled={busy} onClick={() => moveToNext(order)}>
                          {busy ? "Saving…" : NEXT[order.status].button}
                        </button>
                      ) : (
                        <p className="completed">Completed</p>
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
