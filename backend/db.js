// Connects to MongoDB, then adds starting data (menu + admin account) the first time.

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { User, Menu, Category, Table } = require("./models");
const { newQr } = require("./tables");

async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri || uri.includes("PASTE_YOUR")) {
    console.log("\nOpen backend/.env and paste your MongoDB Atlas link in MONGO_URI\n");
    process.exit(1);
  }

  try {
    await mongoose.connect(uri);
    console.log("MongoDB connected");
  } catch (error) {
    console.log("\nCould not connect to MongoDB:", error.message);
    console.log("Check: 1) password in the link is correct  2) Atlas Network Access allows your IP\n");
    process.exit(1);
  }

  await addStartingData();
}

async function addStartingData() {
  // Starting menu (only if the menu is empty)
  if ((await Menu.countDocuments()) === 0) {
    await Menu.insertMany([
      { name: "Fried Rice", category: "Rice", price: 180, emoji: "🍚", description: "Wok-tossed rice with egg and fresh vegetables." },
      { name: "Chicken Biryani", category: "Rice", price: 290, emoji: "🍛", description: "Fragrant basmati rice slow-cooked with spiced chicken." },
      { name: "Chicken Fry", category: "Chicken", price: 220, emoji: "🍗", description: "Crispy golden fried chicken, served hot." },
      { name: "Chicken Wings", category: "Chicken", price: 240, emoji: "🍖", description: "Six wings in a smoky house marinade." },
      { name: "Beef Burger", category: "Fast food", price: 250, emoji: "🍔", description: "Grilled beef patty, cheese and crisp lettuce." },
      { name: "Margherita Pizza", category: "Fast food", price: 450, emoji: "🍕", description: "Tomato, mozzarella and basil on a thin crust." },
      { name: "Chicken Noodles", category: "Noodles", price: 160, emoji: "🍜", description: "Stir-fried noodles with chicken and vegetables." },
      { name: "Spaghetti", category: "Noodles", price: 320, emoji: "🍝", description: "Spaghetti in a creamy garlic sauce." },
      { name: "Cold Coffee", category: "Drinks", price: 120, emoji: "🥤", description: "Chilled coffee blended with milk and ice." },
      { name: "Fresh Lime Soda", category: "Drinks", price: 90, emoji: "🍋", description: "Sweet or salty, fizzy and refreshing." },
    ]);
    console.log("Starting menu added");
  }

  // Starting categories (only if there are none yet).
  // Keeps the old fixed list, plus any category already used by a dish.
  if ((await Category.countDocuments()) === 0) {
    const used = (await Menu.distinct("category")).filter(Boolean);
    const names = [...new Set(["Rice", "Chicken", "Fast food", "Noodles", "Drinks", ...used])];
    await Category.insertMany(names.map((name, i) => ({ name, order: i })));
    console.log("Starting categories added");
  }

  // Starting tables 1-8, each with its own secret QR code (only if there are no tables yet)
  if ((await Table.countDocuments()) === 0) {
    await Table.insertMany([1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({ number, ...newQr() })));
    console.log("Starting tables 1-8 added (print their QR codes in Admin › Tables & QR codes)");
  }

  // Admin account (only if there is no admin yet).
  // We check the ROLE, not only the phone: the admin can change their phone in Profile settings,
  // and we must never create a second admin with the default password after that.
  const phone = process.env.ADMIN_PHONE || "01700000000";
  if (!(await User.exists({ role: "admin" })) && !(await User.exists({ phone }))) {
    await User.create({
      name: process.env.ADMIN_NAME || "Admin",
      phone,
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD || "admin123", 10),
      role: "admin",
    });
    console.log(`Admin account created. Phone: ${phone}`);
  }
}

module.exports = connectDB;
