// Customer page: every coupon this customer can use right now.
// Each coupon can be copied, or put on the order straight away ("Use now").

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Header from "../components/Header.jsx";
import Icon from "../components/Icon.jsx";
import { Bone } from "../components/Skeleton.jsx";
import { api } from "../api.js";
import { useAppliedCoupon } from "../store.js";
import { couponValue, formatDate } from "../coupons.js";

const DAY = 24 * 60 * 60 * 1000;

// Copy text, also on plain http where navigator.clipboard is missing
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

function daysLeft(c) {
  if (!c.expiresAt) return null;
  return Math.ceil((new Date(c.expiresAt) - Date.now()) / DAY);
}

export default function Coupons() {
  const [coupons, setCoupons] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");  // all | personal
  const [copied, setCopied] = useState("");
  const [applied, setApplied] = useAppliedCoupon();
  const navigate = useNavigate();

  useEffect(() => {
    api("/coupons/mine").then(setCoupons).catch((e) => { setError(e.message); setCoupons([]); });
  }, []);

  // hide the "Copied" tick after a moment
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(""), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy(code) {
    if (await copyText(code)) setCopied(code);
  }

  function applyNow(c) {
    setApplied(c); // the menu page checks it again with the server
    navigate("/#cart");
  }

  const personalCount = coupons?.filter((c) => c.personal).length || 0;
  const shown = coupons && (filter === "personal" ? coupons.filter((c) => c.personal) : coupons);

  return (
    <>
      <Header />
      <main className="container coupons-page">
        <section className="coupons-hero">
          <div>
            <span className="coupons-eyebrow"><Icon name="gift" size={16} /> Offers for you</span>
            <h1>Your coupons</h1>
            <p>Copy a code and enter it in your order, or tap <strong>Use now</strong> to add it for you.</p>
          </div>
          {coupons && coupons.length > 0 && (
            <div className="coupons-count" aria-label={`${coupons.length} coupons available`}>
              <strong>{coupons.length}</strong>
              <span>available</span>
            </div>
          )}
        </section>

        {error && <p className="error" role="alert">{error}</p>}

        {personalCount > 0 && (
          <div className="coupon-filter" role="tablist" aria-label="Show coupons">
            <button role="tab" aria-selected={filter === "all"} className={filter === "all" ? "cf-btn active" : "cf-btn"} onClick={() => setFilter("all")}>
              All <span>{coupons.length}</span>
            </button>
            <button role="tab" aria-selected={filter === "personal"} className={filter === "personal" ? "cf-btn active" : "cf-btn"} onClick={() => setFilter("personal")}>
              Just for you <span>{personalCount}</span>
            </button>
          </div>
        )}

        {coupons === null && (
          <div className="coupon-grid" role="status" aria-label="Loading coupons">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ticket sk-ticket">
                <Bone w="100%" h="100%" r={0} />
                <div className="ticket-body"><Bone w="60%" h={18} /><Bone w="85%" /><Bone w="45%" /><Bone h={44} r={12} /></div>
              </div>
            ))}
          </div>
        )}

        {coupons && coupons.length === 0 && !error && (
          <div className="empty-box coupons-empty">
            <span className="coupons-empty-icon"><Icon name="ticket" size={30} /></span>
            <p><strong>No coupons right now.</strong><br />When the restaurant gives you a coupon, it will show up here.</p>
            <Link className="btn" to="/">Browse the menu</Link>
          </div>
        )}

        {shown && shown.length > 0 && (
          <div className="coupon-grid">
            {shown.map((c, i) => {
              const left = daysLeft(c);
              const soon = left !== null && left <= 7;
              const onCart = applied?.code === c.code;
              const isCopied = copied === c.code;
              return (
                <article key={c.code} className={c.personal ? "ticket personal" : "ticket"} style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="ticket-value">
                    <strong>{c.type === "percent" ? `${c.value}%` : `৳${c.value}`}</strong>
                    <small>OFF</small>
                  </div>

                  <div className="ticket-body">
                    <div className="ticket-tags">
                      {c.personal && <span className="coupon-badge">Just for you</span>}
                      {soon && <span className="coupon-badge soon">{left <= 1 ? "Ends today" : `Ends in ${left} days`}</span>}
                    </div>
                    <h2>{c.title || couponValue(c)}</h2>
                    {c.title && <p className="ticket-value-text">{couponValue(c)}</p>}

                    <ul className="ticket-terms">
                      <li><Icon name="bag" size={14} /> {c.minOrder > 0 ? `Min. order ৳ ${c.minOrder}` : "No minimum order"}</li>
                      <li><Icon name="clock" size={14} /> {c.expiresAt ? `Valid until ${formatDate(c.expiresAt)}` : "No expiry date"}</li>
                      {c.usesLeft != null && <li><Icon name="check" size={14} /> {c.usesLeft === 1 ? "Can be used once" : `Can be used ${c.usesLeft} more times`}</li>}
                    </ul>

                    <div className="ticket-code">
                      <code aria-label={`Coupon code ${c.code}`}>{c.code}</code>
                      <button className={isCopied ? "copy-btn done" : "copy-btn"} onClick={() => copy(c.code)} aria-label={`Copy code ${c.code}`}>
                        <Icon name={isCopied ? "check" : "copy"} size={16} />
                        <span>{isCopied ? "Copied!" : "Copy"}</span>
                      </button>
                    </div>

                    <button className={onCart ? "btn block ghost" : "btn block"} onClick={() => applyNow(c)}>
                      {onCart ? <><Icon name="check" size={16} /> On your order · view</> : "Use now"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="sr-only" aria-live="polite">{copied ? `Code ${copied} copied` : ""}</p>
      </main>
    </>
  );
}
