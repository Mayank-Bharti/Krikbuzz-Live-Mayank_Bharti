const mongoose = require("mongoose");

const scoreboardSchema = new mongoose.Schema(
  {
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
    overs: { type: String, default: "0.0" },
    runRate: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    teamA: { type: String, required: true, trim: true },
    teamB: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["live", "completed"],
      default: "live",
    },
    currentInnings: { type: Number, default: 1 },
    target: { type: Number, default: null },
    lastSeq: { type: Number, default: 0 },
    scoreboard: {
      type: scoreboardSchema,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

const Match = mongoose.model("Match", matchSchema);
module.exports = { Match };
