// The order list. Used by the admin AND by staff.
// The backend decides what each person may see:
//   admin = phone number, prices, total and ratings are included
//   staff = they are NOT sent, so we simply don't show them
//
// canCancel is true only on the admin page (staff can never cancel).
// Even the admin can't cancel once the order is served.

import { useState, useEffect } from "react";
import OrderTracker, { STEPS } from "./OrderTracker.jsx";
import Stars from "./Stars.jsx";
import FoodPhoto from "./FoodPhoto.jsx";
import { api } from "../api.js";

// what the button says, and which step comes next
const NEXT = {
  placed: { status: "preparing", button: "Start preparing" },
  preparing: { status: "ready", button: "Mark as ready" },
  ready: { status: "served", button: "Mark as served" },
};

// filter tabs: the 4 steps + cancelled
const TABS = [...STEPS, { key: "cancelled", label: "Cancelled" }];

export default function OrdersBoard({ canCancel = false }) {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  const load = () => api("/manage/orders").then(setOrders).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000); // new orders appear by themselves
    return () => clearInterval(timer);
  }, []);

  // Put one updated order back into the list
  function replaceOrder(updated) {
    setOrders((current) => current.map((o) => (o._id === updated._id ? updated : o)));
  }

  async function moveToNext(order) {
    setError("");
    try {
      replaceOrder(await api(`/manage/orders/${order._id}/status`, "PUT", { status: NEXT[order.status].status }));
    } catch (err) {
      setError(err.message);
      load(); // refresh, the order may have been cancelled or changed
    }
  }

  async function cancelOrder(order) {
    if (!window.confirm(`Cancel the order for Table ${order.table_no}?`)) return;
    setError("");
    try {
      replaceOrder(await api(`/admin/orders/${order._id}/cancel`, "PUT"));
    } catch (err) {
      setError(err.message);
      load();
    }
  }

  const countOf = (key) => orders.filter((o) => o.status === key).length;
  const shown = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <>
      <h1 className="page-title">Orders</h1>
      {error && <p className="error">{error}</p>}

      <div className="tabs">
        <button className={filter === "all" ? "tab active" : "tab"} onClick={() => setFilter("all")}>
          All <span className="count">{orders.length}</span>
        </button>
        {TABS.map((s) => (
          <button key={s.key} className={filter === s.key ? "tab active" : "tab"} onClick={() => setFilter(s.key)}>
            {s.label} <span className="count">{countOf(s.key)}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 && <div className="empty-box"><p>No orders here right now.</p></div>}

      <div className="orders-grid">
        {shown.map((order) => {
          const cancelled = order.status === "cancelled";

          return (
            <article className={cancelled ? "order-card cancelled" : "order-card"} key={order._id}>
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
              </ul>

              {/* the customer's rating (admin only, the server does not send it to staff) */}
              {order.rating && (
                <div className="review">
                  <Stars value={order.rating} />
                  {order.feedback && <span>“{order.feedback}”</span>}
                </div>
              )}

              {cancelled ? (
                <p className="cancelled-note">Cancelled{order.cancelledBy ? ` by ${order.cancelledBy}` : ""}</p>
              ) : (
                <>
                  <OrderTracker status={order.status} />
                  <div className="card-actions">
                    {NEXT[order.status] ? (
                      <button className="btn block" onClick={() => moveToNext(order)}>{NEXT[order.status].button}</button>
                    ) : (
                      <p className="completed">Completed</p>
                    )}
                    {canCancel && NEXT[order.status] && (
                      <button className="btn danger block" onClick={() => cancelOrder(order)}>Cancel order</button>
                    )}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
