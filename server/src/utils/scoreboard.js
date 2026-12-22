/**
 * Computes overs (legal balls only) and run rate, accurate to the ball.
 */
function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

function computeRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function applyBallToScoreboard(scoreboard, ball) {
  const runs = (scoreboard.runs || 0) + (ball.runs || 0);
  const wickets = (scoreboard.wickets || 0) + (ball.isWicket ? 1 : 0);
  const legalBalls = (scoreboard.legalBalls || 0) + (ball.isExtra ? 0 : 1);

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
  };
}

module.exports = { formatOvers, computeRunRate, applyBallToScoreboard };
