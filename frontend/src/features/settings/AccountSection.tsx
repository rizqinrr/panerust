import { useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { PublicSettings } from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, Panel, pushToast, TextInput } from "../../components/ui";

interface AccountSectionProps {
  initialUsername: string;
  initialEmail: string;
  onUpdated: (next: PublicSettings) => void;
}

export function AccountSection({
  initialUsername,
  initialEmail,
  onUpdated,
}: AccountSectionProps) {
  const [username, setUsername] = useState(initialUsername);
  const [email, setEmail] = useState(initialEmail);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setModalError(null);
    if (!username.trim() || username.trim().length < 2) {
      setMsg({ kind: "error", text: "Username must be at least 2 characters." });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setMsg({ kind: "error", text: "New password must be at least 6 characters." });
      return;
    }
    if (newPassword && newPassword !== confirmNewPassword) {
      setMsg({ kind: "error", text: "New password confirmation does not match." });
      return;
    }
    setConfirmOpen(true);
  };

  const executeSave = async (password?: string) => {
    if (!password) {
      setModalError("Enter your current password to continue.");
      return;
    }
    setBusy(true);
    setModalError(null);
    setMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/account", {
        method: "PATCH",
        body: JSON.stringify({
          current_password: password,
          username: username.trim(),
          email: email.trim(),
          new_password: newPassword.trim() ? newPassword : null,
        }),
      });
      onUpdated(updated);
      setNewPassword("");
      setConfirmNewPassword("");
      setConfirmOpen(false);
      const okText = "Admin profile and credentials saved.";
      setMsg({ kind: "success", text: okText });
      pushToast("success", okText);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to save account changes.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel
        title="Admin Account & Credentials"
        subtitle="Stored securely in settings.json (0600), kept intact across binary upgrades"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextInput
              id="set-username"
              label="Admin Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <TextInput
              id="set-email"
              type="email"
              label="Admin Email (optional, can be used to sign in)"
              placeholder="admin@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <TextInput
              id="set-new-pass"
              type="password"
              autoComplete="new-password"
              label="New Password (leave blank to keep current)"
              placeholder="Minimum 6 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <TextInput
              id="set-confirm-pass"
              type="password"
              autoComplete="new-password"
              label="Confirm New Password"
              placeholder="Re-type new password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
          </div>

          {msg && <AlertBanner tone={msg.kind}>{msg.text}</AlertBanner>}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Save Account Changes</span>
            </Button>
          </div>
        </form>
      </Panel>

      <ConfirmModal
        open={confirmOpen}
        title="Verify Admin Password"
        description={
          newPassword
            ? "Enter your current password to update username/email and set a new password."
            : "Enter your current password to save admin account changes."
        }
        confirmLabel="Save Account"
        requirePassword
        busy={busy}
        error={modalError}
        onConfirm={(pw) => void executeSave(pw)}
        onClose={() => {
          setConfirmOpen(false);
          setModalError(null);
        }}
      />
    </>
  );
}
