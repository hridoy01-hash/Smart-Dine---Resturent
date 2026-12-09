// Live updates with Socket.IO.
//
// The browser connects with its login token. Each connection joins rooms:
//   admins          every admin
//   staff:<id>      one staff member (only the orders assigned to them)
//   user:<id>       one customer (their own orders and table)
//
// Events only say WHAT changed ("order 123 is now preparing"). The browser then reloads
// the data through the normal API, so each role still sees only what it may see
// (staff never get prices or phone numbers, even through a live event).
//
//   order:changed  { id, kind, status, table_no, staffId?, staffName?, cancelledBy? }
//                  kind = placed | approved | status | cancelled | completed | discount | rated | reassigned
//   tables:changed {}                          (admins: the Tables page reloads)
//   table:changed  {}                          (a customer: re-check the table session)

const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const { User } = require("./models");

let io = null;

function initRealtime(server) {
  io = new Server(server, {
    cors: { origin: "*" }, // login is by token (not cookies), so any site may connect
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  // Check the login token before the connection is accepted
  io.use(async (socket, next) => {
    try {
      const user = jwt.verify(String(socket.handshake.auth?.token || ""), process.env.JWT_SECRET);
      if (user.role === "staff" && !(await User.exists({ _id: user.id, role: "staff" }))) {
        return next(new Error("This staff account was removed"));
      }
      socket.user = user;
      next();
    } catch {
      next(new Error("Please log in again"));
    }
  });

  io.on("connection", (socket) => {
    const { id, role } = socket.user;
    if (role === "admin") socket.join("admins");
    else if (role === "staff") socket.join(`staff:${id}`);
    else socket.join(`user:${id}`);
  });

  return io;
}

const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

// Tell everyone who can see this order that it changed.
// extraStaff = a staff member who should also reload (e.g. the order was taken away from them).
function orderChanged(order, kind, { extraStaff, by } = {}) {
  if (!io || !order) return;
  const userId = idOf(order.user);
  const staffId = idOf(order.assignedTo);
  const payload = {
    id: String(order._id),
    kind,
    status: order.status,
    table_no: order.table_no,
    staffId,
    staffName: order.assignedTo?.name,
    cancelledBy: order.cancelledBy,
    etaAt: order.etaAt,
    by,
  };
  const rooms = ["admins"];
  if (userId) rooms.push(`user:${userId}`);
  if (staffId) rooms.push(`staff:${staffId}`);
  if (extraStaff && String(extraStaff) !== staffId) rooms.push(`staff:${extraStaff}`);
  io.to(rooms).emit("order:changed", payload);
}

// The Tables page should reload. bookedBy = a customer whose table session may have ended.
function tablesChanged(bookedBy) {
  if (!io) return;
  io.to("admins").emit("tables:changed", {});
  if (bookedBy) io.to(`user:${idOf(bookedBy)}`).emit("table:changed", {});
}

// Many orders changed at once (e.g. a staff member was removed and their orders went back to "needs approval")
function ordersReset() {
  if (!io) return;
  io.to("admins").emit("order:changed", { kind: "bulk" });
}

// Close the live connections of a removed staff member
function disconnectStaff(staffId) {
  if (io) io.in(`staff:${staffId}`).disconnectSockets(true);
}

module.exports = { initRealtime, orderChanged, tablesChanged, ordersReset, disconnectStaff };
