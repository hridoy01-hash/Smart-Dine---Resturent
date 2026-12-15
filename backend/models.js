// "Schemas" = the shape of our data. We have 3 collections: users, menus, orders.

const mongoose = require("mongoose");

// The 4 steps of an order, in order.
const STATUSES = ["placed", "preparing", "ready", "served"];

// Can customers order this dish right now?
const AVAILABILITY = ["available", "late", "not_available"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true }, // used to log in
    password: { type: String, required: true },            // saved as a hash, never plain text
    role: { type: String, enum: ["customer", "staff", "admin"], default: "customer" },
    avatar: { type: String, default: "" },                 // link (URL) of the profile photo
  },
  { timestamps: true }
);

const menuSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: String,
  price: { type: Number, required: true },        // the SALE price: what the customer pays
  comparePrice: { type: Number, default: null },  // optional "was" price, shown struck through (must be higher than price)
  category: String,
  emoji: String,  // old icon, only used when a dish has no image
  image: String,  // link (URL) of the dish photo
  availability: { type: String, enum: AVAILABILITY, default: "available" },
});

// Menu categories (Rice, Chicken ...). The admin adds / renames / removes them.
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    order: { type: Number, default: 0 }, // shown in this order (oldest first)
  },
  { timestamps: true }
);

// Website content the admin can change (one document only, key "site").
// Empty values mean "use the built-in default" on the frontend.
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "site", unique: true },
    businessName: { type: String, default: "" },
    logo: { type: String, default: "" },      // image link (URL)
    favicon: { type: String, default: "" },   // image link (URL)
    heroTitle: { type: String, default: "" },
    heroText: { type: String, default: "" },
    heroImage: { type: String, default: "" }, // image link (URL)
  },
  { timestamps: true }
);

// Coupon codes made by the admin.
// How many times a coupon was used is counted from the (not cancelled) orders,
// so cancelling an order gives the use back automatically.
const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    title: { type: String, default: "" },        // short text the customer sees, e.g. "Weekend treat"
    type: { type: String, enum: ["percent", "fixed"], default: "percent" },
    value: { type: Number, required: true },     // 10 = 10% (percent) or ৳10 (fixed)
    minOrder: { type: Number, default: 0 },      // order must be at least this much
    maxDiscount: { type: Number, default: 0 },   // cap for percent coupons (0 = no cap)
    expiresAt: { type: Date, default: null },    // null = never expires
    usageLimit: { type: Number, default: 0 },    // total uses for everyone (0 = no limit)
    perCustomer: { type: Number, default: 1 },   // uses per customer (0 = no limit)
    audience: { type: String, enum: ["all", "selected"], default: "all" },
    customers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], // when audience = "selected"
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// A restaurant table with its secret QR code (see tables.js)
const tableSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, unique: true, min: 1 },
    label: { type: String, default: "" },               // e.g. "Window seat"
    active: { type: Boolean, default: true },           // disabled tables can't be scanned or ordered from
    tokenHash: { type: String, required: true, unique: true }, // SHA-256 of the secret QR token
    tokenEnc: { type: String, required: true },          // the token, encrypted, so the admin can print it again
    qrVersion: { type: Number, default: 1 },             // +1 on regenerate: old QR + old sessions stop working
    qrCreatedAt: Date,
    bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    bookedAt: Date,
    seatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // scanned the QR, has not ordered yet (NOT a booking)
    seatedAt: Date,                                      // last time that customer was active at this table
    releaseCount: { type: Number, default: 0 },          // +1 each time the table is freed: older sessions end
    scans: { type: Number, default: 0 },
    lastScanAt: Date,
    failedScans: { type: Number, default: 0 },           // wrong / old QR links that claimed this table
    lastFailedAt: Date,
  },
  { timestamps: true }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // who ordered
    table_no: { type: Number, required: true },                                  // restaurant table
    items: [{ name: String, emoji: String, image: String, price: Number, qty: Number }],        // what they ordered
    subtotal: Number,                          // items added up (old orders don't have it: then subtotal = total)
    discount: { type: Number, default: 0 },    // money taken off
    discountType: { type: String, enum: ["coupon", "manual"] },
    couponCode: String,                        // when discountType = "coupon"
    discountBy: { type: String, enum: ["customer", "admin"] }, // who applied it
    total: { type: Number, required: true },   // what the customer pays = subtotal - discount
    note: { type: String, trim: true, maxlength: 300 }, // optional instructions from the customer ("no onion", "extra spicy")

    // the 4 steps, or "cancelled"
    status: { type: String, enum: [...STATUSES, "cancelled"], default: "placed" },
    cancelledBy: { type: String, enum: ["customer", "admin"] },
    cancelledAt: Date,

    // The admin approves a new order by giving it to ONE staff member.
    // Only that staff member sees and manages it.
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    assignedAt: Date,

    // Estimated time: set by the admin when approving, changed any time by the admin or the staff member.
    // etaAt = when the food should reach the table; etaMinutes = the last estimate given (minutes from etaSetAt).
    etaMinutes: Number,
    etaAt: Date,
    etaSetAt: Date,
    etaBy: { type: String, enum: ["admin", "staff"] },

    // when each step happened (older orders don't have them)
    preparingAt: Date,
    readyAt: Date,
    servedAt: Date,

    // the verified table (from the customer's QR table session) and when the admin completed the order
    table: { type: mongoose.Schema.Types.ObjectId, ref: "Table" },
    completedAt: { type: Date, default: null },

    // customer rating (only after the order is served)
    rating: { type: Number, min: 1, max: 5 },
    feedback: String,
    ratedAt: Date,
  },
  { timestamps: true } // adds createdAt and updatedAt automatically
);

module.exports = {
  STATUSES,
  AVAILABILITY,
  User: mongoose.model("User", userSchema),
  Menu: mongoose.model("Menu", menuSchema),
  Category: mongoose.model("Category", categorySchema),
  Settings: mongoose.model("Settings", settingsSchema),
  Coupon: mongoose.model("Coupon", couponSchema),
  Order: mongoose.model("Order", orderSchema),
  Table: mongoose.model("Table", tableSchema),
};
