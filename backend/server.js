// The backend. All API routes live here.

require("dotenv").config(); // reads the .env file

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const connectDB = require("./db");
const { User, Menu, Category, Settings, Order, STATUSES, AVAILABILITY } = require("./models");
const { requireLogin, requireAdmin, requireStaff } = require("./middleware");

const app = express();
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

// ------------------------- CUSTOMER ORDERS -------------------------

// Place an order. We read the prices from the database (never trust prices sent by the browser).
app.post("/api/orders", requireLogin, safe(async (req, res) => {
  const { table_no, items } = req.body;
  if (!table_no || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Choose a table and at least one item" });
  }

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

  const total = orderItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const order = await Order.create({ user: req.user.id, table_no: Number(table_no), items: orderItems, total });
  res.status(201).json(order);
}));

// The logged-in customer's own orders (newest first).
// With ?page=&limit= it returns { items, total, page, pages, limit }.
app.get("/api/orders/mine", requireLogin, safe(async (req, res) => {
  const filter = { user: req.user.id };
  const pg = readPage(req.query);
  if (!pg) return res.json(await Order.find(filter).sort({ createdAt: -1 }));
  res.json(await paged(Order, filter, pg, (q) => q.sort({ createdAt: -1 })));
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
  if (order) return res.json(order);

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
  if (order) return res.json(order);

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
  return { userFields: "name", hide: "-total -items.price -rating -feedback -ratedAt" };
}

// With ?page=&limit=&status= it returns one page plus the count of every status (for the tabs).
app.get("/api/manage/orders", requireStaff, safe(async (req, res) => {
  const view = viewFor(req.user.role);
  const build = (q) => q.select(view.hide).populate("user", view.userFields).sort({ createdAt: -1 });

  const pg = readPage(req.query);
  if (!pg) return res.json(await build(Order.find()));

  const status = String(req.query.status || "all");
  const filter = status === "all" ? {} : { status };

  const counts = { all: 0, placed: 0, preparing: 0, ready: 0, served: 0, cancelled: 0 };
  for (const row of await Order.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }

  res.json({ ...(await paged(Order, filter, pg, build)), counts });
}));

// Move an order ONE step forward: placed -> preparing -> ready -> served
// The old step is part of the search, so skipping steps, going back,
// or moving a cancelled order is impossible.
app.put("/api/manage/orders/:id/status", requireStaff, safe(async (req, res) => {
  const index = STATUSES.indexOf(req.body.status);
  if (index < 1) return res.status(400).json({ error: "Unknown status" });

  const view = viewFor(req.user.role);
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: STATUSES[index - 1] },
    { status: req.body.status },
    { new: true }
  )
    .select(view.hide)
    .populate("user", view.userFields);

  if (!order) {
    return res.status(400).json({ error: "This order can't move to that step. It may have been cancelled or already updated." });
  }
  res.json(order);
}));

// ------------------------- ADMIN: CANCEL ANY ORDER -------------------------

// Admin can cancel until the order is served (staff can NOT, there is no route for them)
app.put("/api/admin/orders/:id/cancel", requireAdmin, safe(async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: { $nin: ["cancelled", "served"] } },
    { status: "cancelled", cancelledBy: "admin", cancelledAt: new Date() },
    { new: true }
  ).populate("user", "name phone");

  if (!order) return res.status(404).json({ error: "This order can't be cancelled (not found, already cancelled, or already served)" });
  res.json(order);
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
  for (const field of ["name", "description", "price", "category", "image", "availability"]) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (data.image !== undefined) data.image = String(data.image).trim();
  return data;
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

  const error = menuError(data) || (await categoryError(data));
  if (error) return res.status(400).json({ error });

  data.price = Number(data.price);
  res.status(201).json(await Menu.create(data));
}));

// Update a dish (also used to change availability: send only { availability: "late" })
app.put("/api/admin/menu/:id", requireAdmin, safe(async (req, res) => {
  const data = pickMenuFields(req.body);

  const error = menuError(data) || (await categoryError(data));
  if (error) return res.status(400).json({ error });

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
  res.json({ message: "Staff removed" });
}));

// ------------------------- START -------------------------

connectDB().then(() => {
  const port = process.env.PORT || 5000;
  // app.listen(port, () => console.log(`Backend running on http://localhost:${port}`));
  app.listen(port, () => console.log(`Backend running on Render Live Server`));
});
