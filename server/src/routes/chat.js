const { Router } = require("express");
const { ChatMessage } = require("../models/ChatMessage");
const { User } = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const { moderateChatText } = require("../services/ai");
const { broadcastToMatch } = require("../services/wsHub");

const router = Router();

// Sliding window: max 5 messages per 10 seconds per user
const userTimestamps = new Map();
const WINDOW_MS = 10_000;
const MAX_MSGS = 5;

function isRateLimited(userId) {
  const now = Date.now();
  const list = (userTimestamps.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_MSGS) {
    userTimestamps.set(userId, list);
    return true;
  }
  list.push(now);
  userTimestamps.set(userId, list);
  return false;
}

// GET /api/matches/:id/chat
router.get("/:id/chat", async (req, res) => {
  try {
    const messages = await ChatMessage.find({ matchId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return res.json({ messages: messages.reverse() });
  } catch (err) {
    console.error("Get chat error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/matches/:id/chat
router.post("/:id/chat", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { text } = req.body ?? {};

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Message text is required" });
    }

    if (isRateLimited(req.user.id)) {
      return res
        .status(429)
        .json({ error: "Rate limit exceeded: max 5 messages per 10 seconds" });
    }

    const cleanText = text.trim();
    const mod = await moderateChatText(cleanText);
    if (!mod.allowed) {
      return res.status(422).json({ error: "Message blocked by AI moderation" });
    }

    const user = await User.findById(req.user.id).select("name").lean();
    const msg = await ChatMessage.create({
      matchId: id,
      userId: req.user.id,
      userName: user?.name || req.user.email,
      text: cleanText,
    });

    const payload = { type: "chat", message: msg.toObject() };
    broadcastToMatch(id, payload);

    return res.status(201).json({ message: msg });
  } catch (err) {
    console.error("Post chat error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
