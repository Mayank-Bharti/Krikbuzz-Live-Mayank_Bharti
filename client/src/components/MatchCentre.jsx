import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client.js";

export default function MatchCentre({ token }) {
  const [match, setMatch] = useState(() => {
    try {
      const cached = localStorage.getItem("krikbuzz_cached_match");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState("");
  const [chatSending, setChatSending] = useState(false);

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState("");

  const [wsStatus, setWsStatus] = useState("connecting");
  const [predStatus, setPredStatus] = useState("");
  const [predError, setPredError] = useState("");
  const [inningsSummary, setInningsSummary] = useState(null);
  const [notifEnabled, setNotifEnabled] = useState(
    typeof Notification !== "undefined" && Notification.permission === "granted"
  );
  const lastSeqRef = useRef(0);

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

    apiRequest("/api/matches/demo/chat")
      .then((data) => setChatMessages(data.messages || []))
      .catch(() => {});
  }, []);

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
            if (
              msg.isWicket &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted"
            ) {
              new Notification("WICKET!", {
                body: `${msg.bowler} dismissed ${msg.batter} (${msg.over}.${msg.ballInOver})`,
              });
            }
            if (msg.scoreboard) {
              setMatch((prev) => {
                const updated = prev
                  ? { ...prev, scoreboard: msg.scoreboard, lastSeq: msg.seq }
                  : {
                      matchId: "demo",
                      title: "IND vs AUS — Live T20",
                      currentInnings: msg.innings,
                      scoreboard: msg.scoreboard,
                    };
                try {
                  localStorage.setItem("krikbuzz_cached_match", JSON.stringify(updated));
                } catch {
                  // ignore storage quota errors
                }
                return updated;
              });
            }
          } else if (msg.type === "commentary") {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
              )
            );
          } else if (msg.type === "chat" && msg.message) {
            setChatMessages((prev) => {
              if (prev.some((m) => m._id === msg.message._id)) return prev;
              return [...prev, msg.message].slice(-50);
            });
          } else if (msg.type === "innings_summary") {
            setInningsSummary(msg);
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

  async function handleSendChat(e) {
    e.preventDefault();
    if (!chatText.trim()) return;
    setChatError("");
    setChatSending(true);
    try {
      await apiRequest("/api/matches/demo/chat", {
        method: "POST",
        token,
        body: { text: chatText },
      });
      setChatText("");
    } catch (err) {
      setChatError(err.message);
    } finally {
      setChatSending(false);
    }
  }

  async function handleAskMatch(e) {
    e.preventDefault();
    if (!question.trim()) return;
    setAskError("");
    setAnswer("");
    setAskLoading(true);
    try {
      const data = await apiRequest("/api/matches/demo/ask", {
        method: "POST",
        body: { question },
      });
      setAnswer(data.answer);
    } catch (err) {
      setAskError(err.message);
    } finally {
      setAskLoading(false);
    }
  }

  function handleVoiceAsk() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setAskError("Voice recognition is not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      if (transcript) setQuestion(transcript);
    };
    recognition.start();
  }

  async function enableWicketAlerts() {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setNotifEnabled(perm === "granted");
  }

  const sb = match?.scoreboard || { runs: 0, wickets: 0, overs: "0.0", runRate: 0 };

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* Live Scoreboard */}
      <section className="card" aria-label="Live Scoreboard" aria-live="polite">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--muted)", fontWeight: 600 }}>
            {match?.title || "IND vs AUS — Live T20"}
          </span>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            {!notifEnabled && typeof Notification !== "undefined" && (
              <button type="button" className="btn-ghost" onClick={enableWicketAlerts}>
                Wicket Alerts
              </button>
            )}
            <span className="badge">{wsStatus}</span>
          </div>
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

      {/* Innings Summary (G2) */}
      {inningsSummary && (
        <section className="card" aria-label="Innings Summary">
          <h2 style={{ marginTop: 0, fontSize: "1rem", color: "var(--accent)" }}>
            Innings {inningsSummary.innings} Summary
          </h2>
          <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.88rem" }}>
            {inningsSummary.summary}
          </pre>
        </section>
      )}

      {/* Ask the Match (AI Q&A + Voice Bonus) */}
      <section className="card" aria-label="Ask the Match">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Ask the Match (AI)</h2>
        {askError && <div className="error-banner" role="alert">{askError}</div>}
        <form onSubmit={handleAskMatch} style={{ display: "flex", gap: "8px" }}>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Who is the top scorer?"
            aria-label="Ask a question about the match"
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px solid var(--border)",
              background: "var(--bg)",
              color: "var(--text)",
            }}
          />
          <button type="button" className="btn-ghost" onClick={handleVoiceAsk} title="Voice Ask">
            Mic
          </button>
          <button type="submit" className="btn-primary" style={{ width: "auto" }} disabled={askLoading}>
            {askLoading ? "..." : "Ask"}
          </button>
        </form>
        {answer && (
          <p style={{ marginBottom: 0, marginTop: "12px", fontSize: "0.92rem", color: "#e2e8f0" }}>
            {answer}
          </p>
        )}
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

      {/* Ball-by-Ball Feed with AI Commentary */}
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
                  padding: "10px 12px",
                  background: "var(--surface-2)",
                  borderRadius: "10px",
                  fontSize: "0.88rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>
                    <strong>{b.over}.{b.ballInOver}</strong> {b.bowler} to {b.batter}
                  </span>
                  <span style={{ fontWeight: 700, color: b.isWicket ? "var(--danger)" : "var(--accent)" }}>
                    {b.isWicket ? "W" : b.isExtra ? `${b.runs} (${b.extraType})` : `${b.runs}r`}
                  </span>
                </div>
                {b.commentary && (
                  <div style={{ marginTop: "4px", fontSize: "0.8rem", color: "var(--muted)" }}>
                    {b.commentary}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Fan Chat */}
      <section className="card" aria-label="Fan Chat">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Fan Chat</h2>
        {chatError && <div className="error-banner" role="alert">{chatError}</div>}
        <div
          style={{
            maxHeight: "180px",
            overflowY: "auto",
            display: "grid",
            gap: "6px",
            marginBottom: "12px",
          }}
        >
          {chatMessages.length === 0 ? (
            <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.88rem" }}>
              No messages yet. Say hello!
            </p>
          ) : (
            chatMessages.map((m) => (
              <div key={m._id} style={{ fontSize: "0.88rem" }}>
                <strong style={{ color: "var(--accent)" }}>{m.userName}: </strong>
                <span>{m.text}</span>
              </div>
            ))
          )}
        </div>
        <form onSubmit={handleSendChat} style={{ display: "flex", gap: "8px" }}>
          <input
            type="text"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            placeholder="Cheer for your team..."
            aria-label="Chat message"
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px solid var(--border)",
              background: "var(--bg)",
              color: "var(--text)",
            }}
          />
          <button type="submit" className="btn-primary" style={{ width: "auto" }} disabled={chatSending}>
            Send
          </button>
        </form>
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
