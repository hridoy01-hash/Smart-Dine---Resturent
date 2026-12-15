// The backend. All API routes live here.

require("dotenv").config(); // reads the .env file

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const connectDB = require("./db");
const { User, Menu, Category, Settings, Coupon, Order, STATUSES, AVAILABILITY } = require("./models");
const { requireLogin, requireAdmin, requireStaff } = require("./middleware");
const mongoose = require("mongoose");
const { registerTableRoutes, tableFromSession, bookTable, undoBooking } = require("./tables");
const http = require("http");
const { initRealtime, orderChanged, tablesChanged, ordersReset, disconnectStaff } = require("./realtime");

const app = express();
app.set("trust proxy", 1); // behind Render's proxy: req.ip is the real visitor (used by rate limiting)
app.use(cors());
app.use(express.json());

// Small helper: if something crashes inside a route, send a clean error instead of freezing.
const safe = (fn) => (req, res) =>
  fn(req, res).catch((error) => {
    console.log(error);
    res.status(500).json({ error: "Server error" });
  });

// Make a login token that lasts 7 days
function makeToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

// The user info we send to the frontend (never the password)
const publicUser = (u) => ({ id: u._id, name: u.name, phone: u.phone, role: u.role, avatar: u.avatar || "", createdAt: u.createdAt });

// Phone number helpers
const cleanPhone = (p) => String(p || "").replace(/[\s-]/g, "");
const phoneOk = (p) => /^\+?\d{8,15}$/.test(p);

// Pagination: ?page=2&limit=10  ->  { page, limit, skip }
// Returns null when the browser did not ask for pages (old clients get the full list, like before).
function readPage(query) {
  if (query.page === undefined && query.limit === undefined) return null;
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  return { page, limit };
}

// Runs a paged query. If the page is past the end (e.g. items were removed), the last page is used.
async function paged(model, filter, pg, build) {
  const total = await model.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / pg.limit));
  const page = Math.min(pg.page, pages);
  const items = await build(model.find(filter)).skip((page - 1) * pg.limit).limit(pg.limit);
  return { items, total, page, pages, limit: pg.limit };
}

// ------------------------- LOGIN / REGISTER -------------------------

// Create a customer account
app.post("/api/register", safe(async (req, res) => {
  const name = String(req.body.name || "").trim();
  const phone = cleanPhone(req.body.phone);
  const password = String(req.body.password || "");

  if (!name) return res.status(400).json({ error: "Enter your name" });
  if (!phoneOk(phone)) return res.status(400).json({ error: "Enter a valid phone number" });
  if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });
  if (await User.findOne({ phone })) return res.status(409).json({ error: "This phone number is already registered" });

  const user = await User.create({ name, phone, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: makeToken(user), user: publicUser(user) });
}));

// Log in (customer, staff and admin all use this route)
app.post("/api/login", safe(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const user = await User.findOne({ phone });

  if (!user || !(await bcrypt.compare(String(req.body.password || ""), user.password))) {
    return res.status(400).json({ error: "Wrong phone number or password" });
  }
  res.json({ token: makeToken(user), user: publicUser(user) });
}));

// Forgot password (CUSTOMERS ONLY): the phone number must match a customer account.
// Staff and admin can NOT use this. The admin changes a staff password in the Staff tab.
app.post("/api/reset-password", safe(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const password = String(req.body.password || "");

  if (!phoneOk(phone)) return res.status(400).json({ error: "Enter a valid phone number" });
  if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });

  const user = await User.findOne({ phone, role: "customer" });
  if (!user) return res.status(404).json({ error: "No customer account found with this phone number" });

  user.password = await bcrypt.hash(password, 10);
  await user.save();
  res.json({ message: "Password changed. You can log in now." });
}));

// ------------------------- PROFILE (customer + admin) -------------------------
// Staff can NOT change their own details. The admin manages staff in the Staff tab.

function requireProfileOwner(req, res, next) {
  requireLogin(req, res, () => {
    if (req.user.role === "staff") return res.status(403).json({ error: "Staff profiles are managed by the admin" });
    next();
  });
}

const avatarOk = (url) => url === "" || (url.length <= 1000 && /^https?:\/\/\S+$/i.test(url));

app.get("/api/profile", requireProfileOwner, safe(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found" });
  res.json(publicUser(user));
}));

// Change name, phone and profile photo link. Sends back a fresh token (the name is inside it).
app.put("/api/profile", requireProfileOwner, safe(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found" });

  const name = String(req.body.name ?? user.name).trim();
  const phone = cleanPhone(req.body.phone ?? user.phone);
  const avatar = String(req.body.avatar ?? user.avatar ?? "").trim();

  if (!name) return res.status(400).json({ error: "Enter your name" });
  if (!phoneOk(phone)) return res.status(400).json({ error: "Enter a valid phone number" });
  if (!avatarOk(avatar)) return res.status(400).json({ error: "Photo link must start with http:// or https://" });

  if (phone !== user.phone && (await User.exists({ phone, _id: { $ne: user._id } }))) {
    return res.status(409).json({ error: "This phone number is already used by another account" });
  }

  user.name = name;
  user.phone = phone;
  user.avatar = avatar;
  await user.save();
  res.json({ token: makeToken(user), user: publicUser(user) });
}));

// Change password: the current password is required.
app.put("/api/profile/password", requireProfileOwner, safe(async (req, res) => {
  const current = String(req.body.currentPassword || "");
  const next = String(req.body.newPassword || "");

  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "Account not found" });
  if (!(await bcrypt.compare(current, user.password))) return res.status(400).json({ error: "Current password is wrong" });
  if (next.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters" });
  if (current === next) return res.status(400).json({ error: "New password must be different from the current one" });

  user.password = await bcrypt.hash(next, 10);
  await user.save();
  res.json({ message: "Password changed" });
}));

// ------------------------- MENU (everyone can read) -------------------------

app.get("/api/menu", safe(async (req, res) => {
  res.json(await Menu.find());
}));

// ------------------------- SITE CONTENT (everyone can read) -------------------------

const SETTING_FIELDS = {
  businessName: { max: 40 },
  logo: { url: true },
  favicon: { url: true },
  heroTitle: { max: 80 },
  heroText: { max: 220 },
  heroImage: { url: true },
};

const publicSettings = (s) => {
  const out = {};
  for (const field of Object.keys(SETTING_FIELDS)) out[field] = (s && s[field]) || "";
  out.updatedAt = s?.updatedAt || null;
  return out;
};

app.get("/api/settings", safe(async (req, res) => {
  res.json(publicSettings(await Settings.findOne({ key: "site" })));
}));

// Save website content (send only the fields you want to change; "" = back to default)
app.put("/api/admin/settings", requireAdmin, safe(async (req, res) => {
  const data = {};
  for (const [field, rule] of Object.entries(SETTING_FIELDS)) {
    if (req.body[field] === undefined) continue;
    const value = String(req.body[field] ?? "").trim();
    if (rule.max && value.length > rule.max) return res.status(400).json({ error: `Keep it under ${rule.max} characters (${field})` });
    if (rule.url && value && !/^https?:\/\/\S+$/i.test(value)) return res.status(400).json({ error: "Image links must start with http:// or https://" });
    data[field] = value;
  }
  const saved = await Settings.findOneAndUpdate({ key: "site" }, { $set: data }, { new: true, upsert: true, setDefaultsOnInsert: true });
  res.json(publicSettings(saved));
}));

// Menu categories, in the order the admin created them
app.get("/api/categories", safe(async (req, res) => {
  res.json(await Category.find().sort({ order: 1, createdAt: 1 }));
}));

// ------------------------- COUPONS (shared rules) -------------------------

const money = (n) => Math.round(Number(n) * 100) / 100;
const orderSubtotal = (o) => (o.subtotal !== undefined && o.subtotal !== null ? o.subtotal : o.items.reduce((s, i) => s + i.price * i.qty, 0));

// How much a coupon takes off this subtotal (never more than the subtotal)
function couponDiscount(coupon, subtotal) {
  let d = coupon.type === "percent" ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.type === "percent" && coupon.maxDiscount > 0) d = Math.min(d, coupon.maxDiscount);
  return money(Math.max(0, Math.min(d, subtotal)));
}

// What the customer may see about a coupon
const publicCoupon = (c) => ({
  code: c.code, title: c.title, type: c.type, value: c.value,
  minOrder: c.minOrder, maxDiscount: c.maxDiscount, expiresAt: c.expiresAt,
});

// Times a coupon was used (cancelled orders don't count). excludeOrderId = ignore that order.
function usedCount(code, extra = {}, excludeOrderId) {
  const filter = { couponCode: code, discountType: "coupon", status: { $ne: "cancelled" }, ...extra };
  if (excludeOrderId) filter._id = { $ne: excludeOrderId };
  return Order.countDocuments(filter);
}

// Can this customer use this coupon on this subtotal?
// Returns { coupon, discount } or { error }.
async function checkCoupon(rawCode, userId, subtotal, excludeOrderId) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return { error: "Enter a coupon code" };

  const coupon = await Coupon.findOne({ code });
  if (!coupon || !coupon.active) return { error: `“${code}” is not a valid coupon` };
  if (coupon.expiresAt && coupon.expiresAt < new Date()) return { error: `“${code}” has expired` };
  if (coupon.audience === "selected" && !coupon.customers.some((id) => String(id) === String(userId))) {
    return { error: `“${code}” is not available for this account` };
  }
  if (subtotal < coupon.minOrder) return { error: `“${code}” needs an order of at least ৳ ${coupon.minOrder}` };
  if (coupon.usageLimit > 0 && (await usedCount(code, {}, excludeOrderId)) >= coupon.usageLimit) {
    return { error: `“${code}” has been fully used` };
  }
  if (coupon.perCustomer > 0 && (await usedCount(code, { user: userId }, excludeOrderId)) >= coupon.perCustomer) {
    return { error: `This account has already used “${code}”` };
  }
  return { coupon, discount: couponDiscount(coupon, subtotal) };
}

// The logged-in customer's coupons that they can still use (shown on the home page)
app.get("/api/coupons/mine", requireLogin, safe(async (req, res) => {
  const now = new Date();
  const coupons = await Coupon.find({
    active: true,
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
      { $or: [{ audience: "all" }, { customers: req.user.id }] },
    ],
  }).sort({ createdAt: -1 });

  const usable = [];
  for (const c of coupons) {
    if (c.usageLimit > 0 && (await usedCount(c.code)) >= c.usageLimit) continue;
    const mine = c.perCustomer > 0 ? await usedCount(c.code, { user: req.user.id }) : 0;
    if (c.perCustomer > 0 && mine >= c.perCustomer) continue;
    usable.push({ ...publicCoupon(c), personal: c.audience === "selected", usesLeft: c.perCustomer > 0 ? c.perCustomer - mine : null });
  }
  res.json(usable);
}));

// Check a code before placing the order (the order route checks it again)
app.post("/api/coupons/check", requireLogin, safe(async (req, res) => {
  const subtotal = Math.max(0, Number(req.body.subtotal) || 0);
  const result = await checkCoupon(req.body.code, req.user.id, subtotal);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ coupon: publicCoupon(result.coupon), discount: result.discount });
}));

// ------------------------- CUSTOMER ORDERS -------------------------

// Place an order. We read the prices from the database (never trust prices sent by the browser).
// The table comes from the customer's verified QR table session, never from the request body.
app.post("/api/orders", requireLogin, safe(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Add at least one item" });
  }

  const session = await tableFromSession(req);
  if (session.error) return res.status(session.status).json({ code: session.code, error: session.error });
  const table = session.table;

  const orderItems = [];
  for (const item of items) {
    const food = await Menu.findById(item.menu_id);
    if (!food) continue;
    if (food.availability === "not_available") {
      return res.status(400).json({ error: `${food.name} is not available right now` });
    }
    const qty = Math.min(20, Math.max(1, Number(item.qty) || 1));
    orderItems.push({ name: food.name, emoji: food.emoji, image: food.image, price: food.price, qty });
  }
  if (orderItems.length === 0) return res.status(400).json({ error: "Those items are not on the menu" });

  const subtotal = orderItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const data = { user: req.user.id, table: table._id, table_no: table.number, items: orderItems, subtotal, discount: 0, total: subtotal };

  // optional instructions for the kitchen (plain text, one short paragraph)
  const note = typeof req.body.note === "string" ? req.body.note.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  if (note) data.note = note;

  // optional coupon (checked here again: never trust the browser)
  if (req.body.coupon_code) {
    const result = await checkCoupon(req.body.coupon_code, req.user.id, subtotal);
    if (result.error) return res.status(400).json({ error: result.error });
    Object.assign(data, {
      discount: result.discount, discountType: "coupon", couponCode: result.coupon.code,
      discountBy: "customer", total: money(subtotal - result.discount),
    });
  }

  // book the table (atomic: two customers can never get the same table)
  const booking = await bookTable(table, req.user.id);
  if (booking.error) return res.status(409).json({ code: "TABLE_BOOKED", error: booking.error });

  let order;
  try {
    order = await Order.create(data);
  } catch (err) {
    if (booking.newlyBooked) await undoBooking(table, req.user.id, booking.bookedAt);
    throw err;
  }
  orderChanged(order, "placed");
  tablesChanged();
  res.status(201).json(order);
}));

// The logged-in customer's own orders (newest first).
// With ?page=&limit= it returns { items, total, page, pages, limit }.
app.get("/api/orders/mine", requireLogin, safe(async (req, res) => {
  const filter = { user: req.user.id };
  const pg = readPage(req.query);
  const build = (q) => q.populate("assignedTo", "name").sort({ createdAt: -1 }); // customers see only the staff member's name
  if (!pg) return res.json(await build(Order.find(filter)));
  res.json(await paged(Order, filter, pg, build));
}));

// The customer cancels their OWN order, but only while it is still "placed".
// The status check is inside the update itself, so a cancel can never sneak in
// after the kitchen has started.
app.put("/api/orders/:id/cancel", requireLogin, safe(async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id, status: "placed" },
    { status: "cancelled", cancelledBy: "customer", cancelledAt: new Date() },
    { new: true }
  );
  if (order) {
    orderChanged(order, "cancelled");
    tablesChanged();
    return res.json(order);
  }

  // It did not work. Find out why, so we can tell the customer.
  const existing = await Order.findOne({ _id: req.params.id, user: req.user.id });
  if (!existing) return res.status(404).json({ error: "Order not found" });
  if (existing.status === "cancelled") return res.status(400).json({ error: "This order is already cancelled" });
  res.status(400).json({ error: "The kitchen has already started this order, so it can't be cancelled now" });
}));

// The customer rates their order (1 to 5 stars + an optional message), once, after it is served.
app.put("/api/orders/:id/rating", requireLogin, safe(async (req, res) => {
  const rating = Number(req.body.rating);
  const feedback = String(req.body.feedback || "").trim().slice(0, 500);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "Choose 1 to 5 stars" });
  }

  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id, status: "served", rating: { $exists: false } },
    { rating, feedback, ratedAt: new Date() },
    { new: true }
  );
  if (order) {
    orderChanged(order, "rated");
    return res.json(order);
  }

  const existing = await Order.findOne({ _id: req.params.id, user: req.user.id });
  if (!existing) return res.status(404).json({ error: "Order not found" });
  if (existing.status !== "served") return res.status(400).json({ error: "You can rate an order after it is served" });
  res.status(400).json({ error: "You already rated this order" });
}));

// ------------------------- ORDERS FOR ADMIN + STAFF -------------------------

// What each role is allowed to see.
//   admin = everything
//   staff = table, customer NAME, items and status only
//           (no phone, no prices, no total, no ratings)
function viewFor(role) {
  if (role === "admin") return { userFields: "name phone", hide: "" };
  return { userFields: "name", hide: "-total -subtotal -discount -discountType -couponCode -discountBy -items.price -rating -feedback -ratedAt" };
}

// Orders this person may see: the admin sees all, a staff member only the orders assigned to them.
function ordersScope(user) {
  return user.role === "admin" ? {} : { assignedTo: new mongoose.Types.ObjectId(user.id) };
}

// A new order the admin hasn't approved (assigned) yet
const NEEDS_APPROVAL = { status: "placed", assignedTo: null };

// Estimated time: whole minutes, 1 to 240. Returns { minutes } or { error }.
function etaMinutesFrom(value) {
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    return { error: "Estimated time: enter whole minutes from 1 to 240" };
  }
  return { minutes };
}

// The fields to save for a new estimate made right now
function etaUpdate(minutes, by) {
  const now = new Date();
  return { etaMinutes: minutes, etaSetAt: now, etaAt: new Date(now.getTime() + minutes * 60000), etaBy: by };
}

// Fill in who ordered and (for the admin) which staff member has it
function withPeople(q, role) {
  const view = viewFor(role);
  q = q.select(view.hide).populate("user", view.userFields);
  return role === "admin" ? q.populate("assignedTo", "name phone") : q;
}

// With ?page=&limit=&status= it returns one page plus the count of every status (for the tabs).
// status=unassigned (admin) = new orders waiting for approval.
app.get("/api/manage/orders", requireStaff, safe(async (req, res) => {
  const scope = ordersScope(req.user);
  const build = (q) => withPeople(q, req.user.role).sort({ createdAt: -1 });

  const pg = readPage(req.query);
  if (!pg) return res.json(await build(Order.find(scope)));

  const status = String(req.query.status || "all");
  const filter = status === "all" ? scope
    : status === "unassigned" ? { ...scope, ...NEEDS_APPROVAL }
    : { ...scope, status };

  const counts = { all: 0, placed: 0, preparing: 0, ready: 0, served: 0, cancelled: 0 };
  for (const row of await Order.aggregate([{ $match: scope }, { $group: { _id: "$status", n: { $sum: 1 } } }])) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }
  if (req.user.role === "admin") counts.unassigned = await Order.countDocuments(NEEDS_APPROVAL);

  res.json({ ...(await paged(Order, filter, pg, build)), counts });
}));

// Admin: approve a new order by giving it to a staff member, or move it to another one.
// Possible until the order is served or cancelled.
app.put("/api/admin/orders/:id/assign", requireAdmin, safe(async (req, res) => {
  const staffId = String(req.body.staffId || "");
  if (!mongoose.isValidObjectId(staffId)) return res.status(400).json({ error: "Choose a staff member" });
  const staff = await User.findOne({ _id: staffId, role: "staff" }).select("name");
  if (!staff) return res.status(404).json({ error: "That staff member no longer exists" });

  // optional estimated time in minutes (asked for when approving a new order)
  let eta = null;
  if (req.body.etaMinutes !== undefined && req.body.etaMinutes !== "" && req.body.etaMinutes !== null) {
    eta = etaMinutesFrom(req.body.etaMinutes);
    if (eta.error) return res.status(400).json({ error: eta.error });
  }

  const before = await Order.findById(req.params.id).select("assignedTo assignedAt");
  const update = { assignedTo: staff._id };
  if (!before?.assignedAt) update.assignedAt = new Date(); // keep the first approval time
  if (eta) Object.assign(update, etaUpdate(eta.minutes, "admin"));
  const order = await withPeople(Order.findOneAndUpdate(
    { _id: req.params.id, status: { $nin: ["served", "cancelled"] } },
    update,
    { new: true }
  ), "admin");
  if (!order) return res.status(400).json({ error: "This order can't be assigned (not found, served or cancelled)" });
  orderChanged(order, before?.assignedTo ? "reassigned" : "approved", { extraStaff: before?.assignedTo });
  res.json(order);
}));

// Move an order ONE step forward: placed -> preparing -> ready -> served
// The old step is part of the search, so skipping steps, going back,
// or moving a cancelled order is impossible.
app.put("/api/manage/orders/:id/status", requireStaff, safe(async (req, res) => {
  const index = STATUSES.indexOf(req.body.status);
  if (index < 1) return res.status(400).json({ error: "Unknown status" });

  // staff: only their own orders. Everyone: the admin must approve (assign) the order first.
  const filter = { _id: req.params.id, status: STATUSES[index - 1], ...ordersScope(req.user) };
  if (!filter.assignedTo) filter.assignedTo = { $ne: null };

  const order = await withPeople(Order.findOneAndUpdate(filter, { status: req.body.status, [`${req.body.status}At`]: new Date() }, { new: true }), req.user.role);

  if (!order) {
    const existing = await Order.findOne({ _id: req.params.id, ...ordersScope(req.user) }).select("assignedTo");
    if (!existing) return res.status(404).json({ error: "This order is no longer assigned to you" });
    if (!existing.assignedTo) return res.status(400).json({ error: "Assign this order to a staff member first" });
    return res.status(400).json({ error: "This order can't move to that step. It may have been cancelled or already updated." });
  }
  orderChanged(order, "status");
  tablesChanged();
  res.json(order);
}));

// Change the estimated time: the admin (any order) or the staff member it is assigned to.
// body: { minutes } = the food should reach the table this many minutes from now.
// Only while the order is approved and not served or cancelled yet.
app.put("/api/manage/orders/:id/eta", requireStaff, safe(async (req, res) => {
  const eta = etaMinutesFrom(req.body.minutes);
  if (eta.error) return res.status(400).json({ error: eta.error });

  const filter = { _id: req.params.id, status: { $nin: ["served", "cancelled"] }, ...ordersScope(req.user) };
  if (!filter.assignedTo) filter.assignedTo = { $ne: null };
  const by = req.user.role === "admin" ? "admin" : "staff";
  const order = await withPeople(Order.findOneAndUpdate(filter, etaUpdate(eta.minutes, by), { new: true }), req.user.role);

  if (!order) {
    const existing = await Order.findOne({ _id: req.params.id, ...ordersScope(req.user) }).select("assignedTo status");
    if (!existing) return res.status(404).json({ error: "This order is no longer assigned to you" });
    if (!existing.assignedTo) return res.status(400).json({ error: "Approve this order first" });
    return res.status(400).json({ error: "This order is already served or cancelled" });
  }
  orderChanged(order, "eta", { by });
  res.json(order);
}));

// ------------------------- ADMIN: CANCEL ANY ORDER -------------------------

// Admin can cancel until the order is served (staff can NOT, there is no route for them)
app.put("/api/admin/orders/:id/cancel", requireAdmin, safe(async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: { $nin: ["cancelled", "served"] } },
    { status: "cancelled", cancelledBy: "admin", cancelledAt: new Date() },
    { new: true }
  ).populate("user", "name phone").populate("assignedTo", "name phone");

  if (!order) return res.status(404).json({ error: "This order can't be cancelled (not found, already cancelled, or already served)" });
  orderChanged(order, "cancelled");
  tablesChanged();
  res.json(order);
}));

// ------------------------- ADMIN: DISCOUNT ON ONE ORDER (invoice) -------------------------

// body: { mode: "manual", amount } | { mode: "coupon", code } | { mode: "none" }
app.put("/api/admin/orders/:id/discount", requireAdmin, safe(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.status === "cancelled") return res.status(400).json({ error: "This order is cancelled" });

  const subtotal = orderSubtotal(order);
  const mode = req.body.mode;
  order.subtotal = subtotal;

  if (mode === "none") {
    order.discount = 0;
    order.discountType = undefined;
    order.couponCode = undefined;
    order.discountBy = undefined;
  } else if (mode === "manual") {
    const amount = money(req.body.amount);
    if (!(amount > 0)) return res.status(400).json({ error: "Enter a discount greater than 0" });
    if (amount > subtotal) return res.status(400).json({ error: `The discount can't be more than the order (৳ ${subtotal})` });
    order.discount = amount;
    order.discountType = "manual";
    order.couponCode = undefined;
    order.discountBy = "admin";
  } else if (mode === "coupon") {
    // the same rules as for the customer, for the customer who placed this order
    const result = await checkCoupon(req.body.code, order.user, subtotal, order._id);
    if (result.error) return res.status(400).json({ error: result.error });
    order.discount = result.discount;
    order.discountType = "coupon";
    order.couponCode = result.coupon.code;
    order.discountBy = "admin";
  } else {
    return res.status(400).json({ error: "Unknown discount type" });
  }

  order.total = money(subtotal - order.discount);
  await order.save();
  await order.populate([{ path: "user", select: "name phone" }, { path: "assignedTo", select: "name phone" }]);
  orderChanged(order, "discount");
  res.json(order);
}));

// ------------------------- ADMIN: COUPONS -------------------------

// Check and clean the coupon form. Returns { data } or { error }.
async function couponData(body, existingId) {
  const data = {};
  const code = String(body.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return { error: "Code: 3 to 20 letters, numbers, - or _ (no spaces)" };
  if (await Coupon.exists({ code, ...(existingId ? { _id: { $ne: existingId } } : {}) })) return { error: `“${code}” already exists` };
  data.code = code;

  data.title = String(body.title || "").trim().slice(0, 60);
  data.type = body.type === "fixed" ? "fixed" : "percent";
  data.value = money(body.value);
  if (!(data.value > 0)) return { error: "Enter a discount greater than 0" };
  if (data.type === "percent" && data.value > 100) return { error: "A percent discount can't be more than 100%" };

  data.minOrder = Math.max(0, money(body.minOrder) || 0);
  data.maxDiscount = data.type === "percent" ? Math.max(0, money(body.maxDiscount) || 0) : 0;
  data.usageLimit = Math.max(0, parseInt(body.usageLimit, 10) || 0);
  data.perCustomer = Math.max(0, parseInt(body.perCustomer, 10) || 0);
  data.active = body.active !== false;

  if (body.expiresAt) {
    const d = new Date(body.expiresAt);
    if (isNaN(d)) return { error: "Choose a valid expiry date" };
    data.expiresAt = d;
  } else {
    data.expiresAt = null;
  }

  data.audience = body.audience === "selected" ? "selected" : "all";
  if (data.audience === "selected") {
    const ids = [...new Set((Array.isArray(body.customers) ? body.customers : []).map(String))];
    const found = await User.find({ _id: { $in: ids.filter((id) => /^[a-f0-9]{24}$/i.test(id)) }, role: "customer" }).select("_id");
    if (found.length === 0) return { error: "Choose at least one customer" };
    data.customers = found.map((u) => u._id);
  } else {
    data.customers = [];
  }
  return { data };
}

// All coupons (with how often they were used) + discount totals + recent discounted orders
app.get("/api/admin/coupons", requireAdmin, safe(async (req, res) => {
  const coupons = await Coupon.find().populate("customers", "name phone").sort({ createdAt: -1 }).lean();

  const usage = {};
  for (const row of await Order.aggregate([
    { $match: { discountType: "coupon", status: { $ne: "cancelled" } } },
    { $group: { _id: "$couponCode", n: { $sum: 1 }, amount: { $sum: "$discount" } } },
  ])) usage[row._id] = row;

  const stats = { totalDiscount: 0, discountedOrders: 0, couponDiscount: 0, manualDiscount: 0 };
  for (const row of await Order.aggregate([
    { $match: { discount: { $gt: 0 }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$discountType", n: { $sum: 1 }, amount: { $sum: "$discount" } } },
  ])) {
    stats.totalDiscount += row.amount;
    stats.discountedOrders += row.n;
    if (row._id === "coupon") stats.couponDiscount += row.amount;
    if (row._id === "manual") stats.manualDiscount += row.amount;
  }

  const recent = await Order.find({ discount: { $gt: 0 }, status: { $ne: "cancelled" } })
    .select("table_no subtotal discount discountType couponCode discountBy total createdAt user")
    .populate("user", "name phone")
    .sort({ updatedAt: -1 })
    .limit(10);

  res.json({
    coupons: coupons.map((c) => ({ ...c, used: usage[c.code]?.n || 0, discountGiven: usage[c.code]?.amount || 0 })),
    stats,
    recent,
  });
}));

app.post("/api/admin/coupons", requireAdmin, safe(async (req, res) => {
  const { data, error } = await couponData(req.body);
  if (error) return res.status(400).json({ error });
  res.status(201).json(await Coupon.create(data));
}));

app.put("/api/admin/coupons/:id", requireAdmin, safe(async (req, res) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ error: "Coupon not found" });

  // quick switch: { active: true/false } only
  if (Object.keys(req.body).length === 1 && typeof req.body.active === "boolean") {
    coupon.active = req.body.active;
    return res.json(await coupon.save());
  }

  const { data, error } = await couponData(req.body, coupon._id);
  if (error) return res.status(400).json({ error });
  // orders store the code, so a code that was already used can't be renamed
  if (data.code !== coupon.code && (await usedCount(coupon.code)) > 0) {
    return res.status(400).json({ error: `“${coupon.code}” was already used on orders, so its code can't change. Make a new coupon instead.` });
  }
  Object.assign(coupon, data);
  res.json(await coupon.save());
}));

// Orders that used it keep their discount (they store the code and amount)
app.delete("/api/admin/coupons/:id", requireAdmin, safe(async (req, res) => {
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  if (!coupon) return res.status(404).json({ error: "Coupon not found" });
  res.json({ message: "Coupon removed" });
}));

// ------------------------- ADMIN: ANALYTICS -------------------------

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

// add one order to a { sales, orders } bucket
function add(map, key, amount) {
  if (!map[key]) map[key] = { sales: 0, orders: 0 };
  map[key].sales += amount;
  map[key].orders += 1;
}

app.get("/api/admin/analytics", requireAdmin, safe(async (req, res) => {
  const orders = await Order.find().populate("user", "name").lean();
  const sold = orders.filter((o) => o.status !== "cancelled"); // cancelled orders are NOT sales

  // 1. Add up sales per day, per month, per item and per table
  const perDay = {};
  const perMonth = {};
  const perItem = {};
  const perTable = {};
  let totalSales = 0;

  for (const o of sold) {
    const date = new Date(o.createdAt);
    totalSales += o.total;
    add(perDay, dayKey(date), o.total);
    add(perMonth, monthKey(date), o.total);
    add(perTable, o.table_no, o.total);

    for (const it of o.items) {
      if (!perItem[it.name]) perItem[it.name] = { name: it.name, emoji: it.emoji, image: it.image, qty: 0, revenue: 0 };
      perItem[it.name].qty += it.qty;
      perItem[it.name].revenue += it.price * it.qty;
    }
  }

  // 2. Today, this month, last 7 days, last 6 months
  const now = new Date();
  const empty = { sales: 0, orders: 0 };

  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Days.push({ label: `${DAYS[d.getDay()]} ${d.getDate()}`, ...(perDay[dayKey(d)] || empty) });
  }

  const last6Months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    last6Months.push({ label: MONTHS[d.getMonth()], ...(perMonth[monthKey(d)] || empty) });
  }

  // 3. Most selling items and busiest tables
  const topItems = Object.values(perItem).sort((a, b) => b.qty - a.qty).slice(0, 5);
  const byTable = Object.entries(perTable)
    .map(([table_no, v]) => ({ table_no: Number(table_no), ...v }))
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 5);

  // 4. How many orders are in each step right now
  const statusCounts = { placed: 0, preparing: 0, ready: 0, served: 0, cancelled: 0 };
  for (const o of orders) statusCounts[o.status] += 1;

  // 5. Ratings
  const rated = sold.filter((o) => o.rating);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let ratingSum = 0;
  for (const o of rated) {
    distribution[o.rating] += 1;
    ratingSum += o.rating;
  }
  const latest = rated
    .filter((o) => o.feedback)
    .sort((a, b) => new Date(b.ratedAt) - new Date(a.ratedAt))
    .slice(0, 5)
    .map((o) => ({ name: o.user?.name || "Customer", table_no: o.table_no, rating: o.rating, feedback: o.feedback }));

  res.json({
    totals: {
      sales: totalSales,
      orders: sold.length,
      averageOrder: sold.length ? Math.round(totalSales / sold.length) : 0,
      cancelled: statusCounts.cancelled,
      customers: await User.countDocuments({ role: "customer" }),
    },
    today: perDay[dayKey(now)] || empty,
    month: perMonth[monthKey(now)] || empty,
    last7Days,
    last6Months,
    topItems,
    byTable,
    statusCounts,
    ratings: {
      average: rated.length ? Math.round((ratingSum / rated.length) * 10) / 10 : 0,
      count: rated.length,
      distribution,
      latest,
    },
  });
}));

// ------------------------- ADMIN: CUSTOMERS -------------------------

// Every customer, with a summary of their orders
app.get("/api/admin/customers", requireAdmin, safe(async (req, res) => {
  const customers = await User.find({ role: "customer" }).select("-password").sort({ createdAt: -1 }).lean();
  const orders = await Order.find().select("user total status createdAt").lean();

  // add up the orders of each customer
  const stats = {};
  for (const o of orders) {
    const key = String(o.user);
    if (!stats[key]) stats[key] = { orders: 0, cancelled: 0, spent: 0, last: null };
    const s = stats[key];
    s.orders += 1;
    if (o.status === "cancelled") s.cancelled += 1;
    else s.spent += o.total; // cancelled orders are not counted as spent
    if (!s.last || o.createdAt > s.last) s.last = o.createdAt;
  }

  res.json(customers.map((c) => {
    const s = stats[String(c._id)] || { orders: 0, cancelled: 0, spent: 0, last: null };
    return {
      _id: c._id, name: c.name, phone: c.phone, joinedAt: c.createdAt,
      orderCount: s.orders, cancelledCount: s.cancelled, totalSpent: s.spent, lastOrderAt: s.last,
    };
  }));
}));

// One customer's full order history (newest first)
app.get("/api/admin/customers/:id/orders", requireAdmin, safe(async (req, res) => {
  res.json(await Order.find({ user: req.params.id }).sort({ createdAt: -1 }));
}));

// ------------------------- ADMIN: MENU ITEMS -------------------------

// Take only the fields we allow from the request
function pickMenuFields(body) {
  const data = {};
  for (const field of ["name", "description", "price", "comparePrice", "category", "image", "availability"]) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (data.image !== undefined) data.image = String(data.image).trim();
  // compare price: empty / 0 = none
  if (data.comparePrice !== undefined) {
    data.comparePrice = data.comparePrice === "" || data.comparePrice === null || Number(data.comparePrice) === 0 ? null : Number(data.comparePrice);
  }
  return data;
}

// The compare ("was") price must be higher than the sale price, or there is no discount to show
function comparePriceError(price, comparePrice) {
  if (comparePrice === null || comparePrice === undefined) return null;
  if (!(comparePrice > 0)) return "Compare price must be a number greater than 0 (or leave it empty)";
  if (!(comparePrice > Number(price))) return "Compare price must be higher than the sale price (or leave it empty)";
  return null;
}

// Returns an error message, or null if everything is fine
function menuError(data) {
  if (data.name !== undefined && !String(data.name).trim()) return "Enter the dish name";
  if (data.price !== undefined && !(Number(data.price) > 0)) return "Enter a price greater than 0";
  if (data.availability !== undefined && !AVAILABILITY.includes(data.availability)) return "Unknown availability";
  if (data.image && !/^https?:\/\/\S+$/i.test(data.image)) return "Image link must start with http:// or https://";
  return null;
}

// The dish's category must be one the admin created
async function categoryError(data) {
  if (data.category === undefined) return null;
  data.category = String(data.category).trim();
  if (!data.category) return "Choose a category";
  if (!(await Category.exists({ name: data.category }))) return "That category doesn't exist any more. Pick another one.";
  return null;
}

// Add a new dish
app.post("/api/admin/menu", requireAdmin, safe(async (req, res) => {
  const data = pickMenuFields(req.body);
  if (!data.name || data.price === undefined) return res.status(400).json({ error: "Name and price are required" });

  const error = menuError(data) || comparePriceError(data.price, data.comparePrice) || (await categoryError(data));
  if (error) return res.status(400).json({ error });

  data.price = Number(data.price);
  res.status(201).json(await Menu.create(data));
}));

// Update a dish (also used to change availability: send only { availability: "late" })
app.put("/api/admin/menu/:id", requireAdmin, safe(async (req, res) => {
  const data = pickMenuFields(req.body);

  const error = menuError(data) || (await categoryError(data));
  if (error) return res.status(400).json({ error });

  // check the compare price against the price the dish WILL have (either may be changing)
  if (data.price !== undefined || data.comparePrice !== undefined) {
    const current = await Menu.findById(req.params.id).select("price comparePrice");
    if (!current) return res.status(404).json({ error: "Dish not found" });
    const price = data.price !== undefined ? data.price : current.price;
    const compare = data.comparePrice !== undefined ? data.comparePrice : current.comparePrice;
    const compareErr = comparePriceError(price, compare);
    if (compareErr) return res.status(400).json({ error: compareErr });
  }

  if (data.price !== undefined) data.price = Number(data.price);
  const food = await Menu.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!food) return res.status(404).json({ error: "Dish not found" });
  res.json(food);
}));

// Remove a dish (old orders keep their own copy of the name and price, so they are safe)
app.delete("/api/admin/menu/:id", requireAdmin, safe(async (req, res) => {
  const food = await Menu.findByIdAndDelete(req.params.id);
  if (!food) return res.status(404).json({ error: "Dish not found" });
  res.json({ message: "Dish removed" });
}));

// ------------------------- ADMIN: CATEGORIES -------------------------

// "fast FOOD" and "Fast food" count as the same name
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sameName = (name) => new RegExp(`^${escapeRegex(name)}$`, "i");

function cleanCategoryName(name) {
  const clean = String(name || "").trim().replace(/\s+/g, " ");
  if (!clean) return { error: "Enter a category name" };
  if (clean.length > 30) return { error: "Keep the category name under 30 characters" };
  if (clean.toLowerCase() === "all") return { error: "\"All\" is reserved. Choose another name." };
  return { name: clean };
}

// Add a category (goes to the end of the list)
app.post("/api/admin/categories", requireAdmin, safe(async (req, res) => {
  const { name, error } = cleanCategoryName(req.body.name);
  if (error) return res.status(400).json({ error });
  if (await Category.exists({ name: sameName(name) })) return res.status(400).json({ error: `"${name}" already exists` });

  const last = await Category.findOne().sort({ order: -1 });
  res.status(201).json(await Category.create({ name, order: last ? last.order + 1 : 0 }));
}));

// Rename a category (its dishes move to the new name too)
app.put("/api/admin/categories/:id", requireAdmin, safe(async (req, res) => {
  const { name, error } = cleanCategoryName(req.body.name);
  if (error) return res.status(400).json({ error });

  const category = await Category.findById(req.params.id);
  if (!category) return res.status(404).json({ error: "Category not found" });
  if (await Category.exists({ _id: { $ne: category._id }, name: sameName(name) })) {
    return res.status(400).json({ error: `"${name}" already exists` });
  }

  const oldName = category.name;
  category.name = name;
  await category.save();
  await Menu.updateMany({ category: oldName }, { category: name });
  res.json(category);
}));

// Remove a category.
// If dishes still use it, they are moved to another category first (?moveTo=<categoryId>),
// so no dish is ever left without a category. Without moveTo the delete is refused.
app.delete("/api/admin/categories/:id", requireAdmin, safe(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) return res.status(404).json({ error: "Category not found" });

  const used = await Menu.countDocuments({ category: category.name });
  let moved = 0;

  if (used > 0) {
    const moveTo = req.query.moveTo;
    if (!moveTo) {
      return res.status(400).json({
        error: `${used} dish${used > 1 ? "es use" : " uses"} "${category.name}". Choose a category to move ${used > 1 ? "them" : "it"} to.`,
        dishes: used,
      });
    }
    if (String(moveTo) === String(category._id)) return res.status(400).json({ error: "Pick a different category to move the dishes to" });

    const target = await Category.findById(moveTo).catch(() => null);
    if (!target) return res.status(400).json({ error: "The category to move the dishes to was not found" });

    moved = (await Menu.updateMany({ category: category.name }, { category: target.name })).modifiedCount;
  }

  await category.deleteOne();
  res.json({ message: "Category removed", moved });
}));

// ------------------------- ADMIN: STAFF -------------------------

// List all staff (never send passwords)
app.get("/api/admin/staff", requireAdmin, safe(async (req, res) => {
  res.json(await User.find({ role: "staff" }).select("-password").sort({ createdAt: -1 }));
}));

// Add a staff member
app.post("/api/admin/staff", requireAdmin, safe(async (req, res) => {
  const name = String(req.body.name || "").trim();
  const phone = cleanPhone(req.body.phone);
  const password = String(req.body.password || "");

  if (!name) return res.status(400).json({ error: "Enter the staff name" });
  if (!phoneOk(phone)) return res.status(400).json({ error: "Enter a valid phone number" });
  if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });
  if (await User.findOne({ phone })) return res.status(409).json({ error: "This phone number is already used" });

  const staff = await User.create({ name, phone, password: await bcrypt.hash(password, 10), role: "staff" });
  res.status(201).json(publicUser(staff));
}));

// Edit a staff member (leave the password empty to keep the old one)
app.put("/api/admin/staff/:id", requireAdmin, safe(async (req, res) => {
  const staff = await User.findOne({ _id: req.params.id, role: "staff" });
  if (!staff) return res.status(404).json({ error: "Staff not found" });

  const name = String(req.body.name || "").trim();
  const phone = cleanPhone(req.body.phone);
  const password = String(req.body.password || "");

  if (!name) return res.status(400).json({ error: "Enter the staff name" });
  if (!phoneOk(phone)) return res.status(400).json({ error: "Enter a valid phone number" });
  if (password && password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });

  const other = await User.findOne({ phone });
  if (other && String(other._id) !== String(staff._id)) {
    return res.status(409).json({ error: "This phone number is already used" });
  }

  staff.name = name;
  staff.phone = phone;
  if (password) staff.password = await bcrypt.hash(password, 10);
  await staff.save();
  res.json(publicUser(staff));
}));

// Remove a staff member (they are logged out on their next click)
app.delete("/api/admin/staff/:id", requireAdmin, safe(async (req, res) => {
  const staff = await User.findOneAndDelete({ _id: req.params.id, role: "staff" });
  if (!staff) return res.status(404).json({ error: "Staff not found" });
  // their unfinished orders go back to "needs approval", so the admin can give them to someone else
  await Order.updateMany(
    { assignedTo: staff._id, status: { $nin: ["served", "cancelled"] } },
    { $unset: { assignedTo: 1, assignedAt: 1 } }
  );
  disconnectStaff(staff._id);
  ordersReset();
  res.json({ message: "Staff removed" });
}));

// ------------------------- TABLES & QR CODES -------------------------

registerTableRoutes(app, safe);

// ------------------------- START -------------------------

// Health check: the frontend pings this to wake the server up (Render free plan sleeps)
app.get("/api/health", (req, res) => res.json({ ok: true }));

connectDB().then(() => {
  const port = process.env.PORT || 5000;
  const server = http.createServer(app); // Express + Socket.IO share one port
  initRealtime(server);
  server.listen(port, () => console.log(`Backend running on port ${port} (live updates on)`));
});
