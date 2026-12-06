import { Play, RotateCw, ShieldAlert, Square, Terminal, Trash2 } from "lucide-react";
import type { ContainerInfo, ContainerStat } from "../../lib/types";
import { formatBytes } from "../../lib/format";
import { Button } from "../../components/ui/Button";
import { StatusBadge, type BadgeTone } from "../../components/ui/StatusBadge";

interface ContainerRowProps {
  container: ContainerInfo;
  stat?: ContainerStat;
  busyAction: string | null;
  onRequestAction: (
    container: ContainerInfo,
    action: "start" | "stop" | "restart" | "remove",
  ) => void;
  onOpenLogs: (container: ContainerInfo) => void;
}

function stateTone(state: string): BadgeTone {
  if (state === "running") return "sage";
  if (state === "restarting" || state === "paused") return "amber";
  if (state === "exited" || state === "dead") return "rust";
  return "neutral";
}

export function ContainerRow({
  container,
  stat,
  busyAction,
  onRequestAction,
  onOpenLogs,
}: ContainerRowProps) {
  const isRunning = container.state === "running";
  const isBusy = busyAction !== null;

  return (
    <article className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] font-mono-num break-all">
              {container.name}
            </h3>
            <StatusBadge tone={stateTone(container.state)}>{container.state}</StatusBadge>
            {container.protected && (
              <StatusBadge tone="rust">
                <ShieldAlert size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Protected</span>
              </StatusBadge>
            )}
          </div>
          <p className="text-xs text-[var(--ink-secondary)] font-mono-num break-all">
            {container.image} · {container.status}
          </p>
          {container.ports.length > 0 && (
            <p className="text-xs text-[var(--sage-ink)] font-mono-num">
              Port: {container.ports.join(", ")}
            </p>
          )}
        </div>

        {/* Metrics from separate /api/docker/stats */}
        <div className="flex sm:flex-col items-center sm:items-end gap-3 sm:gap-1 shrink-0 font-mono-num text-xs">
          {isRunning ? (
            stat ? (
              <>
                <span className="text-[var(--ink-primary)] font-medium">
                  CPU {stat.cpu_percent.toFixed(1)}%
                </span>
                <span className="text-[var(--ink-secondary)]">
                  RAM {formatBytes(stat.memory_used_bytes)} ({stat.memory_percent.toFixed(1)}%)
                </span>
              </>
            ) : (
              <span className="text-[var(--ink-secondary)]">Memuat stats...</span>
            )
          ) : (
            <span className="text-[var(--ink-secondary)]">Idle (nonaktif)</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
        {!isRunning ? (
          <Button
            variant="primary"
            size="sm"
            disabled={isBusy}
            onClick={() => onRequestAction(container, "start")}
          >
            <Play size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{busyAction === "start" ? "Menjalankan..." : "Start"}</span>
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={isBusy}
              onClick={() => onRequestAction(container, "restart")}
            >
              <RotateCw size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{busyAction === "restart" ? "Restart..." : "Restart"}</span>
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={isBusy}
              onClick={() => onRequestAction(container, "stop")}
            >
              <Square size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{busyAction === "stop" ? "Menghentikan..." : "Stop"}</span>
            </Button>
          </>
        )}

        <Button variant="secondary" size="sm" onClick={() => onOpenLogs(container)}>
          <Terminal size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Live Logs</span>
        </Button>

        <Button
          variant="ghost"
          size="sm"
          disabled={isBusy}
          className="ml-auto text-[var(--ink-secondary)] hover:text-[var(--rust-ink)] hover:bg-[var(--rust-soft)]"
          onClick={() => onRequestAction(container, "remove")}
        >
          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{busyAction === "remove" ? "Menghapus..." : "Hapus"}</span>
        </Button>
      </div>
    </article>
  );
}
