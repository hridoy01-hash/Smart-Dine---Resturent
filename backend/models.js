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
  price: { type: Number, required: true },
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

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // who ordered
    table_no: { type: Number, required: true },                                  // restaurant table
    items: [{ name: String, emoji: String, image: String, price: Number, qty: Number }],        // what they ordered
    total: { type: Number, required: true },

    // the 4 steps, or "cancelled"
    status: { type: String, enum: [...STATUSES, "cancelled"], default: "placed" },
    cancelledBy: { type: String, enum: ["customer", "admin"] },
    cancelledAt: Date,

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
  Order: mongoose.model("Order", orderSchema),
};
