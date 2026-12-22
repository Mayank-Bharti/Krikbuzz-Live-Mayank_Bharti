const mongoose = require("mongoose");

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    innings: {
      type: Number,
      required: true,
      default: 1,
    },
    over: {
      type: Number,
      required: true,
    },
    ballInOver: {
      type: Number,
      required: true,
    },
    runs: {
      type: Number,
      required: true,
      default: 0,
    },
    isExtra: {
      type: Boolean,
      default: false,
    },
    extraType: {
      type: String,
      enum: ["wide", "noball", null],
      default: null,
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    batter: {
      type: String,
      required: true,
    },
    bowler: {
      type: String,
      required: true,
    },
    commentary: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

const Ball = mongoose.model("Ball", ballSchema);
module.exports = { Ball };
