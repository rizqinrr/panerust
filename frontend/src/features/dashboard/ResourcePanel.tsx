import { Cpu, MemoryStick, Thermometer } from "lucide-react";
import type { SystemStats } from "../../lib/types";
import { formatBytes, formatUptime } from "../../lib/format";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";

interface ResourcePanelProps {
  stats: SystemStats;
}

function MeterBar({ percent, dangerAt = 85 }: { percent: number; dangerAt?: number }) {
  const clamped = Math.min(100, Math.max(0, percent));
  const fillColor =
    clamped >= dangerAt
      ? "bg-[var(--rust-primary)]"
      : clamped >= 70
        ? "bg-[#9E6A12]"
        : "bg-[var(--sage-primary)]";
  return (
    <div className="w-full h-2.5 bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-[2px] overflow-hidden">
      <div className={`h-full ${fillColor}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function ResourcePanel({ stats }: ResourcePanelProps) {
  const hotCpu = stats.cpu_temp_c !== null && stats.cpu_temp_c >= 75;
  const swapPercent =
    stats.swap_total_bytes > 0
      ? Math.round((stats.swap_used_bytes / stats.swap_total_bytes) * 1000) / 10
      : 0;

  return (
    <Panel
      title="Kesehatan Sistem"
      subtitle={`Host ${stats.hostname} (${stats.lan_ip}) · Uptime ${formatUptime(stats.uptime_secs)}`}
      actions={
        stats.cpu_temp_c !== null ? (
          <StatusBadge tone={hotCpu ? "rust" : "sage"}>
            <Thermometer size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono-num">{stats.cpu_temp_c.toFixed(1)}°C</span>
          </StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Suhu N/A</StatusBadge>
        )
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {/* CPU */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
              <Cpu size={14} strokeWidth={1.75} aria-hidden="true" />
              CPU ({stats.cpu_cores} core)
            </span>
            <span className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
              {stats.cpu_usage_percent.toFixed(1)}%
            </span>
          </div>
          <MeterBar percent={stats.cpu_usage_percent} dangerAt={85} />
          <p className="text-xs text-[var(--ink-secondary)] font-mono-num">
            Load avg: {stats.load_avg[0].toFixed(2)} / {stats.load_avg[1].toFixed(2)} /{" "}
            {stats.load_avg[2].toFixed(2)}
          </p>
        </div>

        {/* Memory & Swap */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
              <MemoryStick size={14} strokeWidth={1.75} aria-hidden="true" />
              Memori (RAM)
            </span>
            <span className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
              {stats.memory_used_percent.toFixed(1)}%
            </span>
          </div>
          <MeterBar percent={stats.memory_used_percent} dangerAt={85} />
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-[var(--ink-secondary)] font-mono-num">
            <span>
              {formatBytes(stats.memory_used_bytes)} / {formatBytes(stats.memory_total_bytes)}
            </span>
            <span>
              Swap: {formatBytes(stats.swap_used_bytes)} / {formatBytes(stats.swap_total_bytes)} (
              {swapPercent}%)
            </span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
