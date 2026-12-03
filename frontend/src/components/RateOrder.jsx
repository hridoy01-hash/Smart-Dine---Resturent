// The rating box a customer sees after their order is served.
// 1 to 5 stars + an optional message.

import { useState } from "react";
import { api } from "../api.js";

export default function RateOrder({ order, onSaved }) {
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (rating === 0) {
      setError("Please tap a star to give your rating");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const updated = await api(`/orders/${order._id}/rating`, "PUT", { rating, feedback });
      onSaved(updated); // tell the page, so it shows the saved rating
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="rate-box" onSubmit={handleSubmit}>
      <h4>How was your order?</h4>

      <div className="star-picker">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            className={n <= rating ? "on" : ""}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={n === rating}
            onClick={() => setRating(n)}
          >
            ★
          </button>
        ))}
      </div>

      <textarea
        placeholder="Tell us more (optional)"
        maxLength={500}
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
      />

      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={saving}>{saving ? "Sending…" : "Send rating"}</button>
    </form>
  );
}
