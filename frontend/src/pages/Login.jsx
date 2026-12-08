import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { saveLogin } from "../auth.js";
import { afterLoginPath, takePendingScan } from "../store.js";
import AuthLayout from "../components/AuthLayout.jsx";

// One login page used 3 times:
//   <Login area="customer" />   /login
//   <Login area="staff" />      /staff/login
//   <Login area="admin" />      /admin/login

const TEXT = {
  customer: { title: "Welcome back", subtitle: "Log in with your phone number." },
  staff: { title: "Staff login", subtitle: "Use the phone number and password from your manager." },
  admin: { title: "Admin login", subtitle: "Use your admin phone number and password." },
};

const WRONG_PAGE = {
  customer: "This is not a customer account. Please use the staff or admin login page.",
  staff: "This is not a staff account.",
  admin: "This is not an admin account.",
};

const HOME = { customer: "/", staff: "/staff", admin: "/admin" };

export default function Login({ area = "customer" }) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const notice = useLocation().state?.message; // set by the reset password page
  const [scan] = useState(() => (area === "customer" ? takePendingScan({ keep: true }) : null)); // came from a table QR?

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api("/login", "POST", { phone, password });

      // The account type must match this login page
      if (data.user.role !== area) throw new Error(WRONG_PAGE[area]);

      saveLogin(data, area);
      navigate(area === "customer" ? afterLoginPath() : HOME[area], { replace: area === "customer" });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout admin={area !== "customer"} title={TEXT[area].title} subtitle={TEXT[area].subtitle}>
      {notice && area === "customer" && <p className="ok" role="status">{notice}</p>}
      {scan && <p className="scan-note" role="status">Log in to order from <strong>Table {scan.number}</strong>.</p>}
      <form onSubmit={handleSubmit}>
        <label>Phone number
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" required />
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {area === "customer" && <div className="forgot"><Link to="/reset-password">Forgot password?</Link></div>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn block" disabled={loading}>{loading ? "Logging in…" : "Log in"}</button>
      </form>
      {area === "customer" && <p className="switch">New here? <Link to="/register">Create an account</Link></p>}
    </AuthLayout>
  );
}
