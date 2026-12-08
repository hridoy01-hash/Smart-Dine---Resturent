// Saves the customer's cart, favourite dishes and chosen table in localStorage.
//
// Every customer gets their OWN keys (ct_cart_<userId>, ct_fav_<userId> ...),
// so two people sharing one browser never see each other's cart or favourites.
// Because it is localStorage, nothing is lost on a page refresh or when the
// customer comes back days later (on the same browser).

import { useCallback, useEffect, useState } from "react";
import { getUser } from "./auth.js";
import { api } from "./api.js";

const EVENT = "customer-store-updated";

function keyFor(name) {
  const user = getUser("customer");
  return user ? `ct_${name}_${user.id || user.phone}` : null;
}

function read(name, fallback) {
  const key = keyFor(name);
  if (!key) return fallback;
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : JSON.parse(saved);
  } catch {
    return fallback;
  }
}

function write(name, value) {
  const key = keyFor(name);
  if (!key) return;
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: name })); // other components re-read
}

// A piece of state that lives in localStorage and stays in sync across
// components (and other open tabs).
function useStored(name, fallback) {
  const [value, setValue] = useState(() => read(name, fallback));

  useEffect(() => {
    const refresh = () => setValue(read(name, fallback));
    const onLocal = (e) => e.detail === name && refresh();
    window.addEventListener(EVENT, onLocal);
    window.addEventListener("storage", refresh);       // another tab changed it
    window.addEventListener("user-updated", refresh);  // someone else logged in
    return () => {
      window.removeEventListener(EVENT, onLocal);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("user-updated", refresh);
    };
    // fallback is a constant per call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const save = useCallback((next) => {
    const v = typeof next === "function" ? next(read(name, fallback)) : next;
    write(name, v);
    setValue(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  return [value, save];
}

const EMPTY_CART = {};
const EMPTY_FAVS = [];

// Cart: { menuId: qty }
export function useCart() {
  const [cart, setCart] = useStored("cart", EMPTY_CART);

  const changeQty = useCallback((id, change) => {
    setCart((old) => {
      const next = { ...old };
      const qty = (next[id] || 0) + change;
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  }, [setCart]);

  const removeItem = useCallback((id) => {
    setCart((old) => { const next = { ...old }; delete next[id]; return next; });
  }, [setCart]);

  const clearCart = useCallback(() => setCart({}), [setCart]);

  return { cart, setCart, changeQty, removeItem, clearCart };
}

// Favourites: [menuId, ...]
export function useFavorites() {
  const [favorites, setFavorites] = useStored("fav", EMPTY_FAVS);

  const toggleFavorite = useCallback((id) => {
    setFavorites((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  }, [setFavorites]);

  return { favorites, isFavorite: (id) => favorites.includes(id), toggleFavorite };
}

// The coupon applied to the cart: { code, title, type, value, minOrder, maxDiscount, expiresAt } or null
export function useAppliedCoupon() {
  return useStored("coupon", null);
}

// ------------------------- table (from the QR code) -------------------------
// { token, number, label, status, expiresAt } after a QR scan, or null.
// The token is signed by the server, so changing anything here only makes orders fail:
// the server decides the table from the token, never from the browser.

const validSession = (s) => (s && s.token && s.expiresAt > Date.now() ? s : null);

export function useTableSession() {
  const [session, setSession] = useStored("tableSession", null);
  return [validSession(session), setSession];
}

// Why the last table session ended (shown on the menu), e.g. "Your visit at Table 5 has ended…"
export function useTableNote() {
  return useStored("tableNote", "");
}

// Server answers that mean "this table session is over: scan the table's QR code again"
export const SESSION_ENDED = ["NO_TABLE", "TABLE_EXPIRED", "TABLE_INVALID", "TABLE_RELEASED"];

// Keeps the table session in step with the server, on every customer page (used by the header):
// checks every 10 seconds and when the customer comes back to the tab. When the admin completes
// the order or releases the table, the session ends here and the customer must scan again.
export function useTableSessionWatch() {
  const [session, setSession] = useTableSession();
  const [, setNote] = useTableNote();
  const token = session?.token;

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const same = (s) => s && s.token === token;

    const check = () =>
      api("/tables/current", "GET", undefined, { "X-Table-Session": token })
        .then((res) => {
          if (alive) setSession((s) => (same(s) ? { ...s, number: res.table.number, label: res.table.label, status: res.table.status } : s));
        })
        .catch((err) => {
          if (!alive) return;
          if (SESSION_ENDED.includes(err.code)) {
            setSession((s) => (same(s) ? null : s));
            setNote(err.message);
          } else if (err.code === "TABLE_DISABLED") {
            setSession((s) => (same(s) ? { ...s, status: "disabled" } : s));
          }
        });

    check();
    const timer = setInterval(check, 10000);
    const onBack = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Headers for calls that need the verified table (placing an order)
export function tableHeaders(session) {
  return session?.token ? { "X-Table-Session": session.token } : {};
}

// A QR scanned before logging in is kept here (this tab only) until login / register is done
const PENDING = "pending_table_scan";

export function savePendingScan(number, token) {
  sessionStorage.setItem(PENDING, JSON.stringify({ number, token, at: Date.now() }));
}

export function takePendingScan({ keep = false } = {}) {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING) || "null");
    if (!keep) sessionStorage.removeItem(PENDING);
    return p && Date.now() - p.at < 30 * 60 * 1000 ? p : null; // 30 minutes
  } catch {
    return null;
  }
}

// Where to go after login / register: back to the scanned table, or the menu
export function afterLoginPath() {
  const p = takePendingScan();
  return p ? `/t/${encodeURIComponent(p.number)}/${encodeURIComponent(p.token)}` : "/";
}
