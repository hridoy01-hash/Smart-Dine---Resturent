import { Link, useNavigate } from "react-router-dom";
import { getUser, logout } from "../auth.js";

// Customer header: logo on the left, orders + logout on the right.
export default function Header() {
  const user = getUser();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="brand">Corner Table</Link>
        <div className="header-right">
          <Link to="/orders">My orders</Link>
          <span className="user-chip">{user?.name}</span>
          <button className="btn ghost small" onClick={handleLogout}>Log out</button>
        </div>
      </div>
    </header>
  );
}
