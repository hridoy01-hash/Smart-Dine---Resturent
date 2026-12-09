
// One function for every call to the backend.
// It adds the login token automatically.

import { getArea, getToken, logout } from "./auth.js";

export const API = import.meta.env.VITE_API_URL || "https://smart-dine-resturent.onrender.com/api";

const LOGIN_PAGE = {
  customer: "/login",
  staff: "/staff/login",
  admin: "/admin/login",
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A network failure (server waking up, Wi-Fi blip): fetch throws before any answer arrives.
// Reading (GET) is safe to repeat, so we try again a few times before giving up.
// Changes (POST / PUT / DELETE) are NOT repeated: they might have reached the server.
const RETRY_DELAYS = [1000, 2500, 5000];
const OFFLINE_MESSAGE = "Can't reach the server right now. Check your internet connection and try again.";

async function send(url, options) {
  const retries = options.method === "GET" ? RETRY_DELAYS : [];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      if (attempt >= retries.length) throw Object.assign(new Error(OFFLINE_MESSAGE), { code: "OFFLINE", cause: err });
      await wait(retries[attempt]);
    }
  }
}

// headers: extra headers, e.g. { "X-Table-Session": ... } (see tableHeaders() in store.js)
// A failed call throws an Error with .message (and .code when the server sends one).
export async function api(path, method = "GET", body, headers = {}) {
  const token = getToken();

  const res = await send(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    const area = getArea();
    logout(area);
    window.location.href = LOGIN_PAGE[area];
  }

  if (!res.ok) {
    if (data.error) throw Object.assign(new Error(data.error), { code: data.code, status: res.status });
    if (res.status === 404) throw new Error("This feature isn't available on the server yet. Please update (redeploy) the backend.");
    if (res.status === 502 || res.status === 503 || res.status === 504) throw Object.assign(new Error("The server is starting up. Please try again in a moment."), { code: "OFFLINE" });
    throw new Error(`Something went wrong (server error ${res.status})`);
  }

  return data;
}
