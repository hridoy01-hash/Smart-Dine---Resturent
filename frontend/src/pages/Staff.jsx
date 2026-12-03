// Staff dashboard: only orders. No phone numbers, no prices, no menu, no staff list.

import { useNavigate } from "react-router-dom";
import OrdersBoard from "../components/OrdersBoard.jsx";
import { getUser, logout } from "../auth.js";

export default function Staff() {
  const navigate = useNavigate();
  const user = getUser("staff");

  function handleLogout() {
    logout("staff");
    navigate("/staff/login");
  }

  return (
    <>
      <header className="admin-bar">
        <div className="header-inner">
          <span className="brand-light">Corner Table <small>Staff</small></span>
          <div className="header-right">
            <span className="user-chip light">{user?.name}</span>
            <button className="btn ghost small light" onClick={handleLogout}>Log out</button>
          </div>
        </div>
      </header>

      <main className="container">
        <OrdersBoard />
      </main>
    </>
  );
}
