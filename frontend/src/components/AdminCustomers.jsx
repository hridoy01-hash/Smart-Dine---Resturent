// Admin: all customers, when they joined, how much they ordered, and their order history.

import { Fragment, useState, useEffect } from "react";
import { api } from "../api.js";
import Stars from "./Stars.jsx";
import Pagination, { usePerPage, paginate } from "./Pagination.jsx";
import { StatsSkeleton, TableSkeleton, HistorySkeleton } from "./Skeleton.jsx";

const fmt = (date) =>
  date ? new Date(date).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "–";
const fmtDay = (date) => new Date(date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

export default function AdminCustomers() {
  const [customers, setCustomers] = useState(null); // null = loading
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = usePerPage("adminCustomers", 10);
  const [openId, setOpenId] = useState(null);   // whose history is open
  const [history, setHistory] = useState({});   // { customerId: [orders] }
  const [error, setError] = useState("");

  const load = () => { setCustomers(null); api("/admin/customers").then(setCustomers).catch((e) => setError(e.message)); };
  useEffect(() => { load(); }, []);

  // History button: open or close, and load the orders the first time
  async function toggleHistory(customer) {
    if (openId === customer._id) {
      setOpenId(null);
      return;
    }
    setOpenId(customer._id);
    try {
      const orders = await api(`/admin/customers/${customer._id}/orders`);
      setHistory((h) => ({ ...h, [customer._id]: orders }));
    } catch (err) {
      setError(err.message);
    }
  }

  const all = customers || [];
  const q = search.trim().toLowerCase();
  const matching = all.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));

  // numbers for the cards on top
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const newThisMonth = all.filter((c) => new Date(c.joinedAt) >= monthStart).length;
  const hasOrdered = all.filter((c) => c.orderCount > 0).length;
  const repeat = all.filter((c) => c.orderCount - c.cancelledCount >= 2).length;

  const view = paginate(matching, page, perPage);
  const shown = view.items;

  return (
    <>
      <div className="toolbar">
        <button className="btn ghost small" onClick={load} disabled={!customers}>Refresh</button>
      </div>
      {error && <p className="error">{error}</p>}

      {!customers && !error && <><StatsSkeleton count={4} /><TableSkeleton rows={6} cols={7} /></>}
      {customers && <>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">Total customers</div><div className="stat-value">{all.length}</div></div>
        <div className="stat-card"><div className="stat-label">New this month</div><div className="stat-value">{newThisMonth}</div></div>
        <div className="stat-card"><div className="stat-label">Have ordered</div><div className="stat-value">{hasOrdered}</div></div>
        <div className="stat-card"><div className="stat-label">Repeat customers</div><div className="stat-value">{repeat}</div><div className="stat-note">2 or more orders</div></div>
      </div>

      <div className="search-row">
        <input type="search" placeholder="Search by name or phone number" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Phone</th><th>Joined</th><th>Orders</th><th>Total spent</th><th>Last order</th><th></th></tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan="7" className="muted">No customers found.</td></tr>}

            {shown.map((c) => (
              <Fragment key={c._id}>
                <tr>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.phone}</td>
                  <td>{fmtDay(c.joinedAt)}</td>
                  <td>
                    {c.orderCount}
                    {c.cancelledCount > 0 && <small className="muted"> ({c.cancelledCount} cancelled)</small>}
                  </td>
                  <td>৳ {c.totalSpent.toLocaleString()}</td>
                  <td>{fmt(c.lastOrderAt)}</td>
                  <td>
                    <button className="btn ghost small" onClick={() => toggleHistory(c)}>
                      {openId === c._id ? "Hide" : "History"}
                    </button>
                  </td>
                </tr>

                {openId === c._id && (
                  <tr className="history-row">
                    <td colSpan="7">
                      {!history[c._id] && <HistorySkeleton />}
                      {history[c._id] && history[c._id].length === 0 && <p className="muted">No orders yet.</p>}
                      {history[c._id] && history[c._id].length > 0 && (
                        <ul className="history-list">
                          {history[c._id].map((o) => (
                            <li key={o._id}>
                              <div><strong>#{o._id.slice(-5).toUpperCase()}</strong> · {fmt(o.createdAt)} · Table {o.table_no}</div>
                              <div className="muted">{o.items.map((i) => `${i.name} × ${i.qty}`).join(", ")}</div>
                              <div className="history-meta">
                                <span className={`badge ${o.status}`}>{o.status}</span>
                                <strong>৳ {o.total}</strong>
                                {o.rating && <Stars value={o.rating} />}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={view.page}
        pages={view.pages}
        total={view.total}
        perPage={perPage}
        label="customers"
        onPage={setPage}
        onPerPage={(n) => { setPerPage(n); setPage(1); }}
      />
      </>}
    </>
  );
}
