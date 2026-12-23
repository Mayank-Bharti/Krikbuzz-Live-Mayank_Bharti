const { Router } = require("express");
const { Match } = require("../models/Match");
const { Prediction } = require("../models/Prediction");
const { User } = require("../models/User");
const { requireAuth } = require("../middleware/auth");

const router = Router();
const VALID_BUCKETS = ["0-5", "6-10", "11+"];

// POST /api/matches/:id/predictions
router.post("/:id/predictions", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { innings, over, bucket } = req.body ?? {};

    if (
      typeof innings !== "number" ||
      typeof over !== "number" ||
      !VALID_BUCKETS.includes(bucket)
    ) {
      return res.status(400).json({
        error: "Valid innings (number), over (number), and bucket ('0-5', '6-10', '11+') are required",
      });
    }

    const match = await Match.findOne({ matchId: id });
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const currentOver = Math.floor((match.scoreboard?.legalBalls || 0) / 6);
    if (
      innings < match.currentInnings ||
      (innings === match.currentInnings && over <= currentOver && (match.scoreboard?.legalBalls || 0) > 0)
    ) {
      return res.status(400).json({ error: "Predictions are locked once the over starts" });
    }

    const existing = await Prediction.findOne({
      matchId: id,
      userId: req.user.id,
      innings,
      over,
    }).lean();
    if (existing) {
      return res.status(409).json({ error: "You already predicted this over" });
    }

    const user = await User.findById(req.user.id).select("name").lean();
    const prediction = await Prediction.create({
      matchId: id,
      userId: req.user.id,
      userName: user?.name || req.user.email,
      innings,
      over,
      bucket,
    });

    return res.status(201).json({ prediction });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: "You already predicted this over" });
    }
    console.error("Prediction error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/matches/:id/leaderboard
router.get("/:id/leaderboard", async (req, res) => {
  try {
    const { id } = req.params;
    const leaderboard = await Prediction.aggregate([
      { $match: { matchId: id } },
      {
        $group: {
          _id: "$userId",
          name: { $first: "$userName" },
          points: { $sum: "$points" },
          predictionsCount: { $sum: 1 },
        },
      },
      { $sort: { points: -1, predictionsCount: -1 } },
      { $limit: 50 },
      {
        $project: {
          _id: 0,
          userId: "$_id",
          name: 1,
          points: 1,
          predictionsCount: 1,
        },
      },
    ]);

    return res.json({ leaderboard });
  } catch (err) {
    console.error("Leaderboard error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
