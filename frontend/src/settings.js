// Website content the admin can change in Admin › Content:
// business name, logo, favicon and the home page banner (hero).
//
// The last values are kept in localStorage, so after a refresh the right
// name / logo show immediately, then we quietly check the server for changes.

import { useEffect, useState } from "react";
import { api } from "./api.js";

export const DEFAULT_SETTINGS = {
  businessName: "Corner Table",
  logo: "",
  favicon: "",
  heroTitle: "What would you like to eat?",
  heroText: "Choose your dishes, pick your table, and we’ll start cooking.",
  heroImage: "",
};

const CACHE_KEY = "site_settings";
const EVENT = "site-settings-updated";

// Empty values from the server fall back to the defaults
function withDefaults(saved) {
  const out = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (saved && saved[key]) out[key] = saved[key];
  }
  return out;
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}

let current = withDefaults(readCache());
let loading = null; // one request per page load, shared by every component

// Browser tab title + favicon
export function applyBranding(s = current) {
  document.title = s.businessName;
  let link = document.querySelector("link[rel='icon']");
  if (s.favicon) {
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = s.favicon;
  } else if (link) {
    link.remove();
  }
}

// Save new values everywhere (cache, every open component, tab title/icon)
export function setSettings(raw) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(raw || {})); } catch { /* ignore */ }
  current = withDefaults(raw);
  applyBranding(current);
  window.dispatchEvent(new Event(EVENT));
}

// The raw saved values (empty = default), used by the admin form
export function fetchRawSettings() {
  return api("/settings");
}

export function loadSettings() {
  if (!loading) {
    loading = fetchRawSettings()
      .then(setSettings)
      .catch(() => { /* old backend or offline: keep the cached / default values */ });
  }
  return loading;
}

export function useSettings() {
  const [settings, setState] = useState(current);
  useEffect(() => {
    const refresh = () => setState(current);
    window.addEventListener(EVENT, refresh);
    loadSettings();
    refresh(); // in case it changed before this component mounted
    return () => window.removeEventListener(EVENT, refresh);
  }, []);
  return settings;
}
