const { WebSocketServer, WebSocket } = require("ws");
const { createClient } = require("redis");
const { Ball } = require("../models/Ball");

// Map<matchId, Set<WebSocket>>
const matchRooms = new Map();
let pubClient = null;
let redisReady = false;

async function initRedisPubSub() {
  const url = process.env.REDIS_URL;
  if (!url) return;

  try {
    pubClient = createClient({ url });
    const subClient = pubClient.duplicate();

    pubClient.on("error", (err) => console.error("Redis Pub error:", err.message));
    subClient.on("error", (err) => console.error("Redis Sub error:", err.message));

    await Promise.all([pubClient.connect(), subClient.connect()]);
    await subClient.pSubscribe("krikbuzz:match:*", (message, channel) => {
      const matchId = channel.replace("krikbuzz:match:", "");
      try {
        localBroadcast(matchId, JSON.parse(message));
      } catch {
        // ignore malformed payload
      }
    });

    redisReady = true;
    console.log("Redis Pub/Sub connected for WebSocket scaling");
  } catch (err) {
    console.error("Redis Pub/Sub fallback to local:", err.message);
    redisReady = false;
  }
}

function addClientToRoom(matchId, ws) {
  if (!matchRooms.has(matchId)) {
    matchRooms.set(matchId, new Set());
  }
  matchRooms.get(matchId).add(ws);
}

function removeClientFromRoom(matchId, ws) {
  const room = matchRooms.get(matchId);
  if (!room) return;
  room.delete(ws);
  if (room.size === 0) {
    matchRooms.delete(matchId);
  }
}

function localBroadcast(matchId, payload) {
  const room = matchRooms.get(matchId);
  if (!room || room.size === 0) return;

  const message = JSON.stringify(payload);
  for (const ws of room) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (ws._replaying) {
      ws._liveQueue.push(payload);
    } else {
      ws.send(message);
    }
  }
}

function broadcastToMatch(matchId, payload) {
  if (redisReady && pubClient) {
    pubClient
      .publish(`krikbuzz:match:${matchId}`, JSON.stringify(payload))
      .catch(() => localBroadcast(matchId, payload));
    return;
  }
  localBroadcast(matchId, payload);
}

function attachWebSocketHub(httpServer) {
  initRedisPubSub();
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req, url);
    });
  });

  wss.on("connection", async (ws, _req, url) => {
    const matchId = url.searchParams.get("matchId") || "demo";
    const sinceRaw = url.searchParams.get("since");
    const since = sinceRaw !== null ? Number(sinceRaw) : 0;

    ws._replaying = true;
    ws._liveQueue = [];
    addClientToRoom(matchId, ws);

    ws.on("close", () => {
      removeClientFromRoom(matchId, ws);
    });

    try {
      const safeSince = Number.isNaN(since) || since < 0 ? 0 : since;
      const missedBalls = await Ball.find({
        matchId,
        seq: { $gt: safeSince },
      })
        .sort({ seq: 1 })
        .lean();

      let lastSentSeq = safeSince;
      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) break;
        ws.send(JSON.stringify({ type: "ball", ...ball }));
        lastSentSeq = ball.seq;
      }

      // Flush any live balls that arrived during the DB query, deduplicated by seq
      while (ws._liveQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = ws._liveQueue.shift();
        if (queued.type === "ball" && queued.seq <= lastSentSeq) continue;
        ws.send(JSON.stringify(queued));
        if (queued.type === "ball") lastSentSeq = queued.seq;
      }
    } catch (err) {
      console.error("WS replay error:", err.message);
    } finally {
      ws._replaying = false;
      ws._liveQueue = [];
    }
  });

  return wss;
}

function getHubHealth(matchId = "demo") {
  return {
    wsClients: matchRooms.get(matchId)?.size || 0,
    redisOk: redisReady,
  };
}

module.exports = { attachWebSocketHub, broadcastToMatch, getHubHealth };
