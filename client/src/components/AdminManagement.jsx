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
    return () => {
      cancelled = true;
    };
  }, [token]);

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

  return (
    <section className="card" aria-label="Admin Management">
      <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Admin Management</h2>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleAddAdmin} style={{ marginBottom: "20px" }}>
        <div className="field">
          <label htmlFor="admin-name">Name</label>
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
          <label htmlFor="admin-email">Email</label>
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
          <label htmlFor="admin-password">Password (for new user)</label>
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
                borderRadius: "8px",
                border: "1px solid var(--border)",
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{admin.name}</div>
                <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{admin.email}</div>
              </div>
              {admin.id !== currentUserId ? (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ color: "#fca5a5", borderColor: "var(--danger)" }}
                  onClick={() => handleDeleteAdmin(admin.id)}
                >
                  Delete
                </button>
              ) : (
                <span className="badge">You</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
