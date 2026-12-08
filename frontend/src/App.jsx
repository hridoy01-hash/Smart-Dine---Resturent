// All pages (routes) of the website.
//   /              menu (customer)          /login         customer login
//   /orders        my orders (customer)     /register      create account
//   /coupons       my coupons (customer)
//   /t/:number/:token  table QR code: verifies the table, then opens the menu
//   /profile       profile settings (customer)
//   /reset-password  forgot password (customer)
//   /staff         staff dashboard          /staff/login   staff login
//   /admin         admin dashboard          /admin/login   admin login

import { Routes, Route, Navigate } from "react-router-dom";
import { getUser } from "./auth.js";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import Menu from "./pages/Menu.jsx";
import MyOrders from "./pages/MyOrders.jsx";
import Coupons from "./pages/Coupons.jsx";
import TableScan from "./pages/TableScan.jsx";
import Profile from "./pages/Profile.jsx";
import Admin from "./pages/Admin.jsx";
import Staff from "./pages/Staff.jsx";

// Each guard checks the saved login of its OWN area.
function RequireUser({ children }) {
  return getUser("customer") ? children : <Navigate to="/login" replace />;
}

function RequireStaff({ children }) {
  return getUser("staff") ? children : <Navigate to="/staff/login" replace />;
}

function RequireAdmin({ children }) {
  return getUser("admin") ? children : <Navigate to="/admin/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login area="customer" />} />
      <Route path="/register" element={<Register />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/t/:number/:token" element={<TableScan />} />
      <Route path="/t/:number" element={<TableScan />} />
      <Route path="/" element={<RequireUser><Menu /></RequireUser>} />
      <Route path="/orders" element={<RequireUser><MyOrders /></RequireUser>} />
      <Route path="/coupons" element={<RequireUser><Coupons /></RequireUser>} />
      <Route path="/profile" element={<RequireUser><Profile /></RequireUser>} />

      <Route path="/staff/login" element={<Login area="staff" />} />
      <Route path="/staff" element={<RequireStaff><Staff /></RequireStaff>} />

      <Route path="/admin/login" element={<Login area="admin" />} />
      <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
