const { Router } = require("express");
const { Match } = require("../models/Match");
const { Ball } = require("../models/Ball");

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
      .lean();

    return res.json({ balls });
  } catch (err) {
    console.error("Get balls error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
