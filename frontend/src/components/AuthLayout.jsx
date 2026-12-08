// The two-column layout shared by the login and register pages.

import { BrandMark } from "./Header.jsx";
import { useSettings } from "../settings.js";

export default function AuthLayout({ admin, title, subtitle, children }) {
  const { businessName } = useSettings();
  return (
    <div className="auth">
      <div className={admin ? "auth-side admin" : "auth-side"}>
        <span className="brand-light auth-brand"><BrandMark light /> {businessName}</span>
        <div>
          <h1>{admin ? "Run the kitchen, one order at a time." : "Order from your table."}</h1>
          <p>
            {admin
              ? "See every table's order and move it from placed to served."
              : "Pick your dishes, send them to the kitchen and follow your order live."}
          </p>
        </div>
      </div>

      <div className="auth-form-wrap">
        <div className="auth-form">
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
