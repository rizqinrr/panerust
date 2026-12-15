import { useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { PublicSettings } from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, Panel, TextInput } from "../../components/ui";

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
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!username.trim() || username.trim().length < 2) {
      setMsg({ kind: "error", text: "Username minimal 2 karakter." });
      return;
    }
    if (!currentPassword) {
      setMsg({ kind: "error", text: "Masukkan password saat ini untuk verifikasi." });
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

  const executeSave = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/account", {
        method: "PATCH",
        body: JSON.stringify({
          current_password: currentPassword,
          username: username.trim(),
          email: email.trim(),
          new_password: newPassword.trim() ? newPassword : null,
        }),
      });
      onUpdated(updated);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setConfirmOpen(false);
      setMsg({
        kind: "success",
        text: "Profil dan kredensial admin berhasil disimpan ke settings.json.",
      });
    } catch (err) {
      setConfirmOpen(false);
      setMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Gagal menyimpan perubahan akun.",
      });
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <TextInput
              id="set-cur-pass"
              type="password"
              autoComplete="current-password"
              label="Password Saat Ini (wajib)"
              placeholder="Verifikasi password lama"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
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
        title="Simpan perubahan akun admin?"
        description={
          newPassword
            ? "Username/email dan password admin akan diperbarui di settings.json. Sesi kamu tetap aktif."
            : "Username/email admin akan diperbarui di settings.json."
        }
        confirmLabel="Ya, Simpan Akun"
        busy={busy}
        onConfirm={() => void executeSave()}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
