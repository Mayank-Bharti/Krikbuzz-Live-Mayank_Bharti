const { Match } = require("../models/Match");
const { Ball } = require("../models/Ball");
const { Prediction } = require("../models/Prediction");
const { applyBallToScoreboard } = require("../utils/scoreboard");
const { broadcastToMatch } = require("./wsHub");
const { generateBallCommentary, generateInningsSummary } = require("./ai");

const BATTERS = ["R. Sharma", "V. Kohli", "S. Gill", "S. Yadav", "H. Pandya", "R. Jadeja"];
const BOWLERS = ["M. Starc", "P. Cummins", "J. Hazlewood", "A. Zampa", "M. Marsh"];

function getBucket(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

function scorePrediction(predicted, actual) {
  if (predicted === actual) return 10;
  const order = ["0-5", "6-10", "11+"];
  return Math.abs(order.indexOf(predicted) - order.indexOf(actual)) === 1 ? 3 : 0;
}

async function scoreCompletedOver(matchId, innings, over) {
  const overBalls = await Ball.find({ matchId, innings, over }).lean();
  const totalRuns = overBalls.reduce((sum, b) => sum + (b.runs || 0), 0);
  const actualBucket = getBucket(totalRuns);

  const pending = await Prediction.find({ matchId, innings, over, scored: false });
  for (const pred of pending) {
    pred.points = scorePrediction(pred.bucket, actualBucket);
    pred.scored = true;
    await pred.save();
  }
}
function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateDeliveryOutcome() {
  const roll = Math.random();
  if (roll < 0.06) {
    return { runs: 0, isExtra: false, extraType: null, isWicket: true };
  }
  if (roll < 0.12) {
    return { runs: 1, isExtra: true, extraType: "wide", isWicket: false };
  }
  if (roll < 0.15) {
    return { runs: 1, isExtra: true, extraType: "noball", isWicket: false };
  }
  const runChoices = [0, 0, 1, 1, 1, 2, 2, 4, 6];
  return {
    runs: pickRandom(runChoices),
    isExtra: false,
    extraType: null,
    isWicket: false,
  };
}

async function generateNextBall(matchId = "demo", { forceWicket = false } = {}) {
  let match = await Match.findOne({ matchId });
  if (!match) return null;

  // Loop forever for demo match: reset after 20 overs (120 legal balls) or 10 wickets
  if (
    matchId === "demo" &&
    (match.scoreboard.legalBalls >= 120 || match.scoreboard.wickets >= 10)
  ) {
    const finishedInnings = match.currentInnings;
    const endedMatchSnapshot = {
      title: match.title,
      currentInnings: finishedInnings,
      scoreboard: { ...match.scoreboard.toObject?.() || match.scoreboard },
    };
    Ball.find({ matchId, innings: finishedInnings })
      .lean()
      .then((inningsBalls) => generateInningsSummary(endedMatchSnapshot, inningsBalls))
      .then((summary) => {
        broadcastToMatch(matchId, {
          type: "innings_summary",
          innings: finishedInnings,
          summary,
        });
      })
      .catch((err) => console.error("Innings summary error:", err.message));

    match.target = finishedInnings === 1 ? (match.scoreboard.runs || 0) + 1 : null;
    match.scoreboard = {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: 0,
      overs: "0.0",
      runRate: 0,
    };
    match.currentInnings = match.currentInnings === 1 ? 2 : 1;
  }

  const outcome = forceWicket
    ? { runs: 0, isExtra: false, extraType: null, isWicket: true }
    : generateDeliveryOutcome();
  const nextSeq = match.lastSeq + 1;
  const currentLegal = match.scoreboard.legalBalls;
  const over = Math.floor(currentLegal / 6);
  const ballInOver = (currentLegal % 6) + (outcome.isExtra ? 0 : 1);

  const ballDoc = await Ball.create({
    matchId,
    seq: nextSeq,
    innings: match.currentInnings,
    over,
    ballInOver: ballInOver || 1,
    runs: outcome.runs,
    isExtra: outcome.isExtra,
    extraType: outcome.extraType,
    isWicket: outcome.isWicket,
    batter: pickRandom(BATTERS),
    bowler: pickRandom(BOWLERS),
    commentary: "",
  });

  match.lastSeq = nextSeq;
  match.scoreboard = applyBallToScoreboard(match.scoreboard, outcome);
  await match.save();

  // Score predictions when the 6th legal ball completes an over
  if (!outcome.isExtra && match.scoreboard.legalBalls > 0 && match.scoreboard.legalBalls % 6 === 0) {
    scoreCompletedOver(matchId, match.currentInnings, over).catch((err) => {
      console.error("Over scoring error:", err.message);
    });
  }

  const ballPayload = {
    type: "ball",
    ...ballDoc.toObject(),
    target: match.target,
    scoreboard: match.scoreboard,
  };

  broadcastToMatch(matchId, ballPayload);

  // Non-blocking async AI commentary
  generateBallCommentary(ballDoc)
    .then(async (commentary) => {
      if (!commentary) return;
      await Ball.updateOne({ _id: ballDoc._id }, { $set: { commentary } });
      broadcastToMatch(matchId, {
        type: "commentary",
        seq: nextSeq,
        commentary,
      });
    })
    .catch((err) => {
      console.error("Async commentary error:", err.message);
    });

  return ballPayload;
}

let demoTimer = null;
let demoIntervalMs = 2500;

function startDemoSimulator(intervalMs = demoIntervalMs) {
  demoIntervalMs = intervalMs;
  if (demoTimer) clearInterval(demoTimer);
  demoTimer = setInterval(() => {
    generateNextBall("demo").catch((err) => {
      console.error("Demo simulator error:", err.message);
    });
  }, demoIntervalMs);
  console.log(`Demo ball simulator started (every ${demoIntervalMs}ms)`);
  return demoTimer;
}

function stopDemoSimulator() {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
  }
}

function getSimulatorState() {
  return { running: Boolean(demoTimer), intervalMs: demoIntervalMs };
}

module.exports = {
  generateNextBall,
  startDemoSimulator,
  stopDemoSimulator,
  getSimulatorState,
};
