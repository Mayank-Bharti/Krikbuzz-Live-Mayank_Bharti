const { Router } = require("express");
const { User } = require("../models/User");
const { hashPassword } = require("../utils/password");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { getHubHealth } = require("../services/wsHub");
const {
  startDemoSimulator,
  stopDemoSimulator,
  getSimulatorState,
} = require("../services/simulator");

const router = Router();

router.use(requireAuth, requireAdmin);

router.get("/admins", async (_req, res) => {
  try {
    const admins = await User.find({ role: "admin" }).sort({ createdAt: -1 });
    return res.json({ admins: admins.map((a) => a.toPublicJSON()) });
  } catch (err) {
    console.error("List admins error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/admins", async (req, res) => {
  try {
    const { email, password, name } = req.body ?? {};
    if (!email || !name) {
      return res.status(400).json({ error: "email and name are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });

    if (existing) {
      if (existing.role === "admin") {
        return res.status(409).json({ error: "User is already an admin" });
      }
      existing.role = "admin";
      await existing.save();
      return res.status(200).json({ admin: existing.toPublicJSON() });
    }

    if (!password || typeof password !== "string" || password.length < 6) {
      return res
        .status(400)
        .json({ error: "Password (min 6 chars) is required for new admin" });
    }

    const passwordHash = await hashPassword(password);
    const admin = await User.create({
      email: normalizedEmail,
      name: String(name).trim(),
      passwordHash,
      role: "admin",
    });

    return res.status(201).json({ admin: admin.toPublicJSON() });
  } catch (err) {
    console.error("Add admin error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/admins/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (id === req.user.id) {
      return res.status(400).json({ error: "You cannot delete your own admin account" });
    }

    const deleted = await User.findOneAndDelete({ _id: id, role: "admin" });
    if (!deleted) {
      return res.status(404).json({ error: "Admin not found" });
    }

    return res.json({ deletedId: id });
  } catch (err) {
    console.error("Delete admin error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/admin/health
router.get("/health", (_req, res) => {
  return res.json({
    ...getHubHealth("demo"),
    ...getSimulatorState(),
  });
});

// POST /api/admin/simulator
router.post("/simulator", (req, res) => {
  const { action, intervalMs } = req.body ?? {};
  const state = getSimulatorState();
  if (action === "toggle") {
    if (state.running) stopDemoSimulator();
    else startDemoSimulator(state.intervalMs);
  } else if (action === "speed" && (intervalMs === 3000 || intervalMs === 1500)) {
    startDemoSimulator(intervalMs);
  }
  return res.json(getSimulatorState());
});

module.exports = router;
