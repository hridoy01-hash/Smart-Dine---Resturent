// Admin › Content: business name, logo, favicon and the home page banner (hero).
// Empty fields use the built-in default. Changes show up for everyone after saving.

import { useEffect, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { DEFAULT_SETTINGS, fetchRawSettings, setSettings } from "../settings.js";

const FIELDS = ["businessName", "logo", "favicon", "heroTitle", "heroText", "heroImage"];
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""]));

const isUrl = (v) => /^https?:\/\/\S+$/i.test(v);

// Shows an image link, or a hint when it is empty / broken
function ImagePreview({ src, className = "", fallback }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (src && isUrl(src) && !failed) return <img className={className} src={src} alt="" onError={() => setFailed(true)} />;
  return <span className={`${className} img-fallback`}>{src && !failed && !isUrl(src) ? "!" : fallback}</span>;
}

function UrlField({ label, value, onChange, placeholder, hint }) {
  const bad = value && !isUrl(value);
  return (
    <label>{label}
      <div className="url-field">
        <input type="url" value={value} onChange={onChange} placeholder={placeholder} aria-invalid={bad || undefined} />
        {value && <button type="button" className="url-clear" onClick={() => onChange({ target: { value: "" } })} aria-label={`Clear ${label}`}><Icon name="close" size={15} /></button>}
      </div>
      <small className={bad ? "field-hint bad" : "field-hint"}>{bad ? "The link must start with http:// or https://" : hint}</small>
    </label>
  );
}

export default function AdminContent() {
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState(null); // what the server has (null = loading)
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchRawSettings()
      .then((s) => { const v = { ...EMPTY, ...pick(s) }; setForm(v); setSaved(v); })
      .catch((e) => { setSaved(EMPTY); setError(e.message); });
  }, []);

  const update = (field) => (e) => { setForm((f) => ({ ...f, [field]: e.target.value })); setMessage(""); };
  const shown = (field) => form[field].trim() || DEFAULT_SETTINGS[field]; // value or default, for the preview
  const changed = saved && FIELDS.some((f) => form[f].trim() !== saved[f]);
  const hasBadUrl = ["logo", "favicon", "heroImage"].some((f) => form[f] && !isUrl(form[f].trim()));

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const body = Object.fromEntries(FIELDS.map((f) => [f, form[f].trim()]));
      const result = await api("/admin/settings", "PUT", body);
      const v = { ...EMPTY, ...pick(result) };
      setForm(v);
      setSaved(v);
      setSettings(result); // header, tab title and favicon update right away
      setMessage("Content saved. Customers see it the next time they open the site.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (saved === null) return <section className="panel"><p className="muted">Loading content…</p></section>;

  return (
    <form onSubmit={handleSave} className="content-form">
      <div className="content-grid">
        {/* ---------- BRANDING ---------- */}
        <section className="panel">
          <div className="panel-head">
            <span className="panel-icon"><Icon name="image" size={20} /></span>
            <div><h2>Branding</h2><p className="muted">Your name and logo in every header, and the browser tab icon.</p></div>
          </div>

          <label>Business name
            <input value={form.businessName} onChange={update("businessName")} placeholder={DEFAULT_SETTINGS.businessName} maxLength={40} />
            <small className="field-hint">Shown next to the logo and in the browser tab. Leave empty for “{DEFAULT_SETTINGS.businessName}”.</small>
          </label>
          <UrlField label="Logo image link" value={form.logo} onChange={update("logo")} placeholder="https://example.com/logo.png" hint="A square image works best. Leave empty for the built-in icon." />
          <UrlField label="Favicon image link" value={form.favicon} onChange={update("favicon")} placeholder="https://example.com/favicon.png" hint="The small icon in the browser tab. A square PNG or ICO, at least 32×32." />

          <p className="preview-label">Preview</p>
          <div className="brand-preview">
            <div className="bp-header">
              {form.logo.trim()
                ? <ImagePreview src={form.logo.trim()} className="bp-logo" fallback="?" />
                : <span className="brand-mark bp-default" aria-hidden="true"><Icon name="menu" size={18} /></span>}
              <strong>{shown("businessName")}</strong>
            </div>
            <div className="bp-tab">
              <ImagePreview src={form.favicon.trim()} className="bp-favicon" fallback="" />
              <span>{shown("businessName")}</span>
              <Icon name="close" size={12} />
            </div>
          </div>
        </section>

        {/* ---------- HERO BANNER ---------- */}
        <section className="panel">
          <div className="panel-head">
            <span className="panel-icon gold"><Icon name="flame" size={20} /></span>
            <div><h2>Home page banner</h2><p className="muted">The big welcome banner at the top of the customer menu.</p></div>
          </div>

          <label>Heading
            <input value={form.heroTitle} onChange={update("heroTitle")} placeholder={DEFAULT_SETTINGS.heroTitle} maxLength={80} />
          </label>
          <label>Description
            <textarea rows={3} value={form.heroText} onChange={update("heroText")} placeholder={DEFAULT_SETTINGS.heroText} maxLength={220} />
            <small className="field-hint">{form.heroText.length}/220</small>
          </label>
          <UrlField label="Banner image link" value={form.heroImage} onChange={update("heroImage")} placeholder="https://example.com/dish.png" hint="Shown in the round frame. Leave empty to show a dish from the menu." />

          <p className="preview-label">Preview</p>
          <div className="hero-preview">
            <div className="hp-text">
              <strong>{shown("heroTitle")}</strong>
              <span>{shown("heroText")}</span>
              <i>Browse the menu</i>
            </div>
            <div className="hp-circle">
              <ImagePreview src={form.heroImage.trim()} className="hp-img" fallback="🍛" />
            </div>
          </div>
        </section>
      </div>

      <div className="content-actions">
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <div className="form-actions">
          {changed && <button type="button" className="btn ghost" onClick={() => { setForm(saved); setMessage(""); }} disabled={saving}>Undo changes</button>}
          <button className="btn" disabled={saving || !changed || hasBadUrl}>{saving ? "Saving…" : "Save content"}</button>
        </div>
      </div>
    </form>
  );
}

function pick(s) {
  return Object.fromEntries(FIELDS.map((f) => [f, (s && s[f]) || ""]));
}
