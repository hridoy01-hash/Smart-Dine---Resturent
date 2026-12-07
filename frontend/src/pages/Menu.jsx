// Customer page: pick dishes, choose your table, place the order.

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header.jsx";
import FoodPhoto from "../components/FoodPhoto.jsx";
import { MenuSkeleton } from "../components/Skeleton.jsx";
import { api } from "../api.js";

const CATEGORIES = ["All", "Rice", "Chicken", "Fast food", "Noodles", "Drinks"];
const TINTS = { Rice: "#fff1cf", Chicken: "#fde2d8", "Fast food": "#e3ecfb", Noodles: "#e4f3df", Drinks: "#dff3f3" };
const TABLES = [1, 2, 3, 4, 5, 6, 7, 8];

export default function Menu() {
  const [menu, setMenu] = useState(null); // null = loading
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState({});      // example: { "menuId1": 2, "menuId2": 1 }
  const [tableNo, setTableNo] = useState(1);
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const navigate = useNavigate();

  // Load the menu from the backend once
  useEffect(() => {
    api("/menu").then(setMenu).catch((e) => setError(e.message));
  }, []);

  // Add (+1) or remove (-1) one dish
  function changeQty(id, change) {
    const qty = (cart[id] || 0) + change;
    const newCart = { ...cart };
    if (qty <= 0) delete newCart[id];
    else newCart[id] = qty;
    setCart(newCart);
  }

  const all = menu || [];
  const shown = category === "All" ? all : all.filter((m) => m.category === category);
  const cartItems = all.filter((m) => cart[m._id]).map((m) => ({ ...m, qty: cart[m._id] }));
  const total = cartItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const count = cartItems.reduce((sum, i) => sum + i.qty, 0);

  async function placeOrder() {
    setError("");
    setPlacing(true);
    try {
      await api("/orders", "POST", {
        table_no: tableNo,
        items: cartItems.map((i) => ({ menu_id: i._id, qty: i.qty })),
      });
      navigate("/orders", { state: { placed: true } }); // show the progress page
    } catch (err) {
      setError(err.message);
      setPlacing(false);
    }
  }

  return (
    <>
      <Header />
      <main className="container">
        <section className="hero">
          <h1>What would you like to eat?</h1>
          <p>Choose your dishes, pick your table, and we’ll start cooking.</p>
        </section>

        <div className="layout">
          <section>
            <div className="pills">
              {CATEGORIES.map((c) => (
                <button key={c} className={c === category ? "pill active" : "pill"} onClick={() => setCategory(c)}>
                  {c}
                </button>
              ))}
            </div>

            {menu === null && !error && <MenuSkeleton count={6} />}
            {menu && shown.length === 0 && <div className="empty-box"><p>No dishes in this category yet.</p></div>}
            <div className="menu-grid">
              {shown.map((item, index) => {
                const notAvailable = item.availability === "not_available";
                const late = item.availability === "late";

                return (
                  <article className={notAvailable ? "dish off" : "dish"} key={item._id} style={{ "--i": index }}>
                    <div className="dish-img" style={{ background: TINTS[item.category] || "#eee" }}>
                      <FoodPhoto image={item.image} emoji={item.emoji} name={item.name} />
                      {late && <span className="tag late">Running late</span>}
                      {notAvailable && <span className="tag off">Not available</span>}
                    </div>
                    <div className="dish-body">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <div className="dish-foot">
                        <span className="price">৳ {item.price}</span>

                        {notAvailable ? (
                          <button className="btn small" disabled>Unavailable</button>
                        ) : cart[item._id] ? (
                          <div className="stepper">
                            <button onClick={() => changeQty(item._id, -1)} aria-label={`Remove one ${item.name}`}>−</button>
                            <strong key={cart[item._id]} className="bump">{cart[item._id]}</strong>
                            <button className="plus" onClick={() => changeQty(item._id, 1)} aria-label={`Add one ${item.name}`}>+</button>
                          </div>
                        ) : (
                          <button className="btn small" onClick={() => changeQty(item._id, 1)}>Add</button>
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
                    <span className="item-line"><FoodPhoto image={i.image} emoji={i.emoji} name={i.name} className="tiny" /> {i.name} <small>× {i.qty}</small></span>
                    <span>৳ {i.price * i.qty}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="cart-total"><span>Total</span><strong key={total} className="bump">৳ {total}</strong></div>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn block" disabled={cartItems.length === 0 || placing} onClick={placeOrder}>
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
