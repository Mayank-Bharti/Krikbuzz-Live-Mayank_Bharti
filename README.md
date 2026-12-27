# Krikbuzz Live — Real-Time Cricket Match Centre

A mobile-first, real-time cricket match centre built with **MERN (MongoDB, Express, React, Node.js)**, native **WebSockets (`ws`)**, **Redis Pub/Sub**, and **Groq LLM**.

## Live Links

- **Frontend (Vercel):** https://krikbuzz-live-mayank-bharti.vercel.app
- **Backend (Render):** https://krikbuzz-live-mayank-bharti.onrender.com

## Feature Status

- **M1 Auth & Roles:** ✅ Argon2id + Unique Salt + Pepper, JWT Bearer auth, server-enforced `fan` and `admin` roles, dynamic Admin Management portal.
- **M2 Live Feed & Scoreboard:** ✅ Sequenced balls (`seq`), legal-ball-only overs, accurate run rate, `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`.
- **M3 Realtime WebSocket Hub:** ✅ `<1s` fan-out at `/ws?matchId=<id>&since=<seq>`, ordered reconnect replay with zero gaps/duplicates, forever-running `demo` simulator (every 2.5s), admin-only `POST /api/matches/:id/simulate`.
- **M4 Predictions & Leaderboard:** ✅ Over-bucket predictions (`0-5`, `6-10`, `11+`), locked once over starts, 1 per fan per over, auto-scored (`10` exact / `3` adjacent), live leaderboard.
- **M5 Fan Chat:** ✅ Realtime chat over WS, sliding-window rate limit (5 msgs / 10s → `429`), 2-layer AI moderation blocking abuse (`422`).
- **M6 AI Features:** ✅ Non-blocking 1-line ball commentary + data-grounded "Ask the Match" Q&A.
- **M7 Product Quality:** ✅ Mobile-first dark UI, loading/empty/error states, `aria-live` & keyboard accessibility.
- **G1 Redis Pub/Sub:** ✅ Multi-instance WebSocket scaling via `REDIS_URL`.
- **G2 Innings Summary:** ✅ AI 3-highlight summary broadcast when an innings ends.
- **Bonus:** ✅ Voice "Ask the Match" (Web Speech API), Wicket Push Notifications, PWA Offline Scorecard (`manifest.json` + `sw.js` + `localStorage`).

## Setup Instructions

### 1. Backend (`server/`)

```bash
cd server
npm install
```

Create `server/.env` (generate `JWT_SECRET` and `PASSWORD_PEPPER` once using `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`):

```env
PORT=5000
MONGO_URI=your-mongodb-connection-string
JWT_SECRET=your-long-random-jwt-secret
PASSWORD_PEPPER=your-long-random-pepper-secret
CLIENT_ORIGIN= https://krikbuzz-live-mayank-bharti.vercel.app/
GROQ_API_KEY=your-groq-api-key
REDIS_URL=your-upstash-redis-url
ADMIN_EMAIL=admin@krikbuzz.live
ADMIN_PASSWORD=Admin@123456
ADMIN_NAME=Match Admin
```

Seed the initial admin & start the server:

```bash
npm run seed
npm run dev
```

### 2. Frontend (`client/`)

```bash
cd client
npm install
npm run dev
```

### 3. Automated Tests

With `server/` running (`npm run dev`), run locally:

```bash
cd server
npm test
```

Run against the **live Render backend** (full REST + WebSocket suite):

```powershell
cd server
$env:TEST_BASE_URL="https://krikbuzz-live-mayank-bharti.onrender.com"
npm test
```

Run REST contract tests against the **live Vercel URL**:

```powershell
cd server
$env:TEST_BASE_URL="https://krikbuzz-live-mayank-bharti.vercel.app"
npm test
```

Quick **Browser Console** check on `https://krikbuzz-live-mayank-bharti.vercel.app` (F12 → Console):

```js
(async () => {
  const email = `fan_${Date.now()}@test.com`;
  await fetch("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password@123", name: "Console Fan" })
  });
  const login = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password@123" })
  }).then(r => r.json());
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${login.token}` };

  console.log("Login:", login.user);
  console.log("Health:", await fetch("/api/health").then(r => r.json()));
  console.log("Matches:", await fetch("/api/matches").then(r => r.json()));
  console.log("Balls:", await fetch("/api/matches/demo/balls?since=0").then(r => r.json()));
  console.log("Predict:", await fetch("/api/matches/demo/predictions", { method: "POST", headers: h, body: JSON.stringify({ innings: 1, over: 99, bucket: "6-10" }) }).then(r => r.json()));
  console.log("Leaderboard:", await fetch("/api/matches/demo/leaderboard").then(r => r.json()));
  console.log("Chat 201:", await fetch("/api/matches/demo/chat", { method: "POST", headers: h, body: JSON.stringify({ text: "Go team!" }) }).then(r => r.status));
  console.log("Chat 422:", await fetch("/api/matches/demo/chat", { method: "POST", headers: h, body: JSON.stringify({ text: "you are an asshole" }) }).then(r => r.status));
  console.log("Ask:", await fetch("/api/matches/demo/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "What is the current score?" }) }).then(r => r.json()));
  console.log("Simulate (fan 403):", await fetch("/api/matches/demo/simulate", { method: "POST", headers: h }).then(r => r.status));
  console.log("PWA SW:", "serviceWorker" in navigator, "Notif:", "Notification" in window, "Voice:", !!(window.SpeechRecognition || window.webkitSpeechRecognition));

  const ws = new WebSocket("wss://krikbuzz-live-mayank-bharti.onrender.com/ws?matchId=demo&since=0");
  ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.type === "ball") { console.log("WS Ball:", d.seq); ws.close(); } };
})();
```

## Test Logins

- **Admin:** `admin@krikbuzz.live` / `Admin@123456` (seeded via `npm run seed`)
- **Fan:** Sign up any new account on the UI or via `POST /api/auth/signup`.

## AI Usage Log

- **Antigravity / Gemini:** Used for scaffolding boilerplate,and reviewing Edge-case race conditions (WS reconnect buffering). Every file, schema, and security decision (Argon2id + Pepper, server-side role enforcement, grounded Q&A) was reviewed and verified by me.
