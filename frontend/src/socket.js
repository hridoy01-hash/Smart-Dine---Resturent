// Live updates from the server (Socket.IO).
//
// One connection per browser tab, opened with the login token of the area we are in
// (customer / staff / admin). The server only sends small "something changed" events;
// the page then reloads its data through the normal API.
//
//   useLiveRefresh(load, ["order:changed"])   reload when an event comes (plus a slow safety refresh)
//   useLiveEvent("order:changed", fn)         run fn for each event (used for notifications)
//   useLiveStatus()                           true while the live connection is up

import { io } from "socket.io-client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getToken } from "./auth.js";
import { API } from "./api.js";

const SERVER = API.replace(/\/api\/?$/, "");

let socket = null;
let socketToken = null;
let connected = false;
const statusListeners = new Set();

function setConnected(value) {
  if (connected === value) return;
  connected = value;
  statusListeners.forEach((fn) => fn());
}

// The live connection for the current login (made on first use, remade after login / logout)
function getSocket() {
  const token = getToken();
  if (socket && socketToken === token) return socket;

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
    setConnected(false);
  }
  socketToken = token;
  if (!token) return null;

  socket = io(SERVER, {
    auth: { token },
    transports: ["websocket", "polling"], // websocket first, long-polling if a network blocks it
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
  socket.on("connect", () => setConnected(true));
  socket.on("disconnect", () => setConnected(false));
  socket.on("connect_error", () => {
    setConnected(false);
    // the server refused the token (e.g. it expired): socket.io stops retrying by itself.
    // Try again later; the normal API calls will send the person to the login page if needed.
    const s = socket;
    if (s && !s.active) setTimeout(() => socket === s && s.connect(), 15000);
  });
  return socket;
}

export function useLiveStatus() {
  return useSyncExternalStore(
    (fn) => { statusListeners.add(fn); return () => statusListeners.delete(fn); },
    () => connected
  );
}

// Run handler(payload) for every one of these events while the component is on screen
export function useLiveEvent(events, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  const key = [].concat(events).join("|");

  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    const names = key.split("|");
    const fn = (payload) => ref.current(payload || {});
    names.forEach((n) => s.on(n, fn));
    return () => names.forEach((n) => s.off(n, fn));
  }, [key]);
}

// Keep a page fresh:
//   - reload when one of the events arrives (several events close together = one reload)
//   - reload after the connection comes back (we may have missed something) and when the tab is shown again
//   - a slow safety refresh: every 60 s while live, every 15 s while the live connection is down
// load may be null (nothing to keep fresh yet).
export function useLiveRefresh(load, events = [], { liveEvery = 60000, offlineEvery = 15000 } = {}) {
  const ref = useRef(load);
  ref.current = load;
  const isLive = useLiveStatus();
  const enabled = Boolean(load);
  const key = [].concat(events).join("|");

  // events + reconnect
  useEffect(() => {
    if (!enabled) return;
    const s = getSocket();
    if (!s) return;
    let timer = null;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ref.current && ref.current(), 250);
    };
    let firstConnect = s.connected;
    const onConnect = () => {
      if (firstConnect) soon(); // a RE-connect: catch up on anything missed
      firstConnect = true;
    };
    const names = key ? key.split("|") : [];
    names.forEach((n) => s.on(n, soon));
    s.on("connect", onConnect);
    return () => {
      clearTimeout(timer);
      names.forEach((n) => s.off(n, soon));
      s.off("connect", onConnect);
    };
  }, [key, enabled]);

  // safety refresh + tab shown again
  useEffect(() => {
    if (!enabled) return;
    const run = () => document.visibilityState === "visible" && ref.current && ref.current();
    const timer = setInterval(run, isLive ? liveEvery : offlineEvery);
    const onShow = () => document.visibilityState === "visible" && run();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", run);
    };
  }, [enabled, isLive, liveEvery, offlineEvery]);
}
