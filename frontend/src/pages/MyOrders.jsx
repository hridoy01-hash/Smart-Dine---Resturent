// Customer page: my orders, live progress, cancel and rate.

import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import Header from "../components/Header.jsx";
import OrderTracker from "../components/OrderTracker.jsx";
import RateOrder from "../components/RateOrder.jsx";
import Stars from "../components/Stars.jsx";
import StatusBanner from "../components/StatusBanner.jsx";
import FoodPhoto from "../components/FoodPhoto.jsx";
import { api } from "../api.js";

export default function MyOrders() {
  const [orders, setOrders] = useState(null); // null = still loading
  const [error, setError] = useState("");
  const [showToast, setShowToast] = useState(Boolean(useLocation().state?.placed)); // just placed an order?

  const load = () => api("/orders/mine").then(setOrders).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000); // check for updates every 5 seconds
    return () => clearInterval(timer);      // stop when the page closes
  }, []);

  // hide the "order placed" message after a few seconds
  useEffect(() => {
    if (!showToast) return;
    const timer = setTimeout(() => setShowToast(false), 4500);
    return () => clearTimeout(timer);
  }, [showToast]);

  // Put one updated order back into the list
  function replaceOrder(updated) {
    setOrders((current) => current.map((o) => (o._id === updated._id ? updated : o)));
  }

  async function cancelOrder(order) {
    if (!window.confirm("Cancel this order?")) return;
    setError("");
    try {
      replaceOrder(await api(`/orders/${order._id}/cancel`, "PUT"));
    } catch (err) {
      setError(err.message);
      load(); // refresh, the order may have moved on
    }
  }

  return (
    <>
      <Header />
      <main className="container narrow">
        <h1 className="page-title">My orders</h1>
        {showToast && (
          <div className="toast" role="status">
            <svg viewBox="0 0 52 52" className="check" aria-hidden="true"><circle cx="26" cy="26" r="24" /><path d="M14 27l8 8 16-17" /></svg>
            <span>Order placed! The kitchen has your order.</span>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {orders === null && !error && <><div className="skeleton" /><div className="skeleton" /></>}

        {orders && orders.length === 0 && (
          <div className="empty-box">
            <p>You haven’t ordered anything yet.</p>
            <Link className="btn" to="/">Browse the menu</Link>
          </div>
        )}

        {orders && orders.map((order) => {
          const cancelled = order.status === "cancelled";

          return (
            <article className={cancelled ? "order-card cancelled" : "order-card"} key={order._id}>
              <div className="order-top">
                <div>
                  <h3>Table {order.table_no}</h3>
                  <small className="muted">
                    Order #{order._id.slice(-5).toUpperCase()} · {new Date(order.createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </small>
                </div>
                <strong className={cancelled ? "price struck" : "price"}>৳ {order.total}</strong>
              </div>

              {cancelled ? (
                <p className="cancelled-note">
                  {order.cancelledBy === "admin" ? "This order was cancelled by the restaurant." : "You cancelled this order."}
                </p>
              ) : (
                <>
                  <StatusBanner key={order.status} status={order.status} />
                  <OrderTracker status={order.status} />
                </>
              )}

              <ul className="order-items">
                {order.items.map((it, i) => (
                  <li key={i}><span className="item-line"><FoodPhoto image={it.image} emoji={it.emoji} name={it.name} className="tiny" /> {it.name} × {it.qty}</span><span>৳ {it.price * it.qty}</span></li>
                ))}
              </ul>

              {/* Cancel: only while the order is still "placed" */}
              {order.status === "placed" && (
                <button className="btn danger block" onClick={() => cancelOrder(order)}>Cancel order</button>
              )}
              {(order.status === "preparing" || order.status === "ready") && (
                <p className="kitchen-note">The kitchen has started, so this order can’t be cancelled now.</p>
              )}

              {/* Rating: after the order is served */}
              {order.status === "served" && order.rating && (
                <div className="review">
                  <span>Your rating: <Stars value={order.rating} /></span>
                  {order.feedback && <span>“{order.feedback}”</span>}
                </div>
              )}
              {order.status === "served" && !order.rating && (
                <RateOrder order={order} onSaved={replaceOrder} />
              )}
            </article>
          );
        })}
      </main>
    </>
  );
}
