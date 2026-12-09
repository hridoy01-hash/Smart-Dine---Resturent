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
import { fmtTime } from "../time.js";

// ---------- what each person is told ----------

const at = fmtTime;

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

// ---------- sound (Web Audio, no files) + vibration ----------
// Phone speakers are small: they hardly play low notes, so the chimes use high, bell-like
// notes (a pure tone + a softer overtone) and go through a compressor so they are loud but not harsh.

let audio = null;
let master = null;

function unlockAudio() {
  try {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const comp = audio.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.2;
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(comp).connect(audio.destination);
    }
    if (audio.state !== "running") audio.resume();
    // iPhone: playing a tiny silent sound inside the tap fully unlocks audio
    const buf = audio.createBuffer(1, 1, 22050);
    const src = audio.createBufferSource();
    src.buffer = buf;
    src.connect(audio.destination);
    src.start(0);
  } catch { /* no sound on this browser */ }
}

// [frequency, start time (s), length (s)]
const CHIMES = {
  new: [[1047, 0, 0.5], [1319, 0.14, 0.5], [1568, 0.28, 0.8]],  // rising 3 notes: something new
  soft: [[1319, 0, 0.45], [1760, 0.15, 0.7]],                     // friendly 2 notes: an update
  warn: [[988, 0, 0.4], [740, 0.2, 0.4], [988, 0.45, 0.4], [740, 0.65, 0.6]], // attention
};

// vibration pattern for each sound (ms on, ms off, ...) — Android phones
const BUZZ = {
  new: [180, 90, 180, 90, 260],
  soft: [160, 80, 160],
  warn: [350, 150, 350, 150, 350],
};

function bell(freq, start, length) {
  for (const [mult, level, type] of [[1, 0.9, "sine"], [2, 0.25, "triangle"], [3, 0.08, "sine"]]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }
}

function chime(kind) {
  if (!audio || !CHIMES[kind]) return;
  if (audio.state !== "running") audio.resume().catch(() => {});
  const now = audio.currentTime + 0.02;
  for (const [freq, at, length] of CHIMES[kind]) bell(freq, now + at, length);
}

function buzz(kind) {
  try {
    if (navigator.vibrate && BUZZ[kind]) navigator.vibrate(BUZZ[kind]);
  } catch { /* vibration not allowed here */ }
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
    // not "once": a phone can suspend the sound again after sleeping or switching apps
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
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
    // customers: every notification makes a sound and vibrates the phone
    const sound = msg.sound || (role === "customer" ? "soft" : null);
    if (sound) {
      chime(sound);
      buzz(sound);
    }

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
