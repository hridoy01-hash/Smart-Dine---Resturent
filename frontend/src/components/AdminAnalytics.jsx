// Admin: sales and customer numbers.
// All the maths happens in the backend (GET /api/admin/analytics).
// This file only shows the numbers.

import { useState, useEffect } from "react";
import { api } from "../api.js";
import Stars from "./Stars.jsx";
import FoodPhoto from "./FoodPhoto.jsx";
import { AnalyticsSkeleton } from "./Skeleton.jsx";

// 12500 -> "৳ 12,500"
const money = (n) => "৳ " + Math.round(n).toLocaleString();

// 12500 -> "12.5k"  (short numbers above the bars)
const short = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n));

function StatCard({ label, value, note }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

// A simple bar chart made with plain divs
function BarChart({ data }) {
  const biggest = Math.max(...data.map((d) => d.sales), 1);
  return (
    <div className="bars">
      {data.map((d) => (
        <div className="bar-col" key={d.label} title={`${d.label}: ${money(d.sales)} · ${d.orders} orders`}>
          <span className="bar-value">{d.sales > 0 ? short(d.sales) : ""}</span>
          <div className="bar" style={{ height: Math.max(3, Math.round((d.sales / biggest) * 120)) + "px" }} />
          <span className="bar-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// The whole report (data comes from the backend)
export function Report({ data }) {
  const { totals, today, month, last7Days, last6Months, topItems, byTable, statusCounts, ratings } = data;
  const mostSold = Math.max(...topItems.map((i) => i.qty), 1);

  return (
    <>
      <div className="stat-grid">
        <StatCard label="Total sales" value={money(totals.sales)} note={`${totals.orders} orders`} />
        <StatCard label="Today’s sales" value={money(today.sales)} note={`${today.orders} orders`} />
        <StatCard label="This month" value={money(month.sales)} note={`${month.orders} orders`} />
        <StatCard label="Average order" value={money(totals.averageOrder)} />
        <StatCard label="Cancelled orders" value={totals.cancelled} />
        <StatCard label="Customers" value={totals.customers} />
        <StatCard
          label="Average rating"
          value={ratings.count ? `${ratings.average} / 5` : "–"}
          note={`${ratings.count} rating${ratings.count === 1 ? "" : "s"}`}
        />
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Last 7 days (৳)</h2>
          <BarChart data={last7Days} />
        </section>
        <section className="panel">
          <h2>Last 6 months (৳)</h2>
          <BarChart data={last6Months} />
        </section>
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Most selling items</h2>
          {topItems.length === 0 && <p className="muted">No sales yet.</p>}
          <ol className="rank-list">
            {topItems.map((item) => (
              <li className="rank-row" key={item.name}>
                <div className="rank-top">
                  <span className="item-line"><FoodPhoto image={item.image} emoji={item.emoji} name={item.name} className="tiny" /> {item.name}</span>
                  <span><strong>{item.qty}</strong> sold · {money(item.revenue)}</span>
                </div>
                <div className="meter"><div className="meter-fill" style={{ width: (item.qty / mostSold) * 100 + "%" }} /></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel">
          <h2>Busiest tables</h2>
          {byTable.length === 0 && <p className="muted">No sales yet.</p>}
          <ol className="rank-list">
            {byTable.map((t) => (
              <li className="rank-row" key={t.table_no}>
                <div className="rank-top">
                  <span>Table {t.table_no}</span>
                  <span><strong>{t.orders}</strong> orders · {money(t.sales)}</span>
                </div>
                <div className="meter"><div className="meter-fill" style={{ width: (t.sales / byTable[0].sales) * 100 + "%" }} /></div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Orders by step</h2>
          <div className="chips">
            <span className="chip">Placed: {statusCounts.placed}</span>
            <span className="chip">Preparing: {statusCounts.preparing}</span>
            <span className="chip">Ready: {statusCounts.ready}</span>
            <span className="chip">Served: {statusCounts.served}</span>
            <span className="chip">Cancelled: {statusCounts.cancelled}</span>
          </div>
        </section>

        <section className="panel">
          <h2>Customer ratings</h2>
          {ratings.count === 0 ? (
            <p className="muted">No ratings yet. Customers can rate an order after it is served.</p>
          ) : (
            <>
              <div className="rating-big">
                <strong>{ratings.average}</strong>
                <Stars value={Math.round(ratings.average)} />
                <span className="muted">{ratings.count} rating{ratings.count === 1 ? "" : "s"}</span>
              </div>

              {[5, 4, 3, 2, 1].map((star) => (
                <div className="dist-row" key={star}>
                  <span>{star} ★</span>
                  <div className="meter">
                    <div className="meter-fill gold" style={{ width: (ratings.distribution[star] / ratings.count) * 100 + "%" }} />
                  </div>
                  <span>{ratings.distribution[star]}</span>
                </div>
              ))}

              {ratings.latest.length > 0 && (
                <ul className="feedback-list">
                  {ratings.latest.map((f, i) => (
                    <li key={i}>
                      <Stars value={f.rating} /> “{f.feedback}”
                      <small>{f.name} · Table {f.table_no}</small>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = () => { setData(null); setError(""); api("/admin/analytics").then(setData).catch((e) => setError(e.message)); };
  useEffect(() => { load(); }, []);

  return (
    <>
      <div className="toolbar">
        <button className="btn ghost small" onClick={load} disabled={!data && !error}>Refresh</button>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <AnalyticsSkeleton />}
      {data && <Report data={data} />}
    </>
  );
}
