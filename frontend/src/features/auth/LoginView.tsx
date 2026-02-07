import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { AuthUser } from "../../lib/types";
import { AlertBanner, Button, CopyButton, Modal, TextInput } from "../../components/ui";

interface LoginViewProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Username and password are required.");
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
        setError("Failed to connect to PaneRust server.");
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
            <h1 className="font-display text-lg font-extrabold tracking-[-0.04em] text-[var(--ink-primary)] leading-tight">
              PaneRust
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">Sign in to server control panel</p>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <TextInput
            id="login-username"
            label="Admin Username or Email"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="admin"
          />

          <TextInput
            id="login-password"
            type="password"
            label="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
          />

          {error && <AlertBanner tone="error">{error}</AlertBanner>}

          <Button type="submit" variant="primary" loading={busy} className="w-full">
            {busy ? "Verifying credentials..." : "Sign In"}
          </Button>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline bg-transparent border-0 cursor-pointer"
            >
              Forgot username or password?
            </button>
          </div>
        </form>
      </div>

      <Modal
        open={forgotOpen}
        title="Reset Admin Account via SSH"
        titleId="forgot-account-modal-title"
        onClose={() => setForgotOpen(false)}
      >
        <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
          <p className="m-0">
            For server security, admin credentials can only be recovered by someone with SSH
            access to your VPS. Run these commands on the server:
          </p>
          <div className="space-y-1.5">
            <p className="font-medium text-[var(--ink-primary)] m-0">
              1. Show current username &amp; set a new username / password:
            </p>
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num">
              <code>sudo /opt/panerust/panerust reset-admin</code>
              <CopyButton value="sudo /opt/panerust/panerust reset-admin" label="Copy reset command" />
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="font-medium text-[var(--ink-primary)] m-0">
              2. Restart PaneRust to apply immediately:
            </p>
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num">
              <code>sudo systemctl restart panerust</code>
              <CopyButton value="sudo systemctl restart panerust" label="Copy restart command" />
            </div>
          </div>
          <div className="flex justify-end pt-2 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" onClick={() => setForgotOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
