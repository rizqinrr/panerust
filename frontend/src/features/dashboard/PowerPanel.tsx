import { useState } from "react";
import { Power, RotateCcw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { Button } from "../../components/ui/Button";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Panel } from "../../components/ui/Panel";

interface PowerResponse {
  ok: boolean;
  action: string;
  dry_run: boolean;
  message: string;
}

export function PowerPanel() {
  const [target, setTarget] = useState<"reboot" | "poweroff" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleConfirm = async (password?: string) => {
    if (!target || !password) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<PowerResponse>("/api/system/power", {
        method: "POST",
        body: JSON.stringify({ action: target, password }),
      });
      setTarget(null);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mengirim perintah daya.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Kontrol Daya Server"
      subtitle="Membutuhkan verifikasi ulang password admin sebelum dieksekusi"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ink-secondary)] max-w-xl">
          Gunakan Reboot untuk memulai ulang OS host dengan aman, atau Poweroff untuk mematikan
          server sepenuhnya.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setError(null);
              setTarget("reboot");
            }}
          >
            <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Reboot Server</span>
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setError(null);
              setTarget("poweroff");
            }}
          >
            <Power size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Matikan (Poweroff)</span>
          </Button>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="mt-3 p-2.5 text-xs font-medium text-[var(--sage-ink)] bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[2px]"
        >
          {notice}
        </p>
      )}

      <ConfirmModal
        open={target !== null}
        title={target === "poweroff" ? "Matikan server sekarang?" : "Reboot server sekarang?"}
        description={
          target === "poweroff"
            ? "Server akan dimatikan penuh dan seluruh layanan (Immich, Bot WA, PaneRust) akan berhenti sampai dinyalakan manual."
            : "Server akan melakukan reboot. Koneksi ke panel akan terputus sementara sampai sistem kembali menyala."
        }
        confirmLabel={target === "poweroff" ? "Ya, Matikan Server" : "Ya, Reboot Server"}
        danger
        requirePassword
        busy={busy}
        error={error}
        onConfirm={(pwd) => void handleConfirm(pwd)}
        onClose={() => {
          setTarget(null);
          setError(null);
        }}
      />
    </Panel>
  );
}
