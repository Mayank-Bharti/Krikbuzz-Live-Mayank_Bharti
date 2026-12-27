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

With `server/` running (`npm run dev`), run:

```bash
cd server
npm test
```

## Test Logins

- **Admin:** `admin@krikbuzz.live` / `Admin@123456` (seeded via `npm run seed`)
- **Fan:** Sign up any new account on the UI or via `POST /api/auth/signup`.

## AI Usage Log

- **Antigravity / Gemini:** Used for scaffolding boilerplate,and reviewing Edge-case race conditions (WS reconnect buffering). Every file, schema, and security decision (Argon2id + Pepper, server-side role enforcement, grounded Q&A) was reviewed and verified by me.
