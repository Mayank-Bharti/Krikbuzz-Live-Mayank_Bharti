const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatOvers,
  computeRunRate,
  applyBallToScoreboard,
} = require("../src/utils/scoreboard");
const { hashPassword, verifyPassword } = require("../src/utils/password");
const {
  moderateChatText,
  generateBallCommentary,
  generateInningsSummary,
} = require("../src/services/ai");

test("Unit: formatOvers counts legal balls only", () => {
  assert.equal(formatOvers(0), "0.0");
  assert.equal(formatOvers(5), "0.5");
  assert.equal(formatOvers(6), "1.0");
  assert.equal(formatOvers(14), "2.2");
});

test("Unit: computeRunRate handles 0 balls and rounds to 2 decimals", () => {
  assert.equal(computeRunRate(10, 0), 0);
  assert.equal(computeRunRate(12, 6), 12);
  assert.equal(computeRunRate(25, 14), 10.71);
});

test("Unit: applyBallToScoreboard ignores extras in legalBalls", () => {
  let sb = { runs: 0, wickets: 0, legalBalls: 0, extras: 0, overs: "0.0", runRate: 0 };
  sb = applyBallToScoreboard(sb, { runs: 4, isExtra: false, isWicket: false });
  assert.deepEqual(sb, { runs: 4, wickets: 0, legalBalls: 1, extras: 0, overs: "0.1", runRate: 24 });

  // Wide ball: +1 run, +1 extra, legalBalls stays 1
  sb = applyBallToScoreboard(sb, { runs: 1, isExtra: true, isWicket: false });
  assert.deepEqual(sb, { runs: 5, wickets: 0, legalBalls: 1, extras: 1, overs: "0.1", runRate: 30 });

  // Wicket ball: +1 legalBall, +1 wicket
  sb = applyBallToScoreboard(sb, { runs: 0, isExtra: false, isWicket: true });
  assert.deepEqual(sb, { runs: 5, wickets: 1, legalBalls: 2, extras: 1, overs: "0.2", runRate: 15 });
});

test("Unit: Argon2id hashPassword & verifyPassword with pepper", async () => {
  process.env.PASSWORD_PEPPER = process.env.PASSWORD_PEPPER || "unit-test-pepper-secret";
  const hash = await hashPassword("MySecret@123");
  assert.ok(hash.startsWith("$argon2id$"));
  assert.equal(await verifyPassword(hash, "MySecret@123"), true);
  assert.equal(await verifyPassword(hash, "WrongPassword"), false);
});

test("Unit: moderateChatText blocks profanity", async () => {
  const res = await moderateChatText("you are an asshole");
  assert.equal(res.allowed, false);
});

test("Unit: generateBallCommentary produces data-driven line", async () => {
  const prevKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  const line = await generateBallCommentary({
    over: 1,
    ballInOver: 2,
    batter: "V. Kohli",
    bowler: "M. Starc",
    runs: 6,
    isWicket: false,
    extraType: null,
  });
  if (prevKey) process.env.GROQ_API_KEY = prevKey;
  assert.ok(line.includes("V. Kohli"));
  assert.ok(line.includes("M. Starc"));
});

test("Unit: G2 generateInningsSummary returns 3 highlights", async () => {
  const prevKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  const summary = await generateInningsSummary(
    {
      title: "IND vs AUS",
      currentInnings: 1,
      scoreboard: { runs: 150, wickets: 4, overs: "20.0", runRate: 7.5 },
    },
    [
      { runs: 4, isWicket: false },
      { runs: 6, isWicket: false },
      { runs: 0, isWicket: true },
    ]
  );
  if (prevKey) process.env.GROQ_API_KEY = prevKey;
  assert.equal(summary.split("\n").length, 3);
});
