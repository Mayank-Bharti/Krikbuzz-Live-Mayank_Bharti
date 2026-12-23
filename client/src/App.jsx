import { useEffect, useState } from "react";
import AuthForm from "./components/AuthForm.jsx";
import AdminManagement from "./components/AdminManagement.jsx";
import MatchCentre from "./components/MatchCentre.jsx";
import { apiRequest } from "./api/client.js";

const TOKEN_KEY = "krikbuzz_token";

export default function App() {
  const isAdminHost = window.location.hostname.startsWith("admin.");
  const [token, setToken] = useState(
    () => localStorage.getItem(TOKEN_KEY) || "",
  );
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [adminTab, setAdminTab] = useState(isAdminHost ? "admin" : "match");

  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }

    let cancelled = false;
    apiRequest("/api/auth/me", { token })
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken("");
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  function handleAuthSuccess({ token: newToken, user: newUser }) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setUser(null);
  }

  return (
    <main className="app-shell">
      <header className="top-bar">
        <span className="brand">
          <span className="brand-dot" aria-hidden="true" />
          {isAdminHost ? "Krikbuzz Admin" : "Krikbuzz Live"}
        </span>
        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span className="badge">{user.role}</span>
            <button type="button" className="btn-ghost" onClick={handleLogout}>
              Log out
            </button>
          </div>
        )}
      </header>

      {checking ? (
        <section className="card" aria-busy="true">
          Loading your session...
        </section>
      ) : !user ? (
        <AuthForm onAuthSuccess={handleAuthSuccess} adminOnly={isAdminHost} />
      ) : isAdminHost && user.role !== "admin" ? (
        <section className="card">
          <div className="error-banner" role="alert">
            Access denied: Admin account required for this portal.
          </div>
          <button type="button" className="btn-primary" onClick={handleLogout}>
            Log out
          </button>
        </section>
      ) : (
        <>
          <section className="card">
            <h1 style={{ marginTop: 0, fontSize: "1.25rem" }}>
              Welcome, {user.name}
            </h1>
            <p style={{ color: "var(--muted)", marginBottom: 0 }}>
              Signed in as <strong>{user.email}</strong> ({user.role}).
            </p>
          </section>
          {user.role === "admin" ? (
            <>
              <div
                className="tabs"
                role="tablist"
                aria-label="Admin navigation"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={adminTab === "match"}
                  className="tab-btn"
                  onClick={() => setAdminTab("match")}
                >
                  Live Match
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={adminTab === "admin"}
                  className="tab-btn"
                  onClick={() => setAdminTab("admin")}
                >
                  Admin Management
                </button>
              </div>
              {adminTab === "admin" ? (
                <AdminManagement token={token} currentUserId={user.id} />
              ) : (
                <MatchCentre token={token} />
              )}
            </>
          ) : (
            <MatchCentre token={token} />
          )}
        </>
      )}
    </main>
  );
}
