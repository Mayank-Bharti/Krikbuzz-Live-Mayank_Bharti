const test = require("node:test");
const assert = require("node:assert/strict");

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
