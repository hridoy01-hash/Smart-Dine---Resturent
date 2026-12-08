// Opened by a table's QR code: /t/<number>/<secret token>
//   not logged in -> remember the scan (this tab only) and go to login / register
//   logged in     -> the server checks the token and gives a signed table session -> menu
// Scanning another table's QR later simply replaces the session (moving tables).

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout.jsx";
import Icon from "../components/Icon.jsx";
import { api } from "../api.js";
import { getUser } from "../auth.js";
import { savePendingScan, takePendingScan, useTableNote, useTableSession } from "../store.js";

export default function TableScan() {
  const { number, token } = useParams();
  const navigate = useNavigate();
  const [, setSession] = useTableSession();
  const [, setNote] = useTableNote();
  const [error, setError] = useState("");
  const started = useRef(false); // React may run the effect twice in development

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (!token) {
      setError("This link is missing its security code. Please scan the QR code on your table.");
      return;
    }
    if (!getUser("customer")) {
      savePendingScan(number, token);
      navigate("/login", { replace: true });
      return;
    }

    // kept until the answer comes: if the login has expired, the scan survives the trip to the login page
    savePendingScan(number, token);
    api("/tables/verify", "POST", { token, number: Number(number) })
      .then((res) => {
        takePendingScan();
        setNote("");
        setSession({ token: res.session, number: res.table.number, label: res.table.label, status: res.table.status, expiresAt: res.expiresAt });
        // replace: the secret link leaves the browser history
        navigate("/", { replace: true, state: { joinedTable: res.table.number } });
      })
      .catch((err) => {
        if (err.status !== 401) takePendingScan();
        setError(err.message);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AuthLayout title={error ? "Couldn’t verify this table" : `Table ${number}`} subtitle={error ? "" : "Checking your table…"}>
      {error ? (
        <div className="scan-result">
          <span className="scan-icon bad"><Icon name="alert" size={28} /></span>
          <p className="error" role="alert">{error}</p>
          <Link className="btn block" to="/" replace>Browse the menu</Link>
        </div>
      ) : (
        <div className="scan-result" role="status">
          <span className="scan-icon"><Icon name="table" size={28} /></span>
          <p className="muted">One moment, we’re confirming the QR code on your table.</p>
        </div>
      )}
    </AuthLayout>
  );
}
