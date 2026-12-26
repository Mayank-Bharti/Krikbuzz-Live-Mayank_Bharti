# Architecture — Krikbuzz Live

## System Diagram
```mermaid
flowchart LR
  Client["React Mobile-First PWA"] <-->|"REST + WS (/ws?matchId=demo&since=seq)"| Server["Node.js + Express + ws"]
  Server <-->|"Mongoose"| MongoDB[("MongoDB Atlas")]
  Server <-->|"Pub/Sub (krikbuzz:match:*)"| Redis[("Redis (Upstash)")]
  Server -->|"Async Commentary / Moderation / Q&A"| Groq["Groq LLM API"]
```

## Data Model (MongoDB)
- **User:** `email` (unique), `name`, `passwordHash` (Argon2id + Pepper), `role` (`fan` | `admin`).
- **Match:** `matchId` (`"demo"`), `title`, `teamA`, `teamB`, `status`, `currentInnings`, `lastSeq`, embedded `scoreboard` (`runs`, `wickets`, `legalBalls`, `overs`, `runRate`).
- **Ball:** `matchId`, `seq` (unique compound index `{ matchId: 1, seq: 1 }`), `innings`, `over`, `ballInOver`, `runs`, `isExtra`, `extraType`, `isWicket`, `batter`, `bowler`, `commentary`.
- **Prediction:** `matchId`, `userId`, `innings`, `over`, `bucket` (`0-5` | `6-10` | `11+`), `points`, `scored` (unique index `{ matchId: 1, userId: 1, innings: 1, over: 1 }`).
- **ChatMessage:** `matchId`, `userId`, `userName`, `text`, `createdAt`.

## Key Design Decisions & Trade-offs
1. **Zero-Loss Reconnect Replay (`since=<seq>`):**
   - When a client connects to `/ws?matchId=<id>&since=<seq>`, `wsHub.js` sets `_replaying = true`, queries MongoDB for `seq > since` sorted ascending, and buffers any live balls arriving during that DB query in `_liveQueue`. After replay finishes, `_liveQueue` is flushed deduplicated by `seq`.
2. **Grounded AI (No Hallucinations):**
   - `POST /api/matches/:id/ask` aggregates `Match` scoreboard and `Ball` stats (top batters, top bowlers) from MongoDB and passes **only** that JSON context to Groq with strict instructions to refuse if the data cannot answer the question.
   - Ball commentary is generated asynchronously (fire-and-forget) after broadcasting the ball so the live feed is never blocked.
3. **What Breaks First at 100,000 Fans?**
   - Single-process WebSocket fan-out and MongoDB `since=<seq>` replay queries.
   - **Mitigation:** Redis Pub/Sub (`wsHub.js`) enables horizontal scaling across multiple Node instances; next step would be caching the last 100 balls per match in Redis so reconnects don't hit MongoDB.
