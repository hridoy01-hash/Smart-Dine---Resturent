// Small "guards" that protect routes.

const jwt = require("jsonwebtoken");
const { User } = require("./models");

// Only logged-in people can pass
function requireLogin(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET); // { id, role, name }
  } catch (error) {
    return res.status(401).json({ error: "Please log in again" });
  }
  next();
}

// Only the super admin can pass
function requireAdmin(req, res, next) {
  requireLogin(req, res, () => {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Admin only" });
    }
    next();
  });
}

// Admin OR staff can pass
function requireStaff(req, res, next) {
  requireLogin(req, res, async () => {
    if (req.user.role === "admin") return next();
    if (req.user.role !== "staff") return res.status(403).json({ error: "Staff only" });

    // A staff member may have been removed by the admin after logging in.
    // So we check the database every time.
    try {
      const stillExists = await User.exists({ _id: req.user.id, role: "staff" });
      if (!stillExists) return res.status(401).json({ error: "This staff account was removed" });
      next();
    } catch (error) {
      res.status(500).json({ error: "Server error" });
    }
  });
}

module.exports = { requireLogin, requireAdmin, requireStaff };
