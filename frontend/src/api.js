// One function for every call to the backend.
// It adds the login token automatically.

import { getArea, getToken, logout } from "./auth.js";

const API = "https://smart-dine-resturent.onrender.com/api";

// Where to send people when their login is missing or expired
const LOGIN_PAGE = { customer: "/login", staff: "/staff/login", admin: "/admin/login" };

export async function api(path, method = "GET", body) {
  const token = getToken(); // the token of the area we are in (customer / staff / admin)

  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  // Token expired, missing, or the staff account was removed: go back to the right login page
  if (res.status === 401) {
    const area = getArea();
    logout(area);
    window.location.href = LOGIN_PAGE[area];
  }

  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}
