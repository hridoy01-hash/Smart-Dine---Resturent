// Waiting time + estimated time for one order.
//   OrderTiming = the info box (customer, admin and staff)
//   EtaEditor   = change the estimate (admin, and the staff member the order is assigned to)

import { useEffect, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";

// The current time, updated every 15 seconds (so the minutes count by themselves)
export function useNow(every = 15000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

// 7 -> "7 min", 75 -> "1 h 15 min"
export function duration(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}

const clock = (d) => new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const isActive = (o) => o.status !== "served" && o.status !== "cancelled";

// viewer = "customer" | "staff"   (staff = the admin or a staff member)
export function OrderTiming({ order, viewer = "customer", showStaff = false }) {
  const now = useNow();
  if (order.status === "cancelled") return null;

  const active = isActive(order);
  const placed = new Date(order.createdAt).getTime();
  const eta = order.etaAt ? new Date(order.etaAt).getTime() : null;
  const left = eta ? eta - now : 0;
  const late = eta && active && left <= 0;

  // how full the bar is: from when the estimate was given until the estimated time
  let progress = 0;
  if (eta && active) {
    const from = new Date(order.etaSetAt || order.assignedAt || order.createdAt).getTime();
    progress = eta > from ? Math.min(1, Math.max(0, (now - from) / (eta - from))) : 1;
  }

  return (
    <div className={`order-timing${late ? " late" : ""}`}>
      {showStaff && order.assignedTo?.name && (
        <p className="timing-staff">
          <span className="staff-avatar" aria-hidden="true">{order.assignedTo.name.trim().charAt(0).toUpperCase()}</span>
          <span><small>Your order is handled by</small><strong>{order.assignedTo.name}</strong></span>
        </p>
      )}

      <div className="timing-row">
        <div className="timing-cell">
          <small><Icon name="clock" size={13} /> {active ? "Waiting" : "Served in"}</small>
          <strong>
            {active
              ? duration(now - placed)
              : order.servedAt ? duration(new Date(order.servedAt).getTime() - placed) : "—"}
          </strong>
        </div>

        <div className="timing-cell">
          <small><Icon name="flame" size={13} /> {active ? "Estimated" : "Estimate was"}</small>
          {!eta ? (
            <strong className="muted-strong">{viewer === "customer" ? "After confirmation" : "Not set"}</strong>
          ) : !active ? (
            <strong>{order.servedAt && new Date(order.servedAt).getTime() <= eta + 60000 ? "On time ✓" : clock(eta)}</strong>
          ) : late ? (
            <strong>{viewer === "customer" ? "Any moment now" : `Late ${duration(-left)}`}</strong>
          ) : (
            <strong>{duration(left)} <span className="eta-at">· {clock(eta)}</span></strong>
          )}
        </div>
      </div>

      {eta && active && (
        <div className="eta-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Time until your food is expected">
          <span style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      {viewer === "customer" && active && !eta && (
        <p className="timing-note">The restaurant will give an estimated time when they confirm your order.</p>
      )}
      {viewer === "customer" && late && (
        <p className="timing-note">Taking a little longer than expected. Thanks for waiting!</p>
      )}
    </div>
  );
}

const PRESETS = [5, 10, 15, 20, 30, 45];

// Change the estimate: "ready in N minutes from now"
export function EtaEditor({ order, onSaved }) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!isActive(order) || !order.assignedTo) return null;

  const left = order.etaAt ? Math.max(0, Math.round((new Date(order.etaAt).getTime() - now) / 60000)) : 0;

  async function save(value) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 240) return setError("Enter whole minutes from 1 to 240");
    setBusy(true);
    setError("");
    try {
      onSaved(await api(`/manage/orders/${order._id}/eta`, "PUT", { minutes: n }));
      setOpen(false);
      setMinutes("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="eta-actions">
        {order.etaAt && (
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => save(left + 5)} title="Add 5 minutes to the estimate">
            +5 min
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={() => { setOpen(true); setMinutes(String(left || 15)); }}>
          <Icon name="clock" size={15} /> {order.etaAt ? "Change time" : "Set estimated time"}
        </button>
        {error && <p className="error small-note" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <form className="eta-editor" onSubmit={(e) => { e.preventDefault(); save(minutes); }}>
      <label className="eta-label" htmlFor={`eta-${order._id}`}>Food reaches the table in</label>
      <div className="eta-chips">
        {PRESETS.map((p) => (
          <button type="button" key={p} className={`chip${String(p) === minutes ? " active" : ""}`} onClick={() => { setMinutes(String(p)); setError(""); }}>
            {p}
          </button>
        ))}
      </div>
      <div className="assign-row">
        <input id={`eta-${order._id}`} type="number" min="1" max="240" step="1" inputMode="numeric" value={minutes} onChange={(e) => { setMinutes(e.target.value); setError(""); }} />
        <span className="muted">min</span>
        <button className="btn small" disabled={busy || !minutes}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn ghost small" onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
      </div>
      {error && <p className="error small-note" role="alert">{error}</p>}
    </form>
  );
}
