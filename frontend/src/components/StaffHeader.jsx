// Staff header: dark kitchen-display bar with a live indicator and clock.

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { logout, useUser } from "../auth.js";
import { useConfirm } from "./ConfirmDialog.jsx";
import Avatar from "./Avatar.jsx";
import Icon from "./Icon.jsx";
import { BrandMark } from "./Header.jsx";
import { useSettings } from "../settings.js";
import { useLiveStatus } from "../socket.js";

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="s-clock">
      <Icon name="clock" size={16} />
      {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      <small>{now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}</small>
    </span>
  );
}

export default function StaffHeader() {
  const user = useUser("staff");
  const { businessName } = useSettings();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const live = useLiveStatus();

  async function handleLogout() {
    const ok = await confirm({
      title: "Log out?",
      message: "You will stop seeing new orders on this screen until you log in again.",
      confirmLabel: "Log out",
      cancelLabel: "Stay",
      icon: "logout",
      tone: "neutral",
    });
    if (!ok) return;
    logout("staff");
    navigate("/staff/login");
  }

  return (
    <header className="s-header">
      <div className="s-header-inner">
        <div className="s-brand">
          <BrandMark light />
          <div>
            <strong>{businessName}</strong>
            <span className="s-role">Kitchen</span>
          </div>
        </div>

        <div className="s-center">
          <span className={`live-pill${live ? "" : " offline"}`} title={live ? "New orders appear instantly" : "Reconnecting to the server…"}>
            <i className="live-dot" /> {live ? "Live orders" : "Reconnecting…"}
          </span>
          <Clock />
        </div>

        <div className="s-right">
          <div className="s-user">
            <Avatar user={user} size={36} />
            <div className="s-user-text">
              <strong>{user?.name}</strong>
              <small>Staff on duty</small>
            </div>
          </div>
          <button className="icon-btn dark" onClick={handleLogout} aria-label="Log out" title="Log out">
            <Icon name="logout" size={20} />
          </button>
        </div>
      </div>
    </header>
  );
}
