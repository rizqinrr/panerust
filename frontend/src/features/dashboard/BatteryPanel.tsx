import { useState } from "react";
import { BatteryCharging, ShieldCheck } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { BatteryStatus } from "../../lib/types";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";

interface BatteryPanelProps {
  battery: BatteryStatus;
  onUpdated: (next: BatteryStatus) => void;
}

export function BatteryPanel({ battery, onUpdated }: BatteryPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOn = battery.conservation_mode === true;

  const handleToggle = async () => {
    if (!battery.conservation_supported || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<BatteryStatus>("/api/battery/conservation", {
        method: "POST",
        body: JSON.stringify({ enabled: !isOn }),
      });
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mengubah conservation mode.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Baterai & Limit 60%"
      subtitle={`Sumber: ${battery.source}`}
      actions={
        battery.mock ? (
          <StatusBadge tone="amber">Dev Mock</StatusBadge>
        ) : (
          <StatusBadge tone={isOn ? "sage" : "neutral"}>
            {isOn ? "Limit 60% ON" : "Limit 60% OFF"}
          </StatusBadge>
        )
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[2px] bg-[var(--sage-soft)] border border-[#B7CEBC] text-[var(--sage-ink)] flex items-center justify-center shrink-0">
            <BatteryCharging size={20} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono-num text-xl font-semibold text-[var(--ink-primary)] leading-none">
              {battery.percent !== null ? `${battery.percent}%` : "N/A"}
            </p>
            <p className="text-xs text-[var(--ink-secondary)] mt-1">{battery.status}</p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          disabled={!battery.conservation_supported || busy}
          onClick={handleToggle}
          className={`btn ${isOn ? "btn-primary" : "btn-secondary"}`}
        >
          <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>
            {busy
              ? "Menyimpan..."
              : isOn
                ? "LIMIT 60% ON (Klik untuk matikan)"
                : "LIMIT 60% OFF (Klik untuk aktifkan)"}
          </span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]"
        >
          {error}
        </p>
      )}
    </Panel>
  );
}
