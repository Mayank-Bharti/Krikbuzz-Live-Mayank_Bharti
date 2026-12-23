import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client.js";

export default function MatchCentre({ token }) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [wsStatus, setWsStatus] = useState("connecting");
  const [predStatus, setPredStatus] = useState("");
  const [predError, setPredError] = useState("");
  const lastSeqRef = useRef(0);

  // Fetch initial match & leaderboard
  useEffect(() => {
    apiRequest("/api/matches")
      .then((data) => {
        const demo = (data.matches || []).find((m) => m.matchId === "demo");
        if (demo) setMatch(demo);
      })
      .catch(() => {});

    apiRequest("/api/matches/demo/leaderboard")
      .then((data) => setLeaderboard(data.leaderboard || []))
      .catch(() => {});
  }, []);

  // WebSocket connection with automatic reconnect + since=<lastSeq>
  useEffect(() => {
    let ws;
    let reconnectTimer;
    let unmounted = false;

    function connect() {
      if (unmounted) return;
      setWsStatus("connecting");
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=demo&since=${lastSeqRef.current}`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => setWsStatus("live");

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ball") {
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
            }
            setBalls((prev) => {
              if (prev.some((b) => b.seq === msg.seq)) return prev;
              return [msg, ...prev].slice(0, 30);
            });
            if (msg.scoreboard) {
              setMatch((prev) =>
                prev
                  ? { ...prev, scoreboard: msg.scoreboard, lastSeq: msg.seq }
                  : { matchId: "demo", title: "IND vs AUS — Live T20", currentInnings: msg.innings, scoreboard: msg.scoreboard }
              );
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsStatus("reconnecting");
        reconnectTimer = setTimeout(connect, 1500);
      };
    }

    connect();
    return () => {
      unmounted = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const currentInnings = match?.currentInnings || 1;
  const currentOver = Math.floor((match?.scoreboard?.legalBalls || 0) / 6);
  const nextOver = currentOver + 1;

  async function handlePredict(bucket) {
    setPredError("");
    setPredStatus("");
    try {
      await apiRequest("/api/matches/demo/predictions", {
        method: "POST",
        token,
        body: { innings: currentInnings, over: nextOver, bucket },
      });
      setPredStatus(`Predicted ${bucket} runs for Over ${nextOver}`);
      const lb = await apiRequest("/api/matches/demo/leaderboard");
      setLeaderboard(lb.leaderboard || []);
    } catch (err) {
      setPredError(err.message);
    }
  }

  const sb = match?.scoreboard || { runs: 0, wickets: 0, overs: "0.0", runRate: 0 };

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* Live Scoreboard */}
      <section className="card" aria-label="Live Scoreboard">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--muted)", fontWeight: 600 }}>
            {match?.title || "IND vs AUS — Live T20"}
          </span>
          <span className="badge">{wsStatus}</span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: "12px" }}>
          <span style={{ fontSize: "2rem", fontWeight: 800 }}>
            {sb.runs}/{sb.wickets}
          </span>
          <span style={{ color: "var(--muted)", fontSize: "1rem" }}>
            ({sb.overs} ov) · RR {sb.runRate}
          </span>
        </div>
      </section>

      {/* Over Prediction */}
      <section className="card" aria-label="Over Prediction">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>
          Predict Over {nextOver} (Innings {currentInnings})
        </h2>
        {predError && <div className="error-banner" role="alert">{predError}</div>}
        {predStatus && (
          <div style={{ color: "var(--accent)", fontSize: "0.875rem", marginBottom: "10px" }}>
            {predStatus}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
          {["0-5", "6-10", "11+"].map((bucket) => (
            <button
              key={bucket}
              type="button"
              className="tab-btn"
              style={{ border: "1px solid var(--border)" }}
              onClick={() => handlePredict(bucket)}
            >
              {bucket} runs
            </button>
          ))}
        </div>
      </section>

      {/* Ball-by-Ball Feed */}
      <section className="card" aria-label="Ball-by-Ball Feed">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Live Ball-by-Ball</h2>
        {balls.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>Waiting for next delivery...</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
            {balls.slice(0, 10).map((b) => (
              <li
                key={b.seq}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  background: "var(--surface-2)",
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                }}
              >
                <span>
                  <strong>{b.over}.{b.ballInOver}</strong> {b.bowler} to {b.batter}
                </span>
                <span style={{ fontWeight: 700, color: b.isWicket ? "var(--danger)" : "var(--accent)" }}>
                  {b.isWicket ? "W" : b.isExtra ? `${b.runs} (${b.extraType})` : `${b.runs}r`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Leaderboard */}
      <section className="card" aria-label="Leaderboard">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Prediction Leaderboard</h2>
        {leaderboard.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>No predictions scored yet.</p>
        ) : (
          <ol style={{ paddingLeft: "18px", margin: 0, display: "grid", gap: "6px" }}>
            {leaderboard.slice(0, 10).map((row) => (
              <li key={row.userId} style={{ fontSize: "0.9rem" }}>
                <strong>{row.name}</strong> — {row.points} pts
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
