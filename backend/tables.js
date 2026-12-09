// Restaurant tables: QR codes, table sessions, booking and release.
//
// How it works
//   1. Every table has a secret random QR token. The QR code holds the link /t/<number>/<token>.
//      The database keeps a SHA-256 hash of the token (to check scans) and an AES-GCM encrypted
//      copy (so the admin can show / print the QR again). The token itself is never listed.
//   2. A logged-in customer scans the QR -> POST /api/tables/verify checks the token and returns a
//      signed "table session" (valid TABLE_SESSION_HOURS). The browser sends it back in the
//      X-Table-Session header. It is signed with a DIFFERENT secret than login tokens, so it can
//      never be used to log in, and it is tied to the customer and to the table's QR version.
//   3. When an order is placed the server takes the table from that session (never from the
//      browser) and books the table atomically, so two customers can never book the same table.
//      Before that, a scan only marks the table "seated" (the admin sees someone is sitting there).
//      Seated is NOT a booking: it never blocks anyone, and it fades after SEATED_MINUTES without
//      activity (the customer's menu checks in every minute or so while it is open).
//   4. The table is free again only when the admin completes the order(s) or releases the table.
//   5. Regenerating a QR code bumps qrVersion: the old QR and every session made from it stop working.
//   6. Releasing a table (admin release, or completing the last open order) bumps releaseCount:
//      the sessions made before that end, so the customer has to scan again for a new visit.

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Table, Order } = require("./models");
const { requireLogin, requireAdmin } = require("./middleware");
const { orderChanged, tablesChanged } = require("./realtime");

const SESSION_HOURS = Number(process.env.TABLE_SESSION_HOURS) || 4;
const SEATED_MINUTES = 15;
const sessionSecret = () => `${process.env.JWT_SECRET}:table-session`;
const qrKey = () => crypto.createHash("sha256").update(`qr-token:${process.env.QR_SECRET || process.env.JWT_SECRET}`).digest();

// ------------------------- QR tokens -------------------------

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", qrKey(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

function decrypt(value) {
  try {
    const [iv, tag, data] = String(value).split(".").map((p) => Buffer.from(p, "base64url"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", qrKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null; // e.g. the server secret changed: the admin regenerates the QR
  }
}

// A brand-new secret QR token (192 random bits)
function newQr() {
  const token = crypto.randomBytes(24).toString("base64url");
  return { tokenHash: hashToken(token), tokenEnc: encrypt(token), qrCreatedAt: new Date() };
}

// ------------------------- rate limiting (in memory) -------------------------

function rateLimit({ windowMs, max, key, name }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let h = hits.get(k);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
    h.n += 1;
    if (h.n > max) {
      if (h.n === max + 1) console.log(`[security] ${name}: too many attempts from ${k}`);
      res.set("Retry-After", String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: "Too many scan attempts. Please wait a few minutes and try again." });
    }
    next();
  };
}

const scanLimitByIp = rateLimit({ name: "table scan", windowMs: 10 * 60 * 1000, max: 30, key: (req) => `ip:${req.ip}` });
const scanLimitByUser = rateLimit({ name: "table scan", windowMs: 10 * 60 * 1000, max: 12, key: (req) => `user:${req.user.id}` });

// ------------------------- table sessions -------------------------

function makeSession(userId, table) {
  return jwt.sign(
    { typ: "table", uid: String(userId), tid: String(table._id), v: table.qrVersion, r: table.releaseCount || 0 },
    sessionSecret(),
    { expiresIn: `${SESSION_HOURS}h` }
  );
}

const SCAN_AGAIN = "Please scan the QR code on your table again.";

// The verified table of this request, from the X-Table-Session header.
// Returns { table, expiresAt } or { status, code, error }.
async function tableFromSession(req) {
  const raw = req.get("X-Table-Session");
  if (!raw) return { status: 403, code: "NO_TABLE", error: "Please scan the QR code on your table to place an order." };

  let p;
  try {
    p = jwt.verify(raw, sessionSecret());
  } catch (err) {
    const expired = err.name === "TokenExpiredError";
    return { status: 403, code: expired ? "TABLE_EXPIRED" : "TABLE_INVALID", error: `${expired ? "Your table session has expired." : "Your table could not be verified."} ${SCAN_AGAIN}` };
  }
  if (p.typ !== "table" || p.uid !== String(req.user.id) || !mongoose.isValidObjectId(p.tid)) {
    return { status: 403, code: "TABLE_INVALID", error: `Your table could not be verified. ${SCAN_AGAIN}` };
  }

  const table = await Table.findById(p.tid);
  if (!table || table.qrVersion !== p.v) {
    return { status: 403, code: "TABLE_INVALID", error: `This table's QR code has changed. ${SCAN_AGAIN}` };
  }
  if ((table.releaseCount || 0) !== (p.r || 0)) {
    return { status: 403, code: "TABLE_RELEASED", error: `Your visit at Table ${table.number} has ended. To order again, scan the QR code on your table.` };
  }
  if (!table.active) {
    return { status: 403, code: "TABLE_DISABLED", error: "This table is not taking orders right now. Please ask a staff member." };
  }
  return { table, expiresAt: p.exp * 1000 };
}

function statusFor(table, userId) {
  if (!table.active) return "disabled";
  if (!table.bookedBy) return "available";
  return String(table.bookedBy) === String(userId) ? "yours" : "booked";
}

// What a customer may know about a table (never the token, never who booked it)
const customerTable = (t, userId) => ({ number: t.number, label: t.label, status: statusFor(t, userId) });

// ------------------------- booking -------------------------

// Freeing a table also ends the table sessions made before (releaseCount + 1)
const releaseUpdate = { $set: { bookedBy: null, seatedBy: null }, $unset: { bookedAt: 1, seatedAt: 1 }, $inc: { releaseCount: 1 } };
// Undoing a booking made a moment ago (saving the order failed) must NOT end the customer's session
const undoUpdate = { $set: { bookedBy: null }, $unset: { bookedAt: 1 } };

// Book the table for this customer. Atomic: only ONE customer can win a free table.
// The same customer can keep ordering at a table they already booked.
// Returns { newlyBooked, bookedAt } or { error }.
async function bookTable(table, userId) {
  const now = new Date();
  const won = await Table.findOneAndUpdate(
    { _id: table._id, active: true, qrVersion: table.qrVersion, bookedBy: null },
    { $set: { bookedBy: userId, bookedAt: now, seatedBy: null }, $unset: { seatedAt: 1 } }, // seated -> booked
    { new: true }
  );
  if (won) return { newlyBooked: true, bookedAt: now };

  const mine = await Table.exists({ _id: table._id, active: true, qrVersion: table.qrVersion, bookedBy: userId });
  if (mine) return { newlyBooked: false };
  return { error: `Table ${table.number} is already booked by another customer. Please ask a staff member for a free table.` };
}

// Undo a booking made a moment ago (when saving the order failed)
function undoBooking(table, userId, bookedAt) {
  return Table.updateOne({ _id: table._id, bookedBy: userId, bookedAt }, undoUpdate);
}

// Orders of the current booking that are not finished yet (not completed, not cancelled)
function openOrdersFilter(table) {
  return {
    table: table._id,
    user: table.bookedBy,
    status: { $ne: "cancelled" },
    completedAt: null,
    ...(table.bookedAt ? { createdAt: { $gte: new Date(table.bookedAt.getTime() - 1000) } } : {}),
  };
}

// ------------------------- seated (scanned, not ordered yet) -------------------------

const seatedSince = () => new Date(Date.now() - SEATED_MINUTES * 60 * 1000);
const isSeated = (t) => Boolean(t.seatedBy && t.seatedAt && t.seatedAt > seatedSince());
const clearSeated = { $set: { seatedBy: null }, $unset: { seatedAt: 1 } };

// Mark this customer as sitting at this (free) table. Returns true when the admin's view changed.
// Only when nobody else is seated there right now (no flip-flopping between two phones).
async function markSeated(table, userId) {
  if (table.bookedBy) return false; // booked tables show the booking instead
  const now = new Date();
  const mine = table.seatedBy && String(table.seatedBy) === String(userId);
  if (mine && table.seatedAt > new Date(now - 60 * 1000)) return false; // refreshed less than a minute ago
  const r = await Table.updateOne(
    { _id: table._id, bookedBy: null, $or: [{ seatedBy: userId }, { seatedBy: null }, { seatedAt: { $lte: seatedSince() } }] },
    { $set: { seatedBy: userId, seatedAt: now } }
  );
  const newlySeated = r.modifiedCount === 1 && !(mine && isSeated(table));
  // moved tables: they are not sitting at the old one any more
  const moved = await Table.updateMany({ seatedBy: userId, _id: { $ne: table._id } }, clearSeated);
  return newlySeated || moved.modifiedCount > 0;
}

// ------------------------- routes -------------------------

const ADMIN_HIDE = "-tokenHash -tokenEnc";

function cleanNumber(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : null;
}

function registerTableRoutes(app, safe) {
  // ---------- customer ----------

  // Scan a table QR. body: { token, number? }  (number only helps to log failed scans)
  app.post("/api/tables/verify", scanLimitByIp, requireLogin, scanLimitByUser, safe(async (req, res) => {
    if (req.user.role !== "customer") return res.status(403).json({ error: "Please log in with a customer account to order." });

    const token = String(req.body.token || "");
    const table = TOKEN_RE.test(token) ? await Table.findOne({ tokenHash: hashToken(token) }) : null;

    if (!table) {
      // count failed scans on the table the link claims to be, so the admin can notice abuse
      const claimed = cleanNumber(req.body.number);
      if (claimed) await Table.updateOne({ number: claimed }, { $inc: { failedScans: 1 }, $set: { lastFailedAt: new Date() } });
      console.log(`[security] invalid table QR scan (table ${claimed ?? "?"}) by user ${req.user.id} from ${req.ip}`);
      return res.status(400).json({ code: "QR_INVALID", error: "This QR code is not valid any more. Please ask a staff member for help." });
    }
    if (!table.active) {
      return res.status(403).json({ code: "TABLE_DISABLED", error: `Table ${table.number} is not taking orders right now. Please ask a staff member.` });
    }

    await Table.updateOne({ _id: table._id }, { $inc: { scans: 1 }, $set: { lastScanAt: new Date() } });

    // not booked yet (that happens when they order): only show the admin someone is sitting here
    if (await markSeated(table, req.user.id)) tablesChanged();

    res.json({
      session: makeSession(req.user.id, table),
      expiresAt: Date.now() + SESSION_HOURS * 3600 * 1000,
      table: customerTable(table, req.user.id),
    });
  }));

  // The customer's verified table and whether it is free (the menu page checks this now and then)
  app.get("/api/tables/current", requireLogin, safe(async (req, res) => {
    const s = await tableFromSession(req);
    if (s.error) return res.status(s.status).json({ code: s.code, error: s.error });
    if (await markSeated(s.table, req.user.id)) tablesChanged(); // still here: keep "seated" fresh
    res.json({ table: customerTable(s.table, req.user.id), expiresAt: s.expiresAt });
  }));

  // ---------- admin: Tables & QR codes ----------

  app.get("/api/admin/tables", requireAdmin, safe(async (req, res) => {
    const tables = await Table.find().select(ADMIN_HIDE).populate("bookedBy", "name phone").populate("seatedBy", "name phone").sort({ number: 1 }).lean();
    for (const t of tables) {
      t.status = !t.active ? "disabled" : t.bookedBy ? "booked" : isSeated(t) ? "seated" : "available";
      if (t.status !== "seated") { t.seatedBy = null; t.seatedAt = null; }
      t.openOrders = t.bookedBy
        ? await Order.find(openOrdersFilter({ ...t, bookedBy: t.bookedBy._id })).select("status total createdAt").sort({ createdAt: -1 }).lean()
        : [];
    }
    res.json(tables);
  }));

  // The secret QR token of ONE table (admin only), to show / download / print its QR code
  app.get("/api/admin/tables/:id/qr", requireAdmin, safe(async (req, res) => {
    const table = await Table.findById(req.params.id);
    if (!table) return res.status(404).json({ error: "Table not found" });
    const token = decrypt(table.tokenEnc);
    if (!token) return res.status(409).json({ code: "QR_UNREADABLE", error: "This QR code can't be shown (the server key changed). Regenerate it to get a new one." });
    res.setHeader("Cache-Control", "no-store");
    res.json({ number: table.number, token, qrVersion: table.qrVersion, qrCreatedAt: table.qrCreatedAt });
  }));

  app.post("/api/admin/tables", requireAdmin, safe(async (req, res) => {
    let number = req.body.number === undefined || req.body.number === "" ? null : cleanNumber(req.body.number);
    if (req.body.number !== undefined && req.body.number !== "" && !number) return res.status(400).json({ error: "Table number must be a whole number from 1 to 9999" });
    if (!number) {
      const last = await Table.findOne().sort({ number: -1 }).select("number");
      number = (last?.number || 0) + 1;
    }
    if (await Table.exists({ number })) return res.status(400).json({ error: `Table ${number} already exists` });
    const label = String(req.body.label || "").trim().slice(0, 40);
    const table = await Table.create({ number, label, ...newQr() });
    tablesChanged();
    res.status(201).json(await Table.findById(table._id).select(ADMIN_HIDE));
  }));

  // Edit number / label, or enable / disable
  app.put("/api/admin/tables/:id", requireAdmin, safe(async (req, res) => {
    const table = await Table.findById(req.params.id);
    if (!table) return res.status(404).json({ error: "Table not found" });

    if (req.body.number !== undefined) {
      const number = cleanNumber(req.body.number);
      if (!number) return res.status(400).json({ error: "Table number must be a whole number from 1 to 9999" });
      if (number !== table.number && (await Table.exists({ number }))) return res.status(400).json({ error: `Table ${number} already exists` });
      if (number !== table.number && table.bookedBy) return res.status(400).json({ error: "Release this table before changing its number" });
      table.number = number;
    }
    if (req.body.label !== undefined) table.label = String(req.body.label || "").trim().slice(0, 40);
    if (req.body.active !== undefined) {
      if (!req.body.active && table.bookedBy) return res.status(400).json({ error: "Release this table before disabling it" });
      table.active = Boolean(req.body.active);
    }
    await table.save();
    tablesChanged(table.bookedBy);
    res.json(await Table.findById(table._id).select(ADMIN_HIDE));
  }));

  // New QR code: the old QR and all table sessions made from it stop working
  app.post("/api/admin/tables/:id/regenerate", requireAdmin, safe(async (req, res) => {
    const table = await Table.findByIdAndUpdate(
      req.params.id,
      { $set: { ...newQr(), failedScans: 0, seatedBy: null }, $unset: { lastFailedAt: 1, seatedAt: 1 }, $inc: { qrVersion: 1 } },
      { new: true }
    ).select(ADMIN_HIDE);
    if (!table) return res.status(404).json({ error: "Table not found" });
    tablesChanged(table.bookedBy); // old sessions stop working: the seated customer re-checks
    res.json(table);
  }));

  // Make a booked table free again (open orders are NOT changed)
  app.post("/api/admin/tables/:id/release", requireAdmin, safe(async (req, res) => {
    const before = await Table.findOneAndUpdate({ _id: req.params.id, bookedBy: { $ne: null } }, releaseUpdate).select("bookedBy");
    if (!before) return res.status(400).json({ error: "This table is not booked" });
    tablesChanged(before.bookedBy); // the customer's visit ends on their phone right away
    res.json(await Table.findById(before._id).select(ADMIN_HIDE));
  }));

  app.delete("/api/admin/tables/:id", requireAdmin, safe(async (req, res) => {
    const table = await Table.findOneAndDelete({ _id: req.params.id, bookedBy: null });
    if (!table) {
      const exists = await Table.exists({ _id: req.params.id });
      return res.status(exists ? 400 : 404).json({ error: exists ? "Release this table before removing it" : "Table not found" });
    }
    tablesChanged();
    res.json({ message: `Table ${table.number} removed` });
  }));

  // ---------- admin: complete an order (frees the table when nothing else is open) ----------

  app.put("/api/admin/orders/:id/complete", requireAdmin, safe(async (req, res) => {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, status: "served", completedAt: null },
      { completedAt: new Date() },
      { new: true }
    ).populate("user", "name phone").populate("assignedTo", "name phone");

    if (!order) {
      const existing = await Order.findById(req.params.id).select("status completedAt");
      if (!existing) return res.status(404).json({ error: "Order not found" });
      if (existing.completedAt) return res.status(400).json({ error: "This order is already completed" });
      return res.status(400).json({ error: "Only served orders can be completed" });
    }

    let released = false;
    let stillOpen = 0;
    if (order.table) {
      const table = await Table.findById(order.table);
      if (table?.bookedBy && String(table.bookedBy) === String(order.user._id)) {
        stillOpen = await Order.countDocuments(openOrdersFilter(table));
        if (stillOpen === 0) {
          const r = await Table.updateOne({ _id: table._id, bookedBy: table.bookedBy, bookedAt: table.bookedAt }, releaseUpdate);
          released = r.modifiedCount === 1;
        }
      }
    }
    orderChanged(order, "completed");
    tablesChanged(released ? order.user : null);
    res.json({ order, released, stillOpen });
  }));
}

module.exports = { registerTableRoutes, tableFromSession, bookTable, undoBooking, newQr };
