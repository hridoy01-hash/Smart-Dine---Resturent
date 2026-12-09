// Sale price vs compare ("was") price of a dish.

// e.g. percentOff(240, 300) = 20. null when there is no real discount to show.
export function percentOff(price, comparePrice) {
  const p = Number(price), c = Number(comparePrice);
  if (!(p > 0) || !(c > p)) return null;
  return Math.round((1 - p / c) * 100);
}
