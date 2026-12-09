// The order progress bar. Used by the customer AND by the admin / staff.
//   placed -> confirmed (admin approved) -> preparing -> ready -> served -> completed (paid)
// Each reached step shows the time it happened (older orders may not have every time).

// The 4 kitchen statuses (used for the filter tabs on the orders board)
export const STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "served", label: "Served" },
];

const FULL_STEPS = [
  { key: "placed", label: "Placed", at: (o) => o.createdAt },
  { key: "confirmed", label: "Confirmed", at: (o) => o.assignedAt },
  { key: "preparing", label: "Preparing", at: (o) => o.preparingAt },
  { key: "ready", label: "Ready", at: (o) => o.readyAt },
  { key: "served", label: "Served", at: (o) => o.servedAt },
  { key: "completed", label: "Completed", at: (o) => o.completedAt },
];

// How far the order has come (index in FULL_STEPS)
function reached(order) {
  if (order.completedAt) return 5;
  const byStatus = { placed: order.assignedAt ? 1 : 0, preparing: 2, ready: 3, served: 4 };
  return byStatus[order.status] ?? 0;
}

const clock = (d) => new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function OrderTracker({ order }) {
  const r = reached(order);

  return (
    <ol className="tracker six">
      {FULL_STEPS.map((step, i) => {
        // finished steps are green, the step the order is on now is yellow
        const done = i < r || (i === r && (step.key === "served" || step.key === "completed"));
        const className = done ? "done" : i === r ? "current" : "";
        const at = i <= r && step.at(order);
        return (
          <li key={step.key} className={className}>
            <span className="dot">{done ? "✓" : i + 1}</span>
            <span className="step-label">{step.label}</span>
            {at && <time className="step-time">{clock(at)}</time>}
          </li>
        );
      })}
    </ol>
  );
}
