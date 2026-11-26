import {
  Clock,
  Cpu,
  Globe,
  HardDrive,
  MemoryStick,
  Monitor,
  RefreshCw,
  Terminal,
} from "lucide-react";
import type { SystemStats } from "../../lib/types";
import { formatBytes, formatCompactUptime, formatDiskGB, formatRate } from "../../lib/format";

interface ResourcePanelProps {
  stats: SystemStats;
  onRefresh: () => void;
}

function MetricBar({ percent, dangerAt = 85 }: { percent: number; dangerAt?: number }) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const fillColor =
    clamped >= dangerAt
      ? "bg-[var(--rust-primary)]"
      : clamped >= 65
        ? "bg-[var(--amber-ink)]"
        : "bg-[var(--ink-primary)]";

  return (
    <div className="w-full h-[4px] bg-[var(--bg-subtle)] rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${fillColor}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function ResourcePanel({ stats, onRefresh }: ResourcePanelProps) {
  const primaryDisk =
    stats.disks.find((d) => d.mount_point === "/") ?? stats.disks[0] ?? null;
  const swapPercent =
    stats.swap_total_bytes > 0
      ? Math.round((stats.swap_used_bytes / stats.swap_total_bytes) * 1000) / 10
      : 0;

  return (
    <section
      aria-label="Ringkasan server"
      className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[8px] px-4 sm:px-5 py-4 space-y-4"
    >
      {/* Header: Hostname + Metadata Icons Row */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[var(--ink-primary)] tracking-tight leading-tight">
            {stats.hostname}
          </h2>
          <button
            type="button"
            onClick={onRefresh}
            title="Muat ulang telemetri"
            aria-label="Muat ulang telemetri"
            className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95 transition-all cursor-pointer"
          >
            <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#22A055] inline-block shrink-0"
            />
            <span>Up</span>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono-num">
            <Globe size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{stats.lan_ip}</span>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono-num">
            <Clock size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{formatCompactUptime(stats.uptime_secs)}</span>
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Monitor size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{stats.os_name}</span>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono-num">
            <Terminal size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>
              {stats.kernel_version} ({stats.arch})
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Cpu size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>
              {stats.cpu_brand} · <span className="font-mono-num">{stats.cpu_cores} cores</span>
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono-num">
            <MemoryStick size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{formatBytes(stats.memory_total_bytes)}</span>
          </span>

          {primaryDisk && (
            <span className="inline-flex items-center gap-1.5 font-mono-num">
              <HardDrive size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span>{formatDiskGB(primaryDisk.total_bytes)}</span>
            </span>
          )}
        </div>
      </div>

      {/* Divider + 6 Inline Metric Columns (Zero Nested Cards) */}
      <div className="pt-3.5 border-t border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-x-5 gap-y-4">
        {/* CPU */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">CPU</p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {stats.cpu_usage_percent.toFixed(2)}%
          </p>
          <MetricBar percent={stats.cpu_usage_percent} />
        </div>

        {/* Memory */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">Memory</p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {formatBytes(stats.memory_used_bytes)} / {formatBytes(stats.memory_total_bytes)}
          </p>
          <MetricBar percent={stats.memory_used_percent} />
        </div>

        {/* Disk */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">Disk</p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {primaryDisk
              ? `${formatDiskGB(primaryDisk.used_bytes)} / ${formatDiskGB(primaryDisk.total_bytes)}`
              : "N/A"}
          </p>
          <MetricBar percent={primaryDisk?.used_percent ?? 0} />
        </div>

        {/* Swap */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">Swap</p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {formatBytes(stats.swap_used_bytes)} / {formatBytes(stats.swap_total_bytes)}
          </p>
          <MetricBar percent={swapPercent} />
        </div>

        {/* Load average */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">
            Load average{stats.cpu_temp_c !== null ? ` · ${Math.round(stats.cpu_temp_c)}°C` : ""}
          </p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {stats.load_avg[0].toFixed(2)} · {stats.load_avg[1].toFixed(2)} · {stats.load_avg[2].toFixed(2)}
          </p>
        </div>

        {/* Network */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--ink-secondary)]">Network</p>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            ↓ {formatRate(stats.net_rx_bytes_per_sec)} · ↑ {formatRate(stats.net_tx_bytes_per_sec)}
          </p>
        </div>
      </div>
    </section>
  );
}
