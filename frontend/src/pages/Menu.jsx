// Customer page: pick dishes, choose your table, place the order.
// The cart, favourites and table are saved per customer (see store.js),
// so they survive a page refresh and are still there days later.

import { useState, useEffect, useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header.jsx";
import FoodPhoto from "../components/FoodPhoto.jsx";
import Icon from "../components/Icon.jsx";
import { MenuSkeleton } from "../components/Skeleton.jsx";
import { api } from "../api.js";
import { SESSION_ENDED, tableHeaders, useAppliedCoupon, useCart, useFavorites, useTableNote, useTableSession } from "../store.js";
import { couponDiscount, couponValue } from "../coupons.js";
import { useSettings } from "../settings.js";
import { percentOff } from "../pricing.js";
import { openQrScanner } from "../components/QrScanner.jsx";

// Card background colour, picked from the category name (no names are hardcoded),
// so a category always gets the same colour, including ones the admin adds later.
const PALETTE = ["#fde3d3", "#fdf0c4", "#dfeafb", "#e4f3df", "#dff3f3", "#f3e3fb", "#fde0ea", "#e8e6fb", "#f6ecdc"];
function tintFor(category) {
  if (!category) return "#eee";
  let h = 0;
  for (const ch of category) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
// What the customer sees about their table
const TABLE_STATUS = {
  available: { label: "Available", tone: "ok" },
  yours: { label: "Booked by you", tone: "ok" },
  booked: { label: "Booked by someone else", tone: "bad" },
  disabled: { label: "Not taking orders", tone: "bad" },
};
const SORTS = {
  recommended: { label: "Recommended", fn: null },
  priceLow: { label: "Price: low to high", fn: (a, b) => a.price - b.price },
  priceHigh: { label: "Price: high to low", fn: (a, b) => b.price - a.price },
  name: { label: "Name: A to Z", fn: (a, b) => a.name.localeCompare(b.name) },
};

function Stepper({ qty, name, onMinus, onPlus, small = false }) {
  return (
    <div className={small ? "stepper small" : "stepper"}>
      <button onClick={onMinus} aria-label={`Remove one ${name}`}><Icon name="minus" size={small ? 14 : 16} strokeWidth={2.4} /></button>
      <strong key={qty} className="bump">{qty}</strong>
      <button className="plus" onClick={onPlus} aria-label={`Add one ${name}`}><Icon name="plus" size={small ? 14 : 16} strokeWidth={2.4} /></button>
    </div>
  );
}

export default function Menu() {
  const [menu, setMenu] = useState(null); // null = loading
  const [categoryList, setCategoryList] = useState(null); // from the admin; null = not loaded
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recommended");
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const { cart, setCart, changeQty, removeItem, clearCart } = useCart();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const [tableSession, setTableSession] = useTableSession(); // set only by scanning the table's QR code
  const [tableNote, setTableNote] = useTableNote();           // why the table session ended (kept by the header's check)
  const navigate = useNavigate();
  const location = useLocation();
  const [joined, setJoined] = useState(() => location.state?.joinedTable || null); // "You're at Table 5" toast
  const site = useSettings(); // hero heading, text and image from Admin › Content
  const [applied, setApplied] = useAppliedCoupon(); // coupon on the cart (saved per customer)
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [applying, setApplying] = useState(false);
  const [note, setNote] = useState(""); // optional instructions for the kitchen

  // Load the menu from the backend once
  useEffect(() => {
    api("/menu").then(setMenu).catch((e) => setError(e.message));
    api("/categories").then((list) => setCategoryList(list.map((c) => c.name))).catch(() => setCategoryList(null));

    // a coupon saved on an earlier visit may have expired or been used up meanwhile
    if (applied) {
      checkCoupon(applied.code)
        .then((c) => setApplied(c))
        .catch((e) => { setApplied(null); setCouponError(e.message); });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Is the code valid for this customer? (the minimum order is checked here in the page,
  // so the coupon can stay on while dishes are added)
  async function checkCoupon(code) {
    const res = await api("/coupons/check", "POST", { code, subtotal: 1e9 });
    return res.coupon;
  }

  async function applyCoupon(code) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return;
    setCouponError("");
    setApplying(true);
    try {
      setApplied(await checkCoupon(clean));
      setCouponInput("");
    } catch (err) {
      setCouponError(err.message);
    } finally {
      setApplying(false);
    }
  }

  // hide the "You're at Table N" message after a few seconds, and drop it from the history entry
  useEffect(() => {
    if (!joined) return;
    navigate(location.pathname + location.hash, { replace: true, state: null });
    const t = setTimeout(() => setJoined(null), 5000);
    return () => clearTimeout(t);
  }, [joined]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drop saved cart items that were removed from the menu or are no longer available
  useEffect(() => {
    if (!menu) return;
    const ok = new Set(menu.filter((m) => m.availability !== "not_available").map((m) => m._id));
    const stale = Object.keys(cart).filter((id) => !ok.has(id));
    if (stale.length) setCart((old) => { const next = { ...old }; stale.forEach((id) => delete next[id]); return next; });
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps

  // Header cart button links to /#cart
  useEffect(() => {
    if (location.hash === "#cart" && menu) document.getElementById("cart")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash, menu]);

  const all = menu || [];

  // Pills: the admin's categories. If the server can't send them, fall back to
  // the categories the dishes use.
  const categories = ["All", ...(categoryList || [...new Set(all.map((m) => m.category).filter(Boolean))])];
  useEffect(() => {
    if (category !== "All" && (categoryList || menu) && !categories.includes(category)) setCategory("All");
  }, [categoryList, menu]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = all.filter((m) =>
      (category === "All" || m.category === category) &&
      (!onlyFavs || favorites.includes(m._id)) &&
      (!q || m.name.toLowerCase().includes(q) || (m.description || "").toLowerCase().includes(q))
    );
    if (SORTS[sort].fn) list = [...list].sort(SORTS[sort].fn);
    return list;
  }, [all, category, onlyFavs, favorites, search, sort]);

  const cartItems = all.filter((m) => cart[m._id]).map((m) => ({ ...m, qty: cart[m._id] }));
  const subtotal = cartItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const count = cartItems.reduce((sum, i) => sum + i.qty, 0);
  const couponOk = applied && subtotal >= (applied.minOrder || 0);
  const discount = couponOk ? couponDiscount(applied, subtotal) : 0;
  const total = Math.round((subtotal - discount) * 100) / 100;

  // Dish shown in the big circle: first one with a photo, otherwise the first dish's emoji
  const featured = all.find((m) => m.image && m.availability !== "not_available") || all[0];

  const tableStatus = tableSession ? TABLE_STATUS[tableSession.status] || TABLE_STATUS.available : null;
  const tableBlocked = !tableSession || tableSession.status === "booked" || tableSession.status === "disabled";

  async function placeOrder() {
    setError("");
    if (!tableSession) return setError("Please scan the QR code on your table to place an order.");
    setPlacing(true);
    try {
      // no table number is sent: the server reads the table from the signed table session
      await api("/orders", "POST", {
        items: cartItems.map((i) => ({ menu_id: i._id, qty: i.qty })),
        coupon_code: couponOk ? applied.code : undefined,
        note: note.trim() || undefined,
      }, tableHeaders(tableSession));
      clearCart();
      setApplied(null);
      setNote("");
      setTableSession((s) => s && { ...s, status: "yours" });
      navigate("/orders", { state: { placed: true } }); // show the progress page
    } catch (err) {
      if (SESSION_ENDED.includes(err.code)) { setTableSession(null); setTableNote(err.message); }
      else if (err.code === "TABLE_BOOKED") { setTableSession((s) => s && { ...s, status: "booked" }); setError(err.message); }
      else if (err.code === "TABLE_DISABLED") { setTableSession((s) => s && { ...s, status: "disabled" }); setError(err.message); }
      else setError(err.message);
      setPlacing(false);
    }
  }

  function emptyMessage() {
    if (onlyFavs && favorites.length === 0) return "No favourites yet. Tap the heart on a dish to save it here.";
    if (search.trim()) return `No dishes match “${search.trim()}”.`;
    if (onlyFavs) return "None of your favourites are in this category.";
    return "No dishes in this category yet.";
  }

  return (
    <>
      <Header />
      <main className="container">
        {joined && (
          <div className="toast" role="status">
            <Icon name="check" size={20} /> <span>Table verified. You’re ordering from Table {joined}.</span>
          </div>
        )}
        <section className="hero">
          <div className="hero-text">
            <h1>{site.heroTitle}</h1>
            <p>{site.heroText}</p>
            <a className="btn hero-btn" href="#menu">Browse the menu</a>
          </div>
          <div className="hero-plate" aria-hidden="true">
            <div className="hero-circle">
              {site.heroImage
                ? <FoodPhoto image={site.heroImage} emoji={featured?.emoji} name="" className="hero-food" />
                : featured
                  ? <FoodPhoto image={featured.image} emoji={featured.emoji} name={featured.name} className="hero-food" />
                  : <span className="food-photo placeholder hero-food">🍛</span>}
            </div>
          </div>
        </section>

        <div className="layout">
          <section id="menu">
            <div className="menu-tools">
              <label className="search-box">
                <Icon name="search" size={18} />
                <input type="search" placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search dishes" />
              </label>
              <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort dishes">
                {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
              </select>
              <button className={onlyFavs ? "fav-filter on" : "fav-filter"} onClick={() => setOnlyFavs((v) => !v)} aria-pressed={onlyFavs}>
                <Icon name="heart" size={18} className={onlyFavs ? "filled" : ""} /> Favorites
                {favorites.length > 0 && <span className="fav-count">{favorites.length}</span>}
              </button>
            </div>

            <div className="pills">
              {categories.map((c) => (
                <button key={c} className={c === category ? "pill active" : "pill"} onClick={(e) => {
                  setCategory(c);
                  // on phones the row scrolls sideways: bring the tapped pill fully into view
                  e.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
                }}>
                  {c}
                </button>
              ))}
            </div>

            {menu === null && !error && <MenuSkeleton count={6} />}
            {menu && shown.length === 0 && <div className="empty-box"><p>{emptyMessage()}</p></div>}
            <div className="menu-grid">
              {shown.map((item, index) => {
                const notAvailable = item.availability === "not_available";
                const late = item.availability === "late";
                const fav = isFavorite(item._id);

                return (
                  <article className={notAvailable ? "dish off" : "dish"} key={item._id} style={{ "--i": index }}>
                    <div className="dish-img" style={{ background: tintFor(item.category) }}>
                      <FoodPhoto image={item.image} emoji={item.emoji} name={item.name} />
                      {late && <span className="tag late">Running late</span>}
                      {notAvailable && <span className="tag off">Not available</span>}
                      {percentOff(item.price, item.comparePrice) && <span className="tag sale">{percentOff(item.price, item.comparePrice)}% off</span>}
                      <button
                        className={fav ? "heart-btn on" : "heart-btn"}
                        onClick={() => toggleFavorite(item._id)}
                        aria-pressed={fav}
                        aria-label={fav ? `Remove ${item.name} from favourites` : `Add ${item.name} to favourites`}
                      >
                        <Icon name="heart" size={18} className={fav ? "filled" : ""} key={String(fav)} />
                      </button>
                    </div>
                    <div className="dish-body">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <div className="dish-foot">
                        <span className="price-stack">
                          <span className="price">৳ {item.price}</span>
                          {percentOff(item.price, item.comparePrice) && (
                            <s className="compare-price" aria-label={`Original price ৳ ${item.comparePrice}`}>৳ {item.comparePrice}</s>
                          )}
                        </span>

                        {notAvailable ? (
                          <button className="btn small pill-btn" disabled>Unavailable</button>
                        ) : cart[item._id] ? (
                          <Stepper qty={cart[item._id]} name={item.name} onMinus={() => changeQty(item._id, -1)} onPlus={() => changeQty(item._id, 1)} />
                        ) : (
                          <button className="btn small pill-btn" onClick={() => changeQty(item._id, 1)}>
                            <Icon name="plus" size={16} strokeWidth={2.4} /> Add
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <aside className="cart" id="cart">
            <h2>Your order</h2>

            {/* the table comes ONLY from the QR code on the table: it can't be picked here */}
            {tableSession ? (
              <div className={`table-lock ${tableStatus.tone}`}>
                <span className="table-lock-icon"><Icon name="lock" size={18} /></span>
                <div>
                  <small>You are ordering from</small>
                  <strong>Table {tableSession.number}{tableSession.label ? <em> · {tableSession.label}</em> : null}</strong>
                </div>
                <span className={`table-pill ${tableStatus.tone}`}>{tableStatus.label}</span>
                <p className="table-lock-note">
                  {tableSession.status === "booked"
                    ? "This table is booked by another customer. Please ask a staff member for a free table and scan its QR code."
                    : tableSession.status === "disabled"
                      ? "This table isn’t taking orders right now. Please ask a staff member."
                      : "Moved to another table? Scan the QR code on your new table."}
                  {" "}<button type="button" className="link-btn" onClick={openQrScanner}>Scan now</button>
                </p>
              </div>
            ) : (
              <div className="table-lock missing" role="status">
                <span className="table-lock-icon"><Icon name="table" size={18} /></span>
                <div>
                  <strong>Please scan the QR code on your table to place an order.</strong>
                  <small>{tableNote || "You can look through the menu and fill your cart now."}</small>
                  <button type="button" className="btn small scan-btn" onClick={openQrScanner}><Icon name="scan" size={16} /> Scan QR code</button>
                </div>
              </div>
            )}

            {cartItems.length === 0 ? (
              <p className="muted empty">Nothing here yet. Tap “Add” on a dish to start your order.</p>
            ) : (
              <ul className="cart-list">
                {cartItems.map((i) => (
                  <li key={i._id}>
                    <span className="cart-thumb"><FoodPhoto image={i.image} emoji={i.emoji} name={i.name} /></span>
                    <div className="cart-info">
                      <strong>{i.name}</strong>
                      <Stepper small qty={i.qty} name={i.name} onMinus={() => changeQty(i._id, -1)} onPlus={() => changeQty(i._id, 1)} />
                    </div>
                    <div className="cart-side">
                      <strong>৳ {i.price * i.qty}</strong>
                      <button className="cart-remove" onClick={() => removeItem(i._id)} aria-label={`Remove ${i.name} from order`}>
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* optional instructions for the kitchen */}
            {cartItems.length > 0 && (
              <label className="cart-note">
                <span className="cart-note-label"><Icon name="edit" size={15} /> Note for the kitchen <em>(optional)</em></span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. No onion, less spicy, bring water first"
                  rows={2}
                  maxLength={300}
                />
                {note.length > 240 && <small className="cart-note-count">{300 - note.length} left</small>}
              </label>
            )}

            {/* coupon */}
            <div className="cart-coupon">
              {applied ? (
                <div className={couponOk ? "applied-coupon" : "applied-coupon waiting"}>
                  <Icon name="ticket" size={18} />
                  <div>
                    <strong>{applied.code}</strong>
                    <small>
                      {couponOk
                        ? `${couponValue(applied)} applied`
                        : `Add ৳ ${Math.ceil(applied.minOrder - subtotal)} more to use this coupon`}
                    </small>
                  </div>
                  <button className="cart-remove" onClick={() => setApplied(null)} aria-label="Remove coupon"><Icon name="close" size={16} /></button>
                </div>
              ) : (
                <form className="coupon-form" onSubmit={(e) => { e.preventDefault(); applyCoupon(couponInput); }}>
                  <input value={couponInput} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(""); }} placeholder="Coupon code" aria-label="Coupon code" maxLength={20} />
                  <button className="btn ghost" disabled={applying || !couponInput.trim()}>{applying ? "…" : "Apply"}</button>
                </form>
              )}
              {couponError && <p className="error coupon-error" role="alert">{couponError}</p>}
              {!applied && <Link to="/coupons" className="see-coupons"><Icon name="ticket" size={15} /> See my coupons</Link>}
            </div>

            <div className="cart-sub"><span>Subtotal</span><span>৳ {subtotal}</span></div>
            {discount > 0 && <div className="cart-sub discount"><span>Discount ({applied.code})</span><span>− ৳ {discount}</span></div>}
            <div className="cart-total"><span>Total</span><strong key={total} className="bump">৳ {total}</strong></div>
            {error && <p className="error" role="alert">{error}</p>}
            {!tableSession ? (
              // no table yet: this button opens the camera to scan the table's QR code
              <button className="btn block cart-place scan-cta" onClick={openQrScanner}>
                <Icon name="scan" size={19} /> Tap to scan your table’s QR code
              </button>
            ) : (
              <button className="btn block cart-place" disabled={cartItems.length === 0 || placing || tableBlocked} onClick={placeOrder}>
                {placing ? "Sending…" : tableBlocked ? "Can’t order from this table" : `Place order · Table ${tableSession.number}`}
              </button>
            )}
          </aside>
        </div>
      </main>

      {/* small bar for phones */}
      {count > 0 && (
        <a className="cart-bar" href="#cart">
          <span>{count} item{count > 1 ? "s" : ""}</span>
          <strong>View order · ৳ {total}</strong>
        </a>
      )}
    </>
  );
}
