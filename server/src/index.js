require("dotenv").config();
const http = require("http");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const connectDB = require("./config/db");
const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");
const matchRoutes = require("./routes/matches");
const predictionRoutes = require("./routes/predictions");
const chatRoutes = require("./routes/chat");
const askRoutes = require("./routes/ask");
const { Match } = require("./models/Match");
const { attachWebSocketHub } = require("./services/wsHub");
const { startDemoSimulator } = require("./services/simulator");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 5000;

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many auth requests, please try again later." },
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api/matches", predictionRoutes);
app.use("/api/matches", chatRoutes);
app.use("/api/matches", askRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: "demo" });
  if (!existing) {
    await Match.create({
      matchId: "demo",
      title: "IND vs AUS — Live T20",
      teamA: "IND",
      teamB: "AUS",
      status: "live",
      currentInnings: 1,
      lastSeq: 0,
    });
    console.log("Seeded default 'demo' match");
  }
}

connectDB().then(async () => {
  await ensureDemoMatch();
  const server = http.createServer(app);
  attachWebSocketHub(server);
  server.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    startDemoSimulator(2500);
  });
});
