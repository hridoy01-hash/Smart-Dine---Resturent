// Customer header: glass bar with logo, navigation and an account menu.
// On phones the navigation folds into a slide-down sheet.

import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { logout, useUser } from "../auth.js";
import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";

const LINKS = [
  { to: "/", label: "Menu", icon: "menu", end: true },
  { to: "/orders", label: "My orders", icon: "bag" },
  { to: "/profile", label: "Profile", icon: "settings" },
];

export function BrandMark({ light = false }) {
  return (
    <span className={light ? "brand-mark light" : "brand-mark"} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 2v8a2 2 0 0 0 2 2v10M11 2v6a2 2 0 0 1-2 2M7 2v0M17 2c-1.7 0-3 2-3 5s1.3 4 3 4v11" />
      </svg>
    </span>
  );
}

export default function Header() {
  const user = useUser("customer");
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);   // phone sheet
  const [accountOpen, setAccountOpen] = useState(false); // desktop dropdown
  const [scrolled, setScrolled] = useState(false);
  const accountRef = useRef(null);

  // close menus when the page changes
  useEffect(() => { setMenuOpen(false); setAccountOpen(false); }, [location.pathname]);

  // stronger shadow once the page is scrolled
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // click outside / Escape closes the account dropdown
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e) => { if (!accountRef.current?.contains(e.target)) setAccountOpen(false); };
    const onKey = (e) => e.key === "Escape" && setAccountOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [accountOpen]);

  function handleLogout() {
    logout("customer");
    navigate("/login");
  }

  const firstName = user?.name?.split(" ")[0] || "Guest";

  return (
    <header className={`c-header ${scrolled ? "scrolled" : ""} ${menuOpen ? "open" : ""}`}>
      <div className="c-header-inner">
        <Link to="/" className="c-brand">
          <BrandMark />
          <span>Corner Table</span>
        </Link>

        <nav className="c-nav" aria-label="Main">
          {LINKS.slice(0, 2).map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className="c-link">
              <Icon name={l.icon} size={18} /> {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="c-right">
          <div className="c-account" ref={accountRef}>
            <button className="c-account-btn" onClick={() => setAccountOpen((o) => !o)} aria-expanded={accountOpen} aria-haspopup="menu">
              <Avatar user={user} size={34} />
              <span className="c-account-name">{firstName}</span>
              <Icon name="chevronDown" size={16} className={accountOpen ? "rot" : ""} />
            </button>
            {accountOpen && (
              <div className="dropdown" role="menu">
                <div className="dropdown-head">
                  <Avatar user={user} size={42} />
                  <div><strong>{user?.name}</strong><small>{user?.phone}</small></div>
                </div>
                <Link to="/profile" className="dropdown-item" role="menuitem"><Icon name="settings" size={18} /> Profile settings</Link>
                <Link to="/orders" className="dropdown-item" role="menuitem"><Icon name="bag" size={18} /> My orders</Link>
                <button className="dropdown-item danger" role="menuitem" onClick={handleLogout}><Icon name="logout" size={18} /> Log out</button>
              </div>
            )}
          </div>

          <button className="icon-btn c-burger" onClick={() => setMenuOpen((o) => !o)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen}>
            <Icon name={menuOpen ? "close" : "bars"} size={22} />
          </button>
        </div>
      </div>

      {/* phone sheet */}
      <div className="c-sheet" hidden={!menuOpen}>
        <div className="c-sheet-user">
          <Avatar user={user} size={46} />
          <div><strong>{user?.name}</strong><small>{user?.phone}</small></div>
        </div>
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className="c-sheet-link">
            <Icon name={l.icon} size={20} /> {l.label}
          </NavLink>
        ))}
        <button className="c-sheet-link danger" onClick={handleLogout}><Icon name="logout" size={20} /> Log out</button>
      </div>
      {menuOpen && <div className="c-sheet-backdrop" onClick={() => setMenuOpen(false)} />}
    </header>
  );
}
