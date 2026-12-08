// The friendly, moving message on a customer's order.
// Each step has its own little animation, so waiting is not boring.

const INFO = {
  placed:    { icon: "🧾", title: "Order received", text: "Waiting for the restaurant to confirm it", dots: true },
  approved:  { icon: "✅", title: "Order confirmed", text: "The kitchen will start on it soon", dots: true },
  preparing: { icon: "🍳", title: "Your food is being cooked", text: "The chefs are working on it", steam: true },
  ready:     { icon: "🛎️", title: "Your order is ready!", text: "It is coming to your table" },
  served:    { icon: "😋", title: "Enjoy your meal!", text: "We hope you love it" },
};

// approved = the admin has accepted the order and given it to a staff member
export default function StatusBanner({ status, approved = false }) {
  const info = INFO[status === "placed" && approved ? "approved" : status];
  if (!info) return null;

  return (
    <div className={`status-banner ${status}`} role="status">
      <span className="banner-icon" aria-hidden="true">
        {info.icon}
        {info.steam && <i className="steam"><b /><b /><b /></i>}
      </span>
      <div className="banner-text">
        <strong>{info.title}</strong>
        <span>
          {info.text}
          {info.dots && <span className="dots" aria-hidden="true"><i /><i /><i /></span>}
        </span>
      </div>
    </div>
  );
}
