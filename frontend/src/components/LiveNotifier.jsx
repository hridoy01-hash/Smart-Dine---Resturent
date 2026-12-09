// Pop-up notifications for live order events (admin, staff and customer).
// Shows a toast, plays a short chime for important ones, and while the tab is in the
// background puts the number of unseen updates in the tab title: "(2) Smart Dine".
//
// role = "admin" | "staff" | "customer"   (decides which events matter and what they say)

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../auth.js";
import { useLiveEvent } from "../socket.js";
import Icon from "./Icon.jsx";

// ---------- what each person is told ----------

const at = (d) => new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function messageFor(role, e, myId) {
  const t = `Table ${e.table_no}`;
  if (role === "admin") {
    if (e.kind === "placed") return { title: `New order · ${t}`, text: "Waiting for your approval", sound: "new", icon: "bag" };
    if (e.kind === "cancelled" && e.cancelledBy === "customer") return { title: `${t} cancelled their order`, icon: "alert", tone: "warn" };
    if (e.kind === "rated") return { title: `${t} rated their order`, icon: "heart" };
    if (e.kind === "status" && e.status === "ready") return { title: `${t}'s order is ready`, text: e.staffName ? `By ${e.staffName}` : "", icon: "flame" };
    if (e.kind === "status" && e.status === "served") return { title: `${t} has been served`, text: "Complete the order when they have paid", icon: "check" };
    return null;
  }
  if (role === "staff") {
    const mine = e.staffId && String(e.staffId) === String(myId);
    if ((e.kind === "approved" || e.kind === "reassigned") && mine) return { title: `New order · ${t}`, text: "Assigned to you", sound: "new", icon: "bag" };
    if (e.kind === "reassigned" && !mine) return { title: `${t}'s order moved to another staff member`, icon: "user" };
    if (e.kind === "cancelled") return { title: `${t}'s order was cancelled`, text: "Stop preparing it", sound: "warn", icon: "alert", tone: "warn" };
    if (e.kind === "eta" && e.by === "admin" && mine && e.etaAt) return { title: `${t}: estimated time changed`, text: `The admin set it to ${at(e.etaAt)}`, icon: "clock" };
    return null;
  }
  // customer
  if (e.kind === "approved") return { title: "Order confirmed", text: e.etaAt ? `Expected at your table around ${at(e.etaAt)}` : "The restaurant accepted your order", icon: "check", sound: "soft" };
  if (e.kind === "eta" && e.etaAt) return { title: "Estimated time updated", text: `Your food should arrive around ${at(e.etaAt)}`, icon: "clock" };
  if (e.kind === "status" && e.status === "preparing") return { title: "Your food is being cooked 🍳", icon: "flame" };
  if (e.kind === "status" && e.status === "ready") return { title: "Your order is ready! 🛎️", text: "It is coming to your table", sound: "new", icon: "check" };
  if (e.kind === "status" && e.status === "served") return { title: "Enjoy your meal! 😋", text: "Tell us how it was on My Orders", icon: "heart" };
  if (e.kind === "cancelled" && e.cancelledBy === "admin") return { title: "Your order was cancelled by the restaurant", icon: "alert", tone: "warn", sound: "warn" };
  if (e.kind === "discount") return { title: "Your bill was updated", text: "A discount was applied to your order", icon: "ticket" };
  if (e.kind === "completed") return { title: "Thank you for visiting!", text: "Your order is complete", icon: "check" };
  return null;
}

// ---------- sound (Web Audio, no files) ----------

let audio = null;
function unlockAudio() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
  } catch { /* no sound on this browser */ }
}

const CHIMES = {
  new: [[880, 0], [1320, 0.16]],
  soft: [[660, 0], [880, 0.14]],
  warn: [[520, 0], [390, 0.18]],
};

function chime(kind) {
  if (!audio || audio.state !== "running" || !CHIMES[kind]) return;
  const now = audio.currentTime;
  for (const [freq, at] of CHIMES[kind]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.35);
    osc.connect(gain).connect(audio.destination);
    osc.start(now + at);
    osc.stop(now + at + 0.4);
  }
}

// ---------- component ----------

const SHOW_MS = 6000;
const MAX_TOASTS = 4;

export default function LiveNotifier({ role, onOpen }) {
  const user = useUser(role);
  const [toasts, setToasts] = useState([]);
  const unseen = useRef(0);
  const baseTitle = useRef(null);
  const navigate = useNavigate();

  // browsers only allow sound after the person has clicked / tapped once
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // clear "(2)" from the tab title when the person comes back
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible" || !unseen.current) return;
      unseen.current = 0;
      if (baseTitle.current) document.title = baseTitle.current;
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  useLiveEvent("order:changed", (e) => {
    const msg = messageFor(role, e, user?.id);
    if (!msg) return;
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((list) => [...list, { ...msg, id }].slice(-MAX_TOASTS));
    setTimeout(() => dismiss(id), SHOW_MS);
    if (msg.sound) chime(msg.sound);

    if (document.visibilityState !== "visible") {
      if (!unseen.current) baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "");
      unseen.current += 1;
      document.title = `(${unseen.current}) ${baseTitle.current}`;
    }
  });

  function open(toast) {
    dismiss(toast.id);
    if (onOpen) onOpen(toast);
    else if (role === "customer") navigate("/orders");
  }

  if (toasts.length === 0) return null;
  return (
    <div className="live-toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`live-toast${t.tone === "warn" ? " warn" : ""}`} role="status">
          <button className="live-toast-body" onClick={() => open(t)}>
            <span className="live-toast-icon"><Icon name={t.icon || "alert"} size={18} /></span>
            <span className="live-toast-text">
              <strong>{t.title}</strong>
              {t.text && <small>{t.text}</small>}
            </span>
          </button>
          <button className="live-toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Icon name="close" size={14} /></button>
        </div>
      ))}
    </div>
  );
}
