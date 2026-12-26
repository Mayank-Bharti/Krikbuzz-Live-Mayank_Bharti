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
  const [askedQuestion, setAskedQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState("");

  const [wsStatus, setWsStatus] = useState("connecting");
  const [predStatus, setPredStatus] = useState("");
  const [predError, setPredError] = useState("");
  const [selectedBucket, setSelectedBucket] = useState("");
  const [feedFilter, setFeedFilter] = useState("all");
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
      const apiBase = import.meta.env.VITE_API_URL;
      const wsBase = apiBase
        ? apiBase.replace(/^http/, "ws").replace(/\/$/, "")
        : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`;
      const wsUrl = `${wsBase}/ws?matchId=demo&since=${lastSeqRef.current}`;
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
                  ? {
                      ...prev,
                      currentInnings: msg.innings ?? prev.currentInnings,
                      target: msg.target !== undefined ? msg.target : prev.target,
                      scoreboard: msg.scoreboard,
                      lastSeq: msg.seq,
                    }
                  : {
                      matchId: "demo",
                      title: "IND vs AUS — Live T20",
                      currentInnings: msg.innings,
                      target: msg.target ?? null,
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
      setSelectedBucket(bucket);
      setPredStatus(`Locked ${bucket} runs for Over ${nextOver}`);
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
    setAskedQuestion(question.trim());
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
  const thisOverBalls = balls.filter((b) => b.over === currentOver).slice(0, 6).reverse();
  const filteredBalls = balls.filter((b) => {
    if (feedFilter === "boundaries") return b.runs === 4 || b.runs === 6;
    if (feedFilter === "wickets") return b.isWicket;
    if (feedFilter === "extras") return b.isExtra;
    return true;
  });

  function getBallDotClass(b) {
    if (b.isWicket) return "ball-dot wicket";
    if (b.isExtra) return "ball-dot extra";
    if (b.runs === 6) return "ball-dot six";
    if (b.runs === 4) return "ball-dot four";
    return "ball-dot";
  }

  function getBallLabel(b) {
    if (b.isWicket) return "W";
    if (b.isExtra) return b.extraType === "wide" ? "1w" : "1nb";
    return String(b.runs);
  }

  return (
    <div className="match-grid">
      {/* LEFT COLUMN: Scoreboard, Predictions, Ball-by-Ball */}
      <div className="col-stack">
        {/* Live Scoreboard */}
        <section className="card" aria-label="Live Scoreboard" aria-live="polite">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <span style={{ fontSize: "0.88rem", color: "var(--muted)", fontWeight: 600 }}>
              {match?.title || "IND vs AUS"} · Innings {currentInnings} ({currentInnings === 1 ? "IND Bat · AUS Bowl" : "AUS Bat · IND Bowl"})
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
              <span style={{ fontSize: "2.3rem", fontWeight: 800, letterSpacing: "-0.03em" }}>
                {sb.runs}/{sb.wickets}
              </span>
              <span style={{ color: "var(--muted)", fontSize: "1rem" }}>
                ({sb.overs} ov)
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <div style={{ padding: "6px 12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)", textAlign: "center" }}>
                <div style={{ fontSize: "0.68rem", color: "var(--muted)", fontWeight: 700 }}>CRR</div>
                <div style={{ fontSize: "1rem", fontWeight: 800, color: "var(--accent)" }}>{sb.runRate}</div>
              </div>
              <div style={{ padding: "6px 12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)", textAlign: "center" }}>
                <div style={{ fontSize: "0.68rem", color: "var(--muted)", fontWeight: 700 }}>TARGET</div>
                <div style={{ fontSize: "1rem", fontWeight: 800 }}>{match?.target ?? "—"}</div>
              </div>
              <div style={{ padding: "6px 12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)", textAlign: "center" }}>
                <div style={{ fontSize: "0.68rem", color: "var(--muted)", fontWeight: 700 }}>EXTRAS</div>
                <div style={{ fontSize: "1rem", fontWeight: 800, color: "#c4b5fd" }}>
                  {sb.extras ?? balls.filter((b) => b.isExtra).reduce((s, b) => s + (b.runs || 0), 0)}
                </div>
              </div>
            </div>
          </div>

          {thisOverBalls.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--border)" }}>
              <span style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 700, marginRight: "4px" }}>THIS OVER</span>
              {thisOverBalls.map((b) => (
                <span key={b.seq} className={getBallDotClass(b)}>
                  {getBallLabel(b)}
                </span>
              ))}
            </div>
          )}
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

        {/* Over Prediction */}
        <section className="card" aria-label="Over Prediction">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Predict Over {nextOver}</h2>
            <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>+10 exact / +3 adj</span>
          </div>
          {predError && <div className="error-banner" role="alert">{predError}</div>}
          {predStatus && (
            <div style={{ color: "var(--accent)", fontSize: "0.85rem", marginBottom: "10px" }}>
              {predStatus}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
            {[
              { id: "0-5", sub: "Tight over" },
              { id: "6-10", sub: "Steady flow" },
              { id: "11+", sub: "Big over!" },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                className={`pred-card ${selectedBucket === b.id ? "selected" : ""}`}
                onClick={() => handlePredict(b.id)}
              >
                <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{b.id} runs</div>
                <div style={{ fontSize: "0.74rem", color: "var(--muted)" }}>{b.sub}</div>
              </button>
            ))}
          </div>
        </section>

        {/* Ball-by-Ball Feed */}
        <section className="card" aria-label="Ball-by-Ball Feed">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Live Ball-by-Ball</h2>
            <div style={{ display: "flex", gap: "6px" }}>
              {["all", "boundaries", "wickets", "extras"].map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`pill-btn ${feedFilter === f ? "active" : ""}`}
                  onClick={() => setFeedFilter(f)}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {filteredBalls.length === 0 ? (
            <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.88rem" }}>
              Waiting for next delivery...
            </p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
              {filteredBalls.slice(0, 10).map((b) => (
                <li
                  key={b.seq}
                  style={{
                    display: "flex",
                    gap: "12px",
                    alignItems: "flex-start",
                    padding: "10px 12px",
                    background: "var(--surface-2)",
                    borderRadius: "10px",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ display: "grid", justifyItems: "center", gap: "4px", minWidth: "34px" }}>
                    <span style={{ fontSize: "0.72rem", color: "var(--muted)" }}>{b.over}.{b.ballInOver}</span>
                    <span className={getBallDotClass(b)}>{getBallLabel(b)}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>
                      {b.bowler} to {b.batter}
                    </div>
                    {b.commentary && (
                      <div style={{ marginTop: "3px", fontSize: "0.8rem", color: "var(--muted)" }}>
                        {b.commentary}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN: Ask the Match, Fan Chat, Leaderboard */}
      <div className="col-stack">
        {/* Ask the Match (AI Q&A + Voice Bonus) */}
        <section className="card" aria-label="Ask the Match">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Ask the Match (AI)</h2>
            <span className="badge">GROUNDED</span>
          </div>
          {askError && <div className="error-banner" role="alert">{askError}</div>}
          <form onSubmit={handleAskMatch} style={{ display: "flex", gap: "8px" }}>
            <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Who is the top scorer?"
                aria-label="Ask a question about the match"
                style={{
                  width: "100%",
                  padding: "10px 38px 10px 12px",
                  borderRadius: "10px",
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--text)",
                }}
              />
              <button
                type="button"
                onClick={handleVoiceAsk}
                title="Voice Ask"
                aria-label="Voice Ask"
                style={{
                  position: "absolute",
                  right: "8px",
                  background: "transparent",
                  border: "none",
                  color: "var(--muted)",
                  cursor: "pointer",
                  fontSize: "0.85rem",
                  padding: "4px",
                }}
              >
                🎤
              </button>
            </div>
            <button type="submit" className="btn-primary" style={{ width: "auto" }} disabled={askLoading}>
              {askLoading ? "..." : "Ask"}
            </button>
          </form>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
            {["Top scorer?", "Who bowled best?", "Current run rate?"].map((q) => (
              <button key={q} type="button" className="pill-btn" onClick={() => setQuestion(q)}>
                {q}
              </button>
            ))}
          </div>
          {answer && (
            <div style={{ marginTop: "12px", padding: "12px", background: "var(--surface-2)", borderRadius: "12px", border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <span style={{ fontSize: "0.78rem", color: "var(--blue)", fontWeight: 600 }}>{askedQuestion}</span>
                <span className="badge" style={{ fontSize: "0.64rem" }}>From stored match data</span>
              </div>
              <div style={{ fontSize: "0.88rem", color: "#e2e8f0" }}>{answer}</div>
            </div>
          )}
        </section>

        {/* Fan Chat */}
        <section className="card" aria-label="Fan Chat">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <h2 style={{ margin: 0, fontSize: "1rem" }}>Fan Chat</h2>
            <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>5/10s · AI Mod</span>
          </div>
          {chatError && <div className="error-banner" role="alert">{chatError}</div>}
          <div
            style={{
              maxHeight: "200px",
              overflowY: "auto",
              display: "grid",
              gap: "8px",
              marginBottom: "12px",
            }}
          >
            {chatMessages.length === 0 ? (
              <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.88rem" }}>
                No messages yet. Say hello!
              </p>
            ) : (
              chatMessages.map((m) => {
                const initials = (m.userName || "FN")
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <div key={m._id} style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <span
                      style={{
                        width: "26px",
                        height: "26px",
                        borderRadius: "999px",
                        background: "var(--bg)",
                        border: "1px solid var(--border)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        color: "var(--blue)",
                        flexShrink: 0,
                      }}
                    >
                      {initials}
                    </span>
                    <div style={{ padding: "8px 10px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "0.84rem", flex: 1 }}>
                      <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--accent)", marginBottom: "2px" }}>
                        {m.userName}
                      </div>
                      <div>{m.text}</div>
                    </div>
                  </div>
                );
              })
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
            <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.88rem" }}>No predictions scored yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "6px" }}>
              {leaderboard.slice(0, 10).map((row, idx) => (
                <div
                  key={row.userId}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 10px",
                    background: "var(--surface-2)",
                    borderRadius: "10px",
                    fontSize: "0.88rem",
                  }}
                >
                  <span>
                    <strong style={{ color: idx === 0 ? "var(--gold)" : "var(--muted)", marginRight: "8px" }}>
                      #{idx + 1}
                    </strong>
                    {row.name}
                  </span>
                  <span className="badge">{row.points} pts</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
