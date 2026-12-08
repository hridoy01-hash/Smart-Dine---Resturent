import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { saveLogin } from "../auth.js";
import { afterLoginPath, takePendingScan } from "../store.js";
import AuthLayout from "../components/AuthLayout.jsx";

export default function Register() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [scan] = useState(() => takePendingScan({ keep: true })); // came from a table QR?

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api("/register", "POST", { name, phone, password });
      saveLogin(data);
      navigate(afterLoginPath(), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="You only need a name, a phone number and a password.">
      {scan && <p className="scan-note" role="status">Create your account to order from <strong>Table {scan.number}</strong>.</p>}
      <form onSubmit={handleSubmit}>
        <label>Full name
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>Phone number
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" required />
        </label>
        <label>Password (6+ characters)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn block" disabled={loading}>{loading ? "Creating…" : "Create account"}</button>
      </form>
      <p className="switch">Already have an account? <Link to="/login">Log in</Link></p>
    </AuthLayout>
  );
}
