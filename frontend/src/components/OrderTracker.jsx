// The 4-step progress bar. Used by the customer AND the admin.

export const STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "served", label: "Served" },
];

export default function OrderTracker({ status }) {
  const current = STEPS.findIndex((s) => s.key === status);

  return (
    <ol className="tracker">
      {STEPS.map((step, i) => {
        // finished steps are green, the current step is yellow
        const done = i < current || status === "served";
        const className = done ? "done" : i === current ? "current" : "";
        return (
          <li key={step.key} className={className}>
            <span className="dot">{done ? "✓" : i + 1}</span>
            <span>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
