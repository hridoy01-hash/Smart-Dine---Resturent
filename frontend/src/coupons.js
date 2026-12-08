// Coupon helpers shared by the customer and admin pages.
// couponDiscount() uses the same maths as the server (the server always has the final word).

export function couponDiscount(c, subtotal) {
  if (!c) return 0;
  let d = c.type === "percent" ? Math.round((subtotal * c.value) / 100) : c.value;
  if (c.type === "percent" && c.maxDiscount > 0) d = Math.min(d, c.maxDiscount);
  return Math.round(Math.max(0, Math.min(d, subtotal)) * 100) / 100;
}

// "15% off (up to ৳ 100)" or "৳ 50 off"
export function couponValue(c) {
  if (c.type === "percent") return `${c.value}% off${c.maxDiscount > 0 ? ` (up to ৳ ${c.maxDiscount})` : ""}`;
  return `৳ ${c.value} off`;
}

export function formatDate(d) {
  return new Date(d).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

// "Min. order ৳ 300 · Valid until 31 Dec 2026"
export function couponTerms(c) {
  const parts = [];
  if (c.minOrder > 0) parts.push(`Min. order ৳ ${c.minOrder}`);
  parts.push(c.expiresAt ? `Valid until ${formatDate(c.expiresAt)}` : "No expiry");
  return parts.join(" · ");
}
