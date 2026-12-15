// Customer page: my orders, live progress, cancel and rate.
// Orders come one page at a time from the server (GET /orders/mine?page=&limit=).

import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import Header from "../components/Header.jsx";
import OrderTracker from "../components/OrderTracker.jsx";
import { OrderTiming } from "../components/OrderTiming.jsx";
import RateOrder from "../components/RateOrder.jsx";
import Stars from "../components/Stars.jsx";
import StatusBanner from "../components/StatusBanner.jsx";
import FoodPhoto from "../components/FoodPhoto.jsx";
import Icon from "../components/Icon.jsx";
import Pagination, { usePerPage, toPage } from "../components/Pagination.jsx";
import { OrdersSkeleton } from "../components/Skeleton.jsx";
import { useConfirm } from "../components/ConfirmDialog.jsx";
import { api } from "../api.js";
import { useLiveRefresh, useLiveStatus } from "../socket.js";
import { fmtDateTime } from "../time.js";

export default function MyOrders() {
  const [data, setData] = useState(null); // null = still loading
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = usePerPage("myOrders", 5);
  const [error, setError] = useState("");         // cancelling failed
  const [loadError, setLoadError] = useState(""); // loading failed (cleared by the next good load)
  const live = useLiveStatus();
  const [cancelling, setCancelling] = useState(null);
  const [showToast, setShowToast] = useState(Boolean(useLocation().state?.placed)); // just placed an order?
  const confirm = useConfirm();
  const latest = useRef(0);

  const load = useCallback(() => {
    const id = ++latest.current;
    return api(`/orders/mine?page=${page}&limit=${perPage}`)
      .then((raw) => {
        if (id !== latest.current) return; // an older request, ignore it
        const res = toPage(raw, page, perPage);
        setData(res);
        setLoadError("");
        if (res.page !== page) setPage(res.page);
      })
      .catch((e) => id === latest.current && setLoadError(e.message));
  }, [page, perPage]);

  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load, ["order:changed"]); // the kitchen's updates arrive live

  // hide the "order placed" message after a few seconds
  useEffect(() => {
    if (!showToast) return;
    const timer = setTimeout(() => setShowToast(false), 4500);
    return () => clearTimeout(timer);
  }, [showToast]);

  // Put one updated order back into the list
  function replaceOrder(updated) {
    setData((d) => d && { ...d, items: d.items.map((o) => (o._id === updated._id ? updated : o)) });
  }

  async function cancelOrder(order) {
    const ok = await confirm({
      title: "Cancel this order?",
      message: `Your order for Table ${order.table_no} (৳ ${order.total}) will be cancelled and the kitchen won’t prepare it.`,
      confirmLabel: "Yes, cancel it",
      cancelLabel: "Keep my order",
    });
    if (!ok) return;
    setError("");
    setCancelling(order._id);
    try {
      replaceOrder(await api(`/orders/${order._id}/cancel`, "PUT"));
    } catch (err) {
      setError(err.message);
      load(); // refresh, the order may have moved on
    } finally {
      setCancelling(null);
    }
  }

  function changePage(fn) {
    setData(null); // show the skeleton
    fn();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const orders = data?.items;

  return (
    <>
      <Header />
      <main className="container narrow">
        <div className="page-head">
          <div>
            <h1 className="page-title">My orders</h1>
            {data && data.total > 0 && <p className="muted page-sub">{data.total} order{data.total === 1 ? "" : "s"} so far · {live ? "updates live" : "reconnecting…"}</p>}
          </div>
        </div>

        {showToast && (
          <div className="toast" role="status">
            <svg viewBox="0 0 52 52" className="check" aria-hidden="true"><circle cx="26" cy="26" r="24" /><path d="M14 27l8 8 16-17" /></svg>
            <span>Order placed! The kitchen has your order.</span>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {loadError && !data && (
          <div className="error load-error">
            <span>{loadError}</span>
            <button className="btn small" onClick={load}>Try again</button>
          </div>
        )}
        {loadError && data && <p className="stale-note" role="status"><Icon name="alert" size={14} /> Connection problem. Showing the last update, retrying…</p>}
        {data === null && !loadError && <OrdersSkeleton count={Math.min(perPage, 3)} />}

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
                    Order #{order._id.slice(-5).toUpperCase()} · {fmtDateTime(order.createdAt)}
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
                  <StatusBanner key={order.status + Boolean(order.assignedAt)} status={order.status} approved={Boolean(order.assignedAt)} />
                  <OrderTracker order={order} />
                  <OrderTiming order={order} viewer="customer" showStaff />
                </>
              )}

              <ul className="order-items">
                {order.items.map((it, i) => (
                  <li key={i}><span className="item-line"><FoodPhoto image={it.image} emoji={it.emoji} name={it.name} className="tiny" /> {it.name} × {it.qty}</span><span>৳ {it.price * it.qty}</span></li>
                ))}
                {order.discount > 0 && (
                  <li className="discount-line">
                    <span><Icon name="ticket" size={15} /> {order.discountType === "coupon" ? `Coupon ${order.couponCode}` : "Discount"}</span>
                    <span>− ৳ {order.discount}</span>
                  </li>
                )}
              </ul>

              {order.note && (
                <p className="order-note"><Icon name="edit" size={15} /> <span><b>Your note:</b> {order.note}</span></p>
              )}

              {/* Cancel: only while the order is still "placed" */}
              {order.status === "placed" && (
                <button className="btn danger block" disabled={cancelling === order._id} onClick={() => cancelOrder(order)}>
                  {cancelling === order._id ? "Cancelling…" : "Cancel order"}
                </button>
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

        {data && (
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            perPage={perPage}
            label="orders"
            onPage={(p) => changePage(() => setPage(p))}
            onPerPage={(n) => changePage(() => { setPerPage(n); setPage(1); })}
          />
        )}
      </main>
    </>
  );
}
