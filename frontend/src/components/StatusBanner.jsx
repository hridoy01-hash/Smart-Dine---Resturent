// The friendly, moving message on a customer's order.
// Each step has its own little animation, so waiting is not boring.

const INFO = {
  placed:    { icon: "🧾", title: "Order sent to the kitchen", text: "Waiting for the kitchen to accept it", dots: true },
  preparing: { icon: "🍳", title: "Your food is being cooked", text: "The chefs are working on it", steam: true },
  ready:     { icon: "🛎️", title: "Your order is ready!", text: "It is coming to your table" },
  served:    { icon: "😋", title: "Enjoy your meal!", text: "We hope you love it" },
};

export default function StatusBanner({ status }) {
  const info = INFO[status];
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
