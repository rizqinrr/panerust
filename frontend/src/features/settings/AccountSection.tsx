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
      setMsg({ kind: "error", text: "Username minimal 2 karakter." });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setMsg({ kind: "error", text: "Password baru minimal 6 karakter." });
      return;
    }
    if (newPassword && newPassword !== confirmNewPassword) {
      setMsg({ kind: "error", text: "Konfirmasi password baru tidak cocok." });
      return;
    }
    setConfirmOpen(true);
  };

  const executeSave = async (password?: string) => {
    if (!password) {
      setModalError("Masukkan password saat ini untuk melanjutkan.");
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
      const okText = "Profil & kredensial admin berhasil disimpan.";
      setMsg({ kind: "success", text: okText });
      pushToast("success", okText);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Gagal menyimpan perubahan akun.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel
        title="Akun & Kredensial Admin"
        subtitle="Tersimpan aman di settings.json (0600), terpisah dari binary sehingga aman saat update"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextInput
              id="set-username"
              label="Username Admin"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <TextInput
              id="set-email"
              type="email"
              label="Email Admin (opsional, bisa dipakai login)"
              placeholder="admin@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <TextInput
              id="set-new-pass"
              type="password"
              autoComplete="new-password"
              label="Password Baru (kosongkan jika tetap)"
              placeholder="Minimal 6 karakter"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <TextInput
              id="set-confirm-pass"
              type="password"
              autoComplete="new-password"
              label="Ulangi Password Baru"
              placeholder="Ketik ulang password baru"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
          </div>

          {msg && <AlertBanner tone={msg.kind}>{msg.text}</AlertBanner>}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Simpan Perubahan Akun</span>
            </Button>
          </div>
        </form>
      </Panel>

      <ConfirmModal
        open={confirmOpen}
        title="Verifikasi Password Admin"
        description={
          newPassword
            ? "Masukkan password saat ini untuk memperbarui username/email dan password baru."
            : "Masukkan password saat ini untuk menyimpan perubahan akun admin."
        }
        confirmLabel="Simpan Akun"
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
