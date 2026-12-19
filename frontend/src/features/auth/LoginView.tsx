import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { AuthUser } from "../../lib/types";
import { Button } from "../../components/ui/Button";

interface LoginViewProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Username dan password wajib diisi.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const user = await apiRequest<AuthUser>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password }),
      });
      onSuccess(user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Gagal terhubung ke server PaneRust.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_4px_0_#D2D9CE]">
        <header className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[2px] bg-[var(--sage-primary)] text-white flex items-center justify-center shrink-0">
            <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-[var(--ink-primary)] leading-tight">
              PaneRust
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">Masuk ke panel kontrol server</p>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
            >
              Username atau Email Admin
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="merkury atau admin@email.com"
              className="w-full px-3 py-2.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              className="w-full px-3 py-2.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]"
            >
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" disabled={busy} className="w-full">
            {busy ? "Memeriksa kredensial..." : "Masuk"}
          </Button>
        </form>
      </div>
    </main>
  );
}
