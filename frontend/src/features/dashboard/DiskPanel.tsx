import { HardDrive, Trash2 } from "lucide-react";
import type { DiskStat, DockerDiskUsage } from "../../lib/types";
import { formatBytes } from "../../lib/format";
import { Button, Panel, ProgressBar, StateView } from "../../components/ui";

interface DiskPanelProps {
  disks: DiskStat[];
  dockerDisk?: DockerDiskUsage | null;
  onRequestCleanup?: () => void;
}

export function DiskPanel({ disks, dockerDisk, onRequestCleanup }: DiskPanelProps) {
  const reclaimable = dockerDisk?.total_reclaimable_bytes ?? 0;

  return (
    <Panel
      title="Physical Storage"
      subtitle="Mounted physical partitions (excluding tmpfs and Docker overlays)"
      actions={
        reclaimable > 0 && onRequestCleanup ? (
          <Button variant="secondary" size="sm" onClick={onRequestCleanup}>
            <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Clean Docker ({formatBytes(reclaimable)})</span>
          </Button>
        ) : undefined
      }
    >
      {disks.length === 0 ? (
        <StateView
          kind="empty"
          title="No physical partitions detected"
          description="Check host mount read permissions."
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
                    {disk.used_percent.toFixed(1)}% used
                  </span>
                </div>

                <ProgressBar percent={disk.used_percent} dangerAt={85} />

                <div className="flex flex-wrap justify-between gap-2 text-xs text-[var(--ink-secondary)] font-mono-num">
                  <span>Used: {formatBytes(disk.used_bytes)}</span>
                  <span>Free: {formatBytes(disk.available_bytes)}</span>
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
