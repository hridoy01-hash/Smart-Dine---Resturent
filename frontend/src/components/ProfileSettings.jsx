// Profile settings for the customer AND the admin:
// change name, phone number (the login), profile photo link and password.

import { useEffect, useState } from "react";
import { api } from "../api.js";
import { saveLogin } from "../auth.js";
import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";
import { ProfileSkeleton } from "./Skeleton.jsx";

const EMPTY_PW = { currentPassword: "", newPassword: "", confirm: "" };

export default function ProfileSettings({ area }) {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "", avatar: "" });
  const [pw, setPw] = useState(EMPTY_PW);
  const [status, setStatus] = useState({}); // { profileError, profileOk, pwError, pwOk }
  const [saving, setSaving] = useState("");  // "profile" | "password" | ""
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    api("/profile")
      .then((u) => { setUser(u); setForm({ name: u.name, phone: u.phone, avatar: u.avatar || "" }); })
      .catch((e) => setLoadError(e.message));
  }, []);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const updatePw = (field) => (e) => setPw({ ...pw, [field]: e.target.value });

  const changed = user && (form.name.trim() !== user.name || form.phone.trim() !== user.phone || form.avatar.trim() !== (user.avatar || ""));

  async function saveProfile(e) {
    e.preventDefault();
    setStatus({});
    setSaving("profile");
    try {
      const data = await api("/profile", "PUT", form);
      saveLogin(data, area); // new token + name/photo for the header
      setUser(data.user);
      setForm({ name: data.user.name, phone: data.user.phone, avatar: data.user.avatar || "" });
      setStatus({ profileOk: "Profile saved" });
    } catch (err) {
      setStatus({ profileError: err.message });
    } finally {
      setSaving("");
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    setStatus({});
    if (pw.newPassword !== pw.confirm) return setStatus({ pwError: "The new passwords don’t match" });
    setSaving("password");
    try {
      await api("/profile/password", "PUT", { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw(EMPTY_PW);
      setStatus({ pwOk: "Password changed. Use the new password next time you log in." });
    } catch (err) {
      setStatus({ pwError: err.message });
    } finally {
      setSaving("");
    }
  }

  if (loadError) return <p className="error">{loadError}</p>;
  if (!user) return <ProfileSkeleton />;

  const preview = { name: form.name || user.name, avatar: form.avatar.trim() };
  const memberSince = user.createdAt ? new Date(user.createdAt).toLocaleDateString([], { month: "long", year: "numeric" }) : null;

  return (
    <div className="profile-grid">
      {/* left: the profile card */}
      <aside className="panel profile-card">
        <div className="profile-cover" />
        <Avatar user={preview} size={104} className="profile-avatar" />
        <h2>{preview.name}</h2>
        <span className={`role-badge ${user.role}`}>{user.role === "admin" ? "Administrator" : "Customer"}</span>
        <ul className="profile-facts">
          <li><Icon name="phone" size={16} /> {user.phone}</li>
          {memberSince && <li><Icon name="clock" size={16} /> Member since {memberSince}</li>}
        </ul>
      </aside>

      <div className="profile-forms">
        {/* personal details */}
        <form className="panel" onSubmit={saveProfile}>
          <div className="panel-head">
            <span className="panel-icon"><Icon name="user" size={20} /></span>
            <div>
              <h2>Personal details</h2>
              <p className="muted">Your phone number is also your login.</p>
            </div>
          </div>

          <div className="form-grid">
            <label>Full name
              <input value={form.name} onChange={update("name")} required autoComplete="name" />
            </label>
            <label>Phone number
              <input type="tel" value={form.phone} onChange={update("phone")} required autoComplete="tel" />
            </label>
          </div>
          <label>Profile photo link (URL)
            <div className="input-with-preview">
              <Avatar user={preview} size={42} />
              <input type="url" value={form.avatar} onChange={update("avatar")} placeholder="https://example.com/me.jpg" />
            </div>
            <span className="hint">Paste a link to an image. Leave empty to show your initials.</span>
          </label>

          {status.profileError && <p className="error" role="alert">{status.profileError}</p>}
          {status.profileOk && <p className="ok-box" role="status">{status.profileOk}</p>}

          <div className="form-actions">
            <button className="btn" disabled={!changed || saving === "profile"}>{saving === "profile" ? "Saving…" : "Save changes"}</button>
            {changed && (
              <button type="button" className="btn ghost" onClick={() => setForm({ name: user.name, phone: user.phone, avatar: user.avatar || "" })}>
                Reset
              </button>
            )}
          </div>
        </form>

        {/* password */}
        <form className="panel" onSubmit={savePassword}>
          <div className="panel-head">
            <span className="panel-icon gold"><Icon name="lock" size={20} /></span>
            <div>
              <h2>Change password</h2>
              <p className="muted">At least 6 characters.</p>
            </div>
          </div>

          <label>Current password
            <input type="password" value={pw.currentPassword} onChange={updatePw("currentPassword")} required autoComplete="current-password" />
          </label>
          <div className="form-grid">
            <label>New password
              <input type="password" value={pw.newPassword} onChange={updatePw("newPassword")} required minLength={6} autoComplete="new-password" />
            </label>
            <label>Confirm new password
              <input type="password" value={pw.confirm} onChange={updatePw("confirm")} required minLength={6} autoComplete="new-password" />
            </label>
          </div>

          {status.pwError && <p className="error" role="alert">{status.pwError}</p>}
          {status.pwOk && <p className="ok-box" role="status">{status.pwOk}</p>}

          <div className="form-actions">
            <button className="btn" disabled={saving === "password"}>{saving === "password" ? "Updating…" : "Update password"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
