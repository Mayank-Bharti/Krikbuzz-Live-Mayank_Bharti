const { Router } = require("express");
const { Match } = require("../models/Match");
const { Ball } = require("../models/Ball");
const { answerMatchQuestion } = require("../services/ai");

const router = Router();

// POST /api/matches/:id/ask
router.post("/:id/ask", async (req, res) => {
  try {
    const { id } = req.params;
    const { question } = req.body ?? {};

    if (!question || typeof question !== "string" || !question.trim()) {
      return res.status(400).json({ error: "question is required" });
    }

    const match = await Match.findOne({ matchId: id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const balls = await Ball.find({ matchId: id }).sort({ seq: 1 }).lean();
    const answer = await answerMatchQuestion(match, balls, question.trim());

    return res.json({ answer });
  } catch (err) {
    console.error("Ask match error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
