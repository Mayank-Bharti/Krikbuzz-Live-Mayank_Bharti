const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
let cachedModel = process.env.GROQ_MODEL || null;

async function getGroqModel(apiKey) {
  if (cachedModel) return cachedModel;
  const res = await fetch(GROQ_MODELS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Groq models error: ${res.status}`);
  const data = await res.json();
  const ids = (data.data || [])
    .map((m) => m.id)
    .filter((id) => !/(guard|whisper|tts|safeguard|orpheus)/i.test(id));
  cachedModel =
    ids.find((id) => /llama-3\.1-8b|llama-3\.3-70b|llama3|gemma2|mixtral/i.test(id)) ||
    ids[0];
  console.log("Using Groq model:", cachedModel);
  return cachedModel;
}

const BLOCKED_WORDS = [
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "mc",
  "bc",
  "chutiya",
  "madarchod",
  "behenchod",
];

async function callGroq(systemPrompt, userPrompt, maxTokens = 150) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const model = await getGroqModel(apiKey);
  const res = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
    }),
  });

  if (res.status === 429) {
    return null; // Gracefully fall back on rate limit without spamming logs
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Groq API error: ${res.status} ${errText}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || null;
}

/**
 * Two-layer moderation: instant keyword check + Groq LLM check.
 * Returns { allowed: boolean }.
 */
async function moderateChatText(text) {
  const lower = text.toLowerCase();
  if (BLOCKED_WORDS.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower))) {
    return { allowed: false };
  }

  try {
    const verdict = await callGroq(
      "You are a strict chat moderator for a live cricket app. Reply with ONLY 'ALLOW' or 'BLOCK'. Block hate speech, slurs, harassment, or profanity.",
      text,
      10
    );
    if (verdict && verdict.toUpperCase().includes("BLOCK")) {
      return { allowed: false };
    }
  } catch (err) {
    console.error("Moderation fallback:", err.message);
  }

  return { allowed: true };
}

/**
 * Generates 1-line commentary from ball data only.
 */
async function generateBallCommentary(ball) {
  const ballSummary = `Over ${ball.over}.${ball.ballInOver}, ${ball.bowler} to ${ball.batter}, runs: ${ball.runs}, wicket: ${ball.isWicket}, extra: ${ball.extraType || "none"}`;

  try {
    const line = await callGroq(
      "You are a cricket commentator. Write ONE short, exciting commentary sentence (max 18 words) using ONLY the provided ball data. Do not invent any extra stats.",
      ballSummary,
      50
    );
    if (line) return line;
  } catch (err) {
    console.error("Commentary AI error:", err.message);
  }

  if (ball.isWicket) return `OUT! ${ball.bowler} strikes, ${ball.batter} has to walk back!`;
  if (ball.runs === 6) return `MAXIMUM! ${ball.batter} launches ${ball.bowler} into the stands!`;
  if (ball.runs === 4) return `FOUR! Crisp shot by ${ball.batter} off ${ball.bowler}.`;
  if (ball.isExtra) return `Extra! ${ball.extraType} bowled by ${ball.bowler}.`;
  return `${ball.batter} takes ${ball.runs} run(s) off ${ball.bowler}.`;
}

/**
 * Answers user questions strictly from stored match & ball data.
 */
async function answerMatchQuestion(match, balls, question) {
  const batterStats = {};
  const bowlerStats = {};

  for (const b of balls) {
    if (!b.isExtra) {
      batterStats[b.batter] = (batterStats[b.batter] || 0) + (b.runs || 0);
    }
    if (b.isWicket) {
      bowlerStats[b.bowler] = (bowlerStats[b.bowler] || 0) + 1;
    }
  }

  const topBatters = Object.entries(batterStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, runs]) => ({ name, runs }));

  const topBowlers = Object.entries(bowlerStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, wickets]) => ({ name, wickets }));

  const context = {
    matchId: match.matchId,
    title: match.title,
    status: match.status,
    currentInnings: match.currentInnings,
    scoreboard: match.scoreboard,
    totalBallsRecorded: balls.length,
    topBatters,
    topBowlers,
  };

  try {
    const answer = await callGroq(
      "You are a cricket match assistant. Answer the user's question using ONLY the JSON match data provided. NEVER invent or guess any number or fact. If the data cannot answer the question, clearly refuse and say you don't have that information in the match data.",
      `Match Data:\n${JSON.stringify(context)}\n\nQuestion: ${question}`,
      180
    );
    if (answer) return answer;
  } catch (err) {
    console.error("Ask AI error:", err.message);
  }

  return `Score is ${match.scoreboard.runs}/${match.scoreboard.wickets} in ${match.scoreboard.overs} overs (RR ${match.scoreboard.runRate}).`;
}

/**
 * G2: Generates an AI innings summary with 3 highlights when an innings ends.
 */
async function generateInningsSummary(match, balls) {
  const summaryData = {
    title: match.title,
    innings: match.currentInnings,
    score: `${match.scoreboard.runs}/${match.scoreboard.wickets}`,
    overs: match.scoreboard.overs,
    runRate: match.scoreboard.runRate,
    boundaries: balls.filter((b) => b.runs === 4 || b.runs === 6).length,
    wickets: balls.filter((b) => b.isWicket).length,
  };

  try {
    const text = await callGroq(
      "You are a cricket analyst. Write an innings summary with exactly 3 short bullet-point highlights using ONLY the provided data.",
      JSON.stringify(summaryData),
      150
    );
    if (text) return text;
  } catch (err) {
    console.error("Innings summary AI error:", err.message);
  }

  return [
    `• Final Score: ${summaryData.score} in ${summaryData.overs} overs (RR ${summaryData.runRate})`,
    `• Boundaries hit: ${summaryData.boundaries} (4s & 6s)`,
    `• Total wickets fallen: ${summaryData.wickets}`,
  ].join("\n");
}

module.exports = {
  moderateChatText,
  generateBallCommentary,
  answerMatchQuestion,
  generateInningsSummary,
};
