const { Router } = require("express");
const { Match } = require("../models/Match");
const { Ball } = require("../models/Ball");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { generateNextBall } = require("../services/simulator");

const router = Router();

// GET /api/matches
router.get("/", async (_req, res) => {
  try {
    const matches = await Match.find().sort({ createdAt: -1 }).lean();
    return res.json({ matches });
  } catch (err) {
    console.error("List matches error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/matches/:id/balls?since=<seq>
router.get("/:id/balls", async (req, res) => {
  try {
    const { id } = req.params;
    const sinceRaw = req.query.since;
    const since = sinceRaw !== undefined ? Number(sinceRaw) : 0;

    if (Number.isNaN(since) || since < 0) {
      return res.status(400).json({ error: "Invalid 'since' sequence number" });
    }

    const balls = await Ball.find({
      matchId: id,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .limit(200)
      .lean();

    return res.json({ balls });
  } catch (err) {
    console.error("Get balls error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/matches/:id/simulate (admin only)
router.post("/:id/simulate", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { forceWicket } = req.body ?? {};
    const ball = await generateNextBall(id, { forceWicket: Boolean(forceWicket) });
    if (!ball) {
      return res.status(404).json({ error: "Match not found" });
    }
    return res.status(201).json({ ball });
  } catch (err) {
    console.error("Simulate error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
