import { HardDrive } from "lucide-react";
import type { DiskStat } from "../../lib/types";
import { formatBytes } from "../../lib/format";
import { Panel } from "../../components/ui/Panel";
import { StateView } from "../../components/ui/StateView";

interface DiskPanelProps {
  disks: DiskStat[];
}

export function DiskPanel({ disks }: DiskPanelProps) {
  return (
    <Panel title="Penyimpanan Fisik" subtitle="Partisi fisik ter-mount (tanpa tmpfs/overlay Docker)">
      {disks.length === 0 ? (
        <StateView
          kind="empty"
          title="Tidak ada partisi fisik terdeteksi"
          description="Periksa izin pembacaan mount disk pada host."
        />
      ) : (
        <div className="space-y-3.5">
          {disks.map((disk) => {
            const critical = disk.used_percent >= 85;
            return (
              <div
                key={disk.mount_point}
                className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <HardDrive
                      size={15}
                      strokeWidth={1.75}
                      className="text-[var(--ink-secondary)] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-mono-num text-sm font-medium text-[var(--ink-primary)] truncate">
                      {disk.mount_point}
                    </span>
                    <span className="text-xs text-[var(--ink-secondary)] font-mono-num">
                      ({disk.fs_type})
                    </span>
                  </div>
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      critical ? "text-[var(--rust-ink)]" : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {disk.used_percent.toFixed(1)}% terpakai
                  </span>
                </div>

                <div className="w-full h-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] overflow-hidden">
                  <div
                    className={critical ? "h-full bg-[var(--rust-primary)]" : "h-full bg-[var(--sage-primary)]"}
                    style={{ width: `${Math.min(100, Math.max(0, disk.used_percent))}%` }}
                  />
                </div>

                <div className="flex flex-wrap justify-between gap-2 text-xs text-[var(--ink-secondary)] font-mono-num">
                  <span>Terpakai: {formatBytes(disk.used_bytes)}</span>
                  <span>Tersedia: {formatBytes(disk.available_bytes)}</span>
                  <span>Total: {formatBytes(disk.total_bytes)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
