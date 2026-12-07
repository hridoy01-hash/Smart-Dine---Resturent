
// One function for every call to the backend.
// It adds the login token automatically.

import { getArea, getToken, logout } from "./auth.js";

const API = import.meta.env.VITE_API_URL || "https://smart-dine-resturent.onrender.com/api";

const LOGIN_PAGE = {
  customer: "/login",
  staff: "/staff/login",
  admin: "/admin/login",
};

export async function api(path, method = "GET", body) {
  const token = getToken();

  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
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
    if (data.error) throw new Error(data.error);
    if (res.status === 404) throw new Error("This feature isn't available on the server yet. Please update (redeploy) the backend.");
    throw new Error(`Something went wrong (server error ${res.status})`);
  }

  return data;
}
