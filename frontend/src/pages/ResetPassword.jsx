// Forgot password: enter your registered phone number and choose a new password.

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import AuthLayout from "../components/AuthLayout.jsx";

export default function ResetPassword() {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/reset-password", "POST", { phone, password });
      // go to the login page and show a message there
      navigate("/login", { state: { message: "Your password was changed. Please log in with your new password." } });
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter the phone number you registered with, then choose a new password.">
      <form onSubmit={handleSubmit}>
        <label>Registered phone number
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" required />
        </label>
        <label>New password (6+ characters)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn block" disabled={loading}>{loading ? "Saving…" : "Set new password"}</button>
      </form>
      <p className="switch"><Link to="/login">Back to log in</Link></p>
    </AuthLayout>
  );
}
