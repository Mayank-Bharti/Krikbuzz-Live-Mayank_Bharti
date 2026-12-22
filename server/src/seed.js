require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { User } = require("./models/User");
const { hashPassword } = require("./utils/password");

async function seedAdmin() {
  await connectDB();

  const adminEmail = (process.env.ADMIN_EMAIL || "admin@krikbuzz.live").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin@123456";
  const adminName = process.env.ADMIN_NAME || "Match Admin";

  const existing = await User.findOne({ email: adminEmail });
  if (existing) {
    if (existing.role !== "admin") {
      existing.role = "admin";
      await existing.save();
      console.log(`Existing user promoted to admin: ${adminEmail}`);
    } else {
      console.log(`Admin already exists: ${adminEmail}`);
    }
  } else {
    const passwordHash = await hashPassword(adminPassword);
    await User.create({
      email: adminEmail,
      name: adminName,
      passwordHash,
      role: "admin",
    });
    console.log(`Admin seeded: ${adminEmail}`);
  }

  await mongoose.disconnect();
}

seedAdmin().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
