// Customer page: pick dishes, choose your table, place the order.
// The cart, favourites and table are saved per customer (see store.js),
// so they survive a page refresh and are still there days later.

import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header.jsx";
import FoodPhoto from "../components/FoodPhoto.jsx";
import Icon from "../components/Icon.jsx";
import { MenuSkeleton } from "../components/Skeleton.jsx";
import { api } from "../api.js";
import { useCart, useFavorites, useTable } from "../store.js";

const CATEGORIES = ["All", "Rice", "Chicken", "Fast food", "Noodles", "Drinks"];
const TINTS = { Rice: "#fde3d3", Chicken: "#fdf0c4", "Fast food": "#dfeafb", Noodles: "#e4f3df", Drinks: "#dff3f3" };
const TABLES = [1, 2, 3, 4, 5, 6, 7, 8];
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
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recommended");
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const { cart, setCart, changeQty, removeItem, clearCart } = useCart();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const [tableNo, setTableNo] = useTable();
  const navigate = useNavigate();
  const location = useLocation();

  // Load the menu from the backend once
  useEffect(() => {
    api("/menu").then(setMenu).catch((e) => setError(e.message));
  }, []);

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
  const total = cartItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const count = cartItems.reduce((sum, i) => sum + i.qty, 0);

  // Dish shown in the big circle: first one with a photo, otherwise the first dish's emoji
  const featured = all.find((m) => m.image && m.availability !== "not_available") || all[0];

  async function placeOrder() {
    setError("");
    setPlacing(true);
    try {
      await api("/orders", "POST", {
        table_no: tableNo,
        items: cartItems.map((i) => ({ menu_id: i._id, qty: i.qty })),
      });
      clearCart();
      navigate("/orders", { state: { placed: true } }); // show the progress page
    } catch (err) {
      setError(err.message);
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
        <section className="hero">
          <div className="hero-text">
            <h1>What would you like to eat?</h1>
            <p>Choose your dishes, pick your table, and we’ll start cooking.</p>
            <a className="btn hero-btn" href="#menu">Browse the menu</a>
          </div>
          <div className="hero-plate" aria-hidden="true">
            <div className="hero-circle">
              {featured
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
              {CATEGORIES.map((c) => (
                <button key={c} className={c === category ? "pill active" : "pill"} onClick={() => setCategory(c)}>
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
                    <div className="dish-img" style={{ background: TINTS[item.category] || "#eee" }}>
                      <FoodPhoto image={item.image} emoji={item.emoji} name={item.name} />
                      {late && <span className="tag late">Running late</span>}
                      {notAvailable && <span className="tag off">Not available</span>}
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
                        <span className="price">৳ {item.price}</span>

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

            <label>Your table
              <select value={tableNo} onChange={(e) => setTableNo(Number(e.target.value))}>
                {TABLES.map((t) => <option key={t} value={t}>Table {t}</option>)}
              </select>
            </label>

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

            <div className="cart-sub"><span>Subtotal</span><span>৳ {total}</span></div>
            <div className="cart-total"><span>Total</span><strong key={total} className="bump">৳ {total}</strong></div>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn block cart-place" disabled={cartItems.length === 0 || placing} onClick={placeOrder}>
              {placing ? "Sending…" : "Place order"}
            </button>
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
