import { useEffect, useState } from "react";
import { apiRequest } from "../api/client.js";

export default function AdminManagement({ token, currentUserId }) {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [matchInfo, setMatchInfo] = useState(null);
  const [hubHealth, setHubHealth] = useState({ wsClients: 0, redisOk: false, running: true, intervalMs: 2500 });
  const [simStatus, setSimStatus] = useState("");
  const [simLoading, setSimLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/admin/admins", { token })
      .then((data) => {
        if (!cancelled) setAdmins(data.admins || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    apiRequest("/api/matches")
      .then((data) => {
        const demo = (data.matches || []).find((m) => m.matchId === "demo");
        if (!cancelled && demo) setMatchInfo(demo);
      })
      .catch(() => {});

    apiRequest("/api/admin/health", { token })
      .then((data) => {
        if (!cancelled) setHubHealth(data);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSimulatorControl(body) {
    try {
      const data = await apiRequest("/api/admin/simulator", {
        method: "POST",
        token,
        body,
      });
      setHubHealth((prev) => ({ ...prev, ...data }));
    } catch (err) {
      setSimStatus(err.message);
    }
  }

  async function handleBowlNextBall(forceWicket = false) {
    setSimStatus("");
    setSimLoading(true);
    try {
      const data = await apiRequest("/api/matches/demo/simulate", {
        method: "POST",
        token,
        body: forceWicket ? { forceWicket: true } : {},
      });
      if (data.ball) {
        setMatchInfo((prev) =>
          prev
            ? { ...prev, lastSeq: data.ball.seq, scoreboard: data.ball.scoreboard }
            : prev
        );
        setSimStatus(
          forceWicket
            ? `WICKET! Bowled seq #${data.ball.seq}`
            : `Bowled seq #${data.ball.seq} (${data.ball.runs}r)`
        );
      }
    } catch (err) {
      setSimStatus(err.message);
    } finally {
      setSimLoading(false);
    }
  }

  async function handleAddAdmin(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await apiRequest("/api/admin/admins", {
        method: "POST",
        token,
        body: { name, email, password },
      });
      setAdmins((prev) => [data.admin, ...prev.filter((a) => a.id !== data.admin.id)]);
      setName("");
      setEmail("");
      setPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteAdmin(id) {
    setError("");
    try {
      await apiRequest(`/api/admin/admins/${id}`, {
        method: "DELETE",
        token,
      });
      setAdmins((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  function getInitials(fullName) {
    return (fullName || "AD")
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }

  const sb = matchInfo?.scoreboard || { runs: 0, wickets: 0, overs: "0.0", runRate: 0 };

  return (
    <div className="match-grid">
      {/* LEFT: Live Scoreboard + Match Simulator & Health */}
      <div className="col-stack">
        <section className="card" aria-label="Admin Live Scoreboard">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "0.9rem", color: "var(--muted)", fontWeight: 600 }}>
                {matchInfo?.title || "IND vs AUS"} · Innings {matchInfo?.currentInnings || 1}
              </span>
              <span className="badge" style={{ background: "var(--surface-2)", color: "var(--muted)", borderColor: "var(--border)" }}>
                DEMO
              </span>
            </div>
            <span className="badge" style={{ background: "rgba(239, 68, 68, 0.15)", color: "#fca5a5", borderColor: "rgba(239, 68, 68, 0.4)" }}>
              ● LIVE
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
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
                <div style={{ fontSize: "1rem", fontWeight: 800 }}>{matchInfo?.target ?? "—"}</div>
              </div>
            </div>
          </div>
        </section>

        <section className="card" aria-label="Match Simulator & Health">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Match Simulator & Health</h2>
            <span className="badge">matchId: demo</span>
          </div>
          <p style={{ marginTop: 0, marginBottom: "14px", fontSize: "0.82rem", color: "var(--muted)" }}>
            Admin-only control for <code>POST /api/matches/demo/simulate</code>
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", marginBottom: "14px" }}>
            <div style={{ padding: "12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>WS Clients</div>
              <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>{hubHealth.wsClients}</div>
            </div>
            <div style={{ padding: "12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>Last Seq</div>
              <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--accent)" }}>
                #{matchInfo?.lastSeq || 0}
              </div>
            </div>
            <div style={{ padding: "12px", background: "var(--surface-2)", borderRadius: "10px", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>Redis Pub/Sub</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 700, color: hubHealth.redisOk ? "var(--accent)" : "var(--muted)", marginTop: "4px" }}>
                ● {hubHealth.redisOk ? "OK" : "Local"}
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: "8px", marginBottom: "12px" }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => handleSimulatorControl({ action: "toggle" })}
            >
              {hubHealth.running ? "Pause Simulator" : "Play Simulator"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => handleBowlNextBall(false)}
              disabled={simLoading}
            >
              {simLoading ? "..." : "Bowl Next Ball"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              style={{ color: "#fca5a5", borderColor: "var(--danger)" }}
              onClick={() => handleBowlNextBall(true)}
              disabled={simLoading}
            >
              Force Wicket
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "10px", borderTop: "1px solid var(--border)" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>Speed:</span>
            <button
              type="button"
              className={`pill-btn ${hubHealth.intervalMs === 3000 ? "active" : ""}`}
              onClick={() => handleSimulatorControl({ action: "speed", intervalMs: 3000 })}
            >
              1x (3s)
            </button>
            <button
              type="button"
              className={`pill-btn ${hubHealth.intervalMs === 1500 ? "active" : ""}`}
              onClick={() => handleSimulatorControl({ action: "speed", intervalMs: 1500 })}
            >
              2x (1.5s)
            </button>
          </div>

          {simStatus && (
            <p style={{ marginBottom: 0, marginTop: "10px", fontSize: "0.84rem", color: "var(--accent)" }}>
              {simStatus}
            </p>
          )}
        </section>
      </div>

      {/* RIGHT: Admin Management */}
      <section className="card" aria-label="Admin Management">
        <h2 style={{ marginTop: 0, marginBottom: "4px", fontSize: "1.05rem" }}>Admin Management</h2>
        <p style={{ marginTop: 0, marginBottom: "16px", fontSize: "0.82rem", color: "var(--muted)" }}>
          Add new co-admins or promote existing registered fans.
        </p>

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleAddAdmin} style={{ marginBottom: "18px" }}>
          <div className="field">
            <label htmlFor="admin-name">Full Name</label>
            <input
              id="admin-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Co-Admin Name"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="admin-email">Email Address</label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="coadmin@krikbuzz.live"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="admin-password">Password (Required for new users only)</label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              minLength={6}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? "Adding Admin..." : "Add / Promote Admin"}
          </button>
        </form>

        {loading ? (
          <p style={{ color: "var(--muted)" }}>Loading admins...</p>
        ) : admins.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>No admins found.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
            {admins.map((admin) => (
              <li
                key={admin.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  background: "var(--surface-2)",
                  borderRadius: "10px",
                  border: "1px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "999px",
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      color: "var(--accent)",
                    }}
                  >
                    {getInitials(admin.name)}
                  </span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{admin.name}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>{admin.email}</div>
                  </div>
                </div>
                {admin.id !== currentUserId ? (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ color: "#fca5a5", borderColor: "var(--danger)" }}
                    onClick={() => handleDeleteAdmin(admin.id)}
                  >
                    Remove
                  </button>
                ) : (
                  <span className="badge">YOU</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
