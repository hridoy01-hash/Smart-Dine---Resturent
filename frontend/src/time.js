// One time format for the whole app: 12-hour clock with AM/PM ("10:20 PM"),
// whatever the phone or computer's own clock setting is.

const LOCALE = "en-US";

// "10:20 PM"
export const fmtTime = (d) =>
  new Date(d).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit", hour12: true });

// "Dec 9, 10:20 PM"
export const fmtDateTime = (d) =>
  new Date(d).toLocaleString(LOCALE, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

// "Dec 9, 2026, 10:20 PM"
export const fmtDateTimeYear = (d) =>
  new Date(d).toLocaleString(LOCALE, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
