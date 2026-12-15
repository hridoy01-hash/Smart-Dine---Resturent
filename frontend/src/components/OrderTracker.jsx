// The order progress. Used by the customer AND by the admin / staff.
//   placed -> confirmed (admin approved) -> preparing -> ready -> served -> completed (paid)
//
// Compact on purpose (it has to look good on a small phone):
//   - a headline with the step the order is on now and the time it got there
//   - a rail of 6 icons (green = done, yellow = now, grey = still to come)
//   - "Timeline" opens the full list with every step's time

import { useState } from "react";
import Icon from "./Icon.jsx";
import { fmtTime } from "../time.js";

// The 4 kitchen statuses (used for the filter tabs on the orders board)
export const STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "served", label: "Served" },
];

const FULL_STEPS = [
  { key: "placed", label: "Order placed", short: "Placed", icon: "receipt", at: (o) => o.createdAt },
  { key: "confirmed", label: "Confirmed", short: "Accepted", icon: "check", at: (o) => o.assignedAt },
  { key: "preparing", label: "Preparing", short: "Cooking", icon: "flame", at: (o) => o.preparingAt },
  { key: "ready", label: "Ready", short: "Ready", icon: "bag", at: (o) => o.readyAt },
  { key: "served", label: "Served", short: "Served", icon: "table", at: (o) => o.servedAt },
  { key: "completed", label: "Completed", short: "Paid", icon: "heart", at: (o) => o.completedAt },
];

// How far the order has come (index in FULL_STEPS)
function reached(order) {
  if (order.completedAt) return 5;
  const byStatus = { placed: order.assignedAt ? 1 : 0, preparing: 2, ready: 3, served: 4 };
  return byStatus[order.status] ?? 0;
}

const clock = fmtTime;

export default function OrderTracker({ order }) {
  const [open, setOpen] = useState(false);
  const r = reached(order);
  const finished = r >= 4; // served or completed: nothing is "in progress" any more
  const now = FULL_STEPS[r];
  const next = FULL_STEPS[r + 1];
  const nowAt = now.at(order);
  const pct = (r / (FULL_STEPS.length - 1)) * 100;

  return (
    <div className={`trk${finished ? " finished" : ""}`}>
      <div className="trk-head">
        <div className="trk-now">
          <small>Step {r + 1} of {FULL_STEPS.length}</small>
          <strong>{now.label}{nowAt && <time> · {clock(nowAt)}</time>}</strong>
        </div>
        {next ? (
          <span className="trk-next">Next: <b>{next.label}</b></span>
        ) : (
          <span className="trk-next done"><Icon name="check" size={13} /> All done</span>
        )}
      </div>

      <ol className="trk-rail" style={{ "--trk-fill": `${pct}%` }} aria-label={`Order progress: ${now.label}`}>
        {FULL_STEPS.map((step, i) => {
          const done = i < r || (i === r && finished);
          const state = done ? "done" : i === r ? "current" : "todo";
          return (
            <li key={step.key} className={state} title={step.label}>
              <span className="trk-dot"><Icon name={done ? "check" : step.icon} size={14} /></span>
              <span className="trk-label">{step.short}</span>
              <span className="sr-only">{done ? " (done)" : i === r ? " (now)" : ""}</span>
            </li>
          );
        })}
      </ol>

      <button type="button" className="trk-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide timeline" : "View timeline"} <span className={`chev${open ? " up" : ""}`} aria-hidden="true">›</span>
      </button>

      {open && (
        <ol className="trk-timeline">
          {FULL_STEPS.map((step, i) => {
            const done = i < r || (i === r && finished);
            const state = done ? "done" : i === r ? "current" : "todo";
            const at = i <= r && step.at(order);
            return (
              <li key={step.key} className={state}>
                <span className="tl-dot" aria-hidden="true" />
                <span className="tl-label">{step.label}</span>
                <span className="tl-time">{at ? clock(at) : state === "current" ? "Now" : i <= r ? "—" : "Pending"}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
