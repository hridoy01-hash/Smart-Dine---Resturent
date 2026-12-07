// Remembers who is logged in, using the browser's localStorage.
//
// The customer, the staff and the admin each get their OWN saved login
// (customer_token, staff_token, admin_token ...).
// That is why logging out of one never logs out the others.

import { useEffect, useState } from "react";

// Which part of the website are we on? Decided by the address (URL).
export function getArea() {
  const path = window.location.pathname;
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/staff")) return "staff";
  return "customer";
}

export function saveLogin(data, area = getArea()) {
  localStorage.setItem(area + "_token", data.token);
  localStorage.setItem(area + "_user", JSON.stringify(data.user));
  window.dispatchEvent(new Event("user-updated")); // headers re-read the name / photo
}

export function getToken(area = getArea()) {
  return localStorage.getItem(area + "_token");
}

export function getUser(area = getArea()) {
  const saved = localStorage.getItem(area + "_user");
  return saved ? JSON.parse(saved) : null;
}

export function logout(area = getArea()) {
  localStorage.removeItem(area + "_token");
  localStorage.removeItem(area + "_user");
}

// The saved user, kept up to date when the profile is changed.
export function useUser(area = getArea()) {
  const [user, setUser] = useState(() => getUser(area));
  useEffect(() => {
    const refresh = () => setUser(getUser(area));
    window.addEventListener("user-updated", refresh);
    return () => window.removeEventListener("user-updated", refresh);
  }, [area]);
  return user;
}
