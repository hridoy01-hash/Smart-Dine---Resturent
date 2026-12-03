// Super admin dashboard with 5 sections: Orders, Analytics, Menu, Customers, Staff.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import OrdersBoard from "../components/OrdersBoard.jsx";
import AdminAnalytics from "../components/AdminAnalytics.jsx";
import AdminMenu from "../components/AdminMenu.jsx";
import AdminCustomers from "../components/AdminCustomers.jsx";
import AdminStaff from "../components/AdminStaff.jsx";
import { getUser, logout } from "../auth.js";

const SECTIONS = [
  { key: "orders", label: "Orders" },
  { key: "analytics", label: "Analytics" },
  { key: "menu", label: "Menu" },
  { key: "customers", label: "Customers" },
  { key: "staff", label: "Staff" },
];

export default function Admin() {
  const [section, setSection] = useState("orders");
  const navigate = useNavigate();
  const user = getUser("admin");

  function handleLogout() {
    logout("admin");
    navigate("/admin/login");
  }

  return (
    <>
      <header className="admin-bar">
        <div className="header-inner">
          <span className="brand-light">Corner Table <small>Admin</small></span>
          <div className="header-right">
            <span className="user-chip light">{user?.name}</span>
            <button className="btn ghost small light" onClick={handleLogout}>Log out</button>
          </div>
        </div>
        <nav className="admin-tabs">
          {SECTIONS.map((s) => (
            <button key={s.key} className={section === s.key ? "active" : ""} onClick={() => setSection(s.key)}>
              {s.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="container">
        {section === "orders" && <OrdersBoard canCancel />}
        {section === "analytics" && <AdminAnalytics />}
        {section === "menu" && <AdminMenu />}
        {section === "customers" && <AdminCustomers />}
        {section === "staff" && <AdminStaff />}
      </main>
    </>
  );
}
