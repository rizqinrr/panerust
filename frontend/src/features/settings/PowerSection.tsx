import { useState } from "react";
import { Power, RotateCcw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { AlertBanner, Button, ConfirmModal, Panel } from "../../components/ui";

interface PowerResponse {
  ok: boolean;
  action: string;
  dry_run: boolean;
  message: string;
}

export function PowerSection() {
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
      setError(err instanceof ApiError ? err.message : "Failed to send power command.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Danger Zone: Server Power Control"
      subtitle="Requires admin password verification before execution"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ink-secondary)] max-w-xl">
          Use Reboot to safely restart the host OS, or Poweroff to shut down the server completely.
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
            <span>Poweroff</span>
          </Button>
        </div>
      </div>

      {notice && <AlertBanner tone="success" className="mt-3">{notice}</AlertBanner>}

      <ConfirmModal
        open={target !== null}
        title={target === "poweroff" ? "Shut down server now?" : "Reboot server now?"}
        description={
          target === "poweroff"
            ? "The server will power off completely and all running services (Docker containers, PaneRust) will stop until powered on manually."
            : "The server will reboot. Panel connectivity will be interrupted briefly until the host comes back online."
        }
        confirmLabel={target === "poweroff" ? "Poweroff Server" : "Reboot Server"}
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
