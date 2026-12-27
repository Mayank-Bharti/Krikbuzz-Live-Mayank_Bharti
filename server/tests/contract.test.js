const test = require("node:test");
const assert = require("node:assert/strict");
const { WebSocket } = require("ws");

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:5000";

async function request(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test("GET /api/health returns { status: 'ok' }", async () => {
  const { status, data } = await request("/api/health");
  assert.equal(status, 200);
  assert.deepEqual(data, { status: "ok" });
});

test("M1: signup, login, me, and server-side role enforcement", async () => {
  const uniqueEmail = `fan_${Date.now()}@krikbuzz.test`;
  const password = "TestPassword@123";

  // 1. Signup
  const signup = await request("/api/auth/signup", {
    method: "POST",
    body: { email: uniqueEmail, password, name: "Test Fan" },
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.email, uniqueEmail);
  assert.equal(signup.data.user.role, "fan");

  // 2. Login
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { email: uniqueEmail, password },
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);
  assert.equal(login.data.user.role, "fan");

  // 3. /me without token -> 401
  const unauth = await request("/api/auth/me");
  assert.equal(unauth.status, 401);

  // 4. /me with token -> 200
  const me = await request("/api/auth/me", { token: login.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, uniqueEmail);

  // 5. Fan accessing admin endpoint -> 403
  const adminCheck = await request("/api/admin/admins", {
    token: login.data.token,
  });
  assert.equal(adminCheck.status, 403);
});

test("M2: GET /api/matches and GET /api/matches/demo/balls?since=0", async () => {
  const matchesRes = await request("/api/matches");
  assert.equal(matchesRes.status, 200);
  assert.ok(Array.isArray(matchesRes.data.matches));
  assert.ok(matchesRes.data.matches.some((m) => m.matchId === "demo"));

  const ballsRes = await request("/api/matches/demo/balls?since=0");
  assert.equal(ballsRes.status, 200);
  assert.ok(Array.isArray(ballsRes.data.balls));
});

test("M3 & M4: fan blocked from /simulate (403), predictions & leaderboard work, WS streams balls", async () => {
  const uniqueEmail = `pred_${Date.now()}@krikbuzz.test`;
  const signup = await request("/api/auth/signup", {
    method: "POST",
    body: { email: uniqueEmail, password: "Password@123", name: "Predictor" },
  });
  assert.equal(signup.status, 201);
  const token = signup.data.token;

  // Fan cannot call /simulate
  const simRes = await request("/api/matches/demo/simulate", {
    method: "POST",
    token,
  });
  assert.equal(simRes.status, 403);

  // Predict a future over in the current innings
  const matchesRes = await request("/api/matches");
  const demo = matchesRes.data.matches.find((m) => m.matchId === "demo");
  const currentInnings = demo?.currentInnings || 1;
  const futureOver = Math.floor((demo?.scoreboard?.legalBalls || 0) / 6) + 5;

  const pred1 = await request("/api/matches/demo/predictions", {
    method: "POST",
    token,
    body: { innings: currentInnings, over: futureOver, bucket: "6-10" },
  });
  assert.equal(pred1.status, 201);

  // Duplicate prediction for same over -> 409
  const predDup = await request("/api/matches/demo/predictions", {
    method: "POST",
    token,
    body: { innings: currentInnings, over: futureOver, bucket: "11+" },
  });
  assert.equal(predDup.status, 409);

  // Leaderboard returns 200
  const lb = await request("/api/matches/demo/leaderboard");
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.data.leaderboard));

  // WebSocket connects and receives a ball message
  const wsUrl = BASE_URL.replace(/^http/, "ws") + "/ws?matchId=demo&since=0";
  const msg = await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("Timed out waiting for WS ball"));
    }, 5000);

    ws.on("message", (raw) => {
      const parsed = JSON.parse(raw.toString());
      if (parsed.type === "ball") {
        clearTimeout(timer);
        ws.close();
        resolve(parsed);
      }
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  assert.equal(msg.type, "ball");
  assert.equal(typeof msg.seq, "number");
});

test("M5 & M6: fan chat moderation (422), rate limit (429), and Ask the Match", async () => {
  const uniqueEmail = `chat_${Date.now()}@krikbuzz.test`;
  const signup = await request("/api/auth/signup", {
    method: "POST",
    body: { email: uniqueEmail, password: "Password@123", name: "Chatter" },
  });
  assert.equal(signup.status, 201);
  const token = signup.data.token;

  // Abusive chat -> 422
  const badChat = await request("/api/matches/demo/chat", {
    method: "POST",
    token,
    body: { text: "you are an asshole" },
  });
  assert.equal(badChat.status, 422);

  // 4 more valid chats succeed (total 5 requests in 10s), 6th within 10s -> 429
  for (let i = 1; i <= 4; i++) {
    const okChat = await request("/api/matches/demo/chat", {
      method: "POST",
      token,
      body: { text: `Go team! message ${i}` },
    });
    assert.equal(okChat.status, 201);
  }
  const limitedChat = await request("/api/matches/demo/chat", {
    method: "POST",
    token,
    body: { text: "6th message" },
  });
  assert.equal(limitedChat.status, 429);

  // Ask the Match -> 200 { answer }
  const askRes = await request("/api/matches/demo/ask", {
    method: "POST",
    body: { question: "What is the current score?" },
  });
  assert.equal(askRes.status, 200);
  assert.equal(typeof askRes.data.answer, "string");
  assert.ok(askRes.data.answer.length > 0);
});
