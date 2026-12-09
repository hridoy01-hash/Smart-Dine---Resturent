// Super admin dashboard: a left sidebar (like a professional admin panel) and the content on the right.
// Sections: Orders, Analytics, Tables & QR codes, Menu, Customers, Staff, Coupons & discounts, Content, Profile.
// The open section is kept in the address (?tab=menu) so a refresh stays on it.
//
// Desktop: the sidebar can be collapsed to icons only.
// Phone:   the sidebar slides in from the left (hamburger button).

import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import OrdersBoard from "../components/OrdersBoard.jsx";
import AdminAnalytics from "../components/AdminAnalytics.jsx";
import AdminMenu from "../components/AdminMenu.jsx";
import AdminCustomers from "../components/AdminCustomers.jsx";
import AdminStaff from "../components/AdminStaff.jsx";
import ProfileSettings from "../components/ProfileSettings.jsx";
import Avatar from "../components/Avatar.jsx";
import Icon from "../components/Icon.jsx";
import { BrandMark } from "../components/Header.jsx";
import AdminContent from "../components/AdminContent.jsx";
import AdminCoupons from "../components/AdminCoupons.jsx";
import AdminTables from "../components/AdminTables.jsx";
import { useSettings } from "../settings.js";
import { useConfirm } from "../components/ConfirmDialog.jsx";
import { logout, useUser } from "../auth.js";
import LiveNotifier from "../components/LiveNotifier.jsx";
import { useLiveStatus } from "../socket.js";

const SECTIONS = [
  { key: "orders", label: "Orders", icon: "orders", group: "Operations", sub: "Every table’s order, live" },
  { key: "analytics", label: "Analytics", icon: "chart", group: "Operations", sub: "Sales, top dishes and ratings" },
  { key: "tables", label: "Tables & QR codes", icon: "table", group: "Operations", sub: "Every table’s QR code, who is sitting where, and freeing tables" },
  { key: "menu", label: "Menu", icon: "menu", group: "Manage", sub: "Add, edit and price your dishes" },
  { key: "customers", label: "Customers", icon: "users", group: "Manage", sub: "Who orders, how often and how much" },
  { key: "staff", label: "Staff", icon: "staff", group: "Manage", sub: "Kitchen and floor accounts" },
  { key: "coupons", label: "Coupons & discounts", icon: "ticket", group: "Manage", sub: "Coupon codes for everyone or chosen customers, and every discount given" },
  { key: "content", label: "Content", icon: "image", group: "Manage", sub: "Business name, logo, favicon and the home page banner" },
  { key: "profile", label: "Profile settings", icon: "settings", group: "Account", sub: "Your phone, password and photo" },
];
const GROUPS = ["Operations", "Manage", "Account"];

function readCollapsed() {
  try { return localStorage.getItem("admin_sidebar_collapsed") === "1"; } catch { return false; }
}

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.find((s) => s.key === params.get("tab")) || SECTIONS[0];
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useUser("admin");
  const { businessName } = useSettings();
  const live = useLiveStatus();

  function open(key) {
    setParams({ tab: key });
    setMobileOpen(false);
    window.scrollTo({ top: 0 });
  }

  function toggleCollapsed() {
    setCollapsed((c) => {
      try { localStorage.setItem("admin_sidebar_collapsed", c ? "0" : "1"); } catch { /* ignore */ }
      return !c;
    });
  }

  // Escape closes the phone sidebar, and the page behind it doesn't scroll
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [mobileOpen]);

  async function handleLogout() {
    const ok = await confirm({ title: "Log out of admin?", message: "You will need your phone number and password to come back.", confirmLabel: "Log out", cancelLabel: "Stay", icon: "logout", tone: "neutral" });
    if (!ok) return;
    logout("admin");
    navigate("/admin/login");
  }

  const today = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className={`admin-shell ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
      <aside className="sidebar" aria-label="Admin navigation">
        <div className="sb-top">
          <div className="sb-brand">
            <BrandMark light />
            <div className="sb-brand-text"><strong>{businessName}</strong><small>Admin panel</small></div>
          </div>
          <button className="icon-btn dark sb-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><Icon name="close" size={20} /></button>
        </div>

        <nav className="sb-nav">
          {GROUPS.map((g) => (
            <div className="sb-group" key={g}>
              <span className="sb-group-label">{g}</span>
              {SECTIONS.filter((s) => s.group === g).map((s) => (
                <button
                  key={s.key}
                  className={section.key === s.key ? "sb-link active" : "sb-link"}
                  onClick={() => open(s.key)}
                  aria-current={section.key === s.key ? "page" : undefined}
                  title={collapsed ? s.label : undefined}
                >
                  <Icon name={s.icon} size={20} />
                  <span className="sb-text">{s.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sb-bottom">
          <button className="sb-user" onClick={() => open("profile")} title={collapsed ? user?.name : undefined}>
            <Avatar user={user} size={38} />
            <span className="sb-text sb-user-text"><strong>{user?.name}</strong><small>{user?.phone}</small></span>
          </button>
          <button className="sb-link logout" onClick={handleLogout} title={collapsed ? "Log out" : undefined}>
            <Icon name="logout" size={20} /><span className="sb-text">Log out</span>
          </button>
          <button className="sb-collapse" onClick={toggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={16} />
          </button>
        </div>
      </aside>

      <div className="sb-backdrop" onClick={() => setMobileOpen(false)} />

      <div className="admin-main">
        <header className="topbar">
          <button className="icon-btn topbar-burger" onClick={() => setMobileOpen(true)} aria-label="Open menu" aria-expanded={mobileOpen}>
            <Icon name="bars" size={22} />
          </button>
          <div className="topbar-title">
            <span className="crumbs">Admin <Icon name="chevronRight" size={12} /> {section.group}</span>
            <h1>{section.label}</h1>
          </div>
          <div className="topbar-right">
            <span className={`live-pill light${live ? "" : " offline"}`} title={live ? "Orders update live" : "Reconnecting to the server…"}>
              <i className="live-dot" /> {live ? "Live" : "Reconnecting…"}
            </span>
            <span className="topbar-date">{today}</span>
            <button className="topbar-avatar" onClick={() => open("profile")} aria-label="Profile settings">
              <Avatar user={user} size={36} />
            </button>
          </div>
        </header>

        <LiveNotifier role="admin" onOpen={() => open("orders")} />
        <main className="admin-content" key={section.key}>
          <p className="section-sub muted">{section.sub}</p>
          {section.key === "orders" && <OrdersBoard canCancel canInvoice canAssign canComplete storageKey="adminOrders" showTitle={false} />}
          {section.key === "analytics" && <AdminAnalytics />}
          {section.key === "tables" && <AdminTables />}
          {section.key === "menu" && <AdminMenu />}
          {section.key === "customers" && <AdminCustomers />}
          {section.key === "staff" && <AdminStaff />}
          {section.key === "coupons" && <AdminCoupons />}
          {section.key === "content" && <AdminContent />}
          {section.key === "profile" && <ProfileSettings area="admin" />}
        </main>
      </div>
    </div>
  );
}
