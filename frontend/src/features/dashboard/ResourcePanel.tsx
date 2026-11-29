import { Activity, ArrowDownUp, Cpu, HardDrive, Layers, MemoryStick, Server } from "lucide-react";
import type { SystemStats } from "../../lib/types";
import { formatBytes, formatCompactUptime, formatDiskGB, formatRate } from "../../lib/format";
import { ProgressBar, StatusBadge } from "../../components/ui";

interface ResourcePanelProps {
  stats: SystemStats;
}

export function ResourcePanel({ stats }: ResourcePanelProps) {
  const primaryDisk =
    stats.disks.find((d) => d.mount_point === "/") ?? stats.disks[0] ?? null;
  const swapPercent =
    stats.swap_total_bytes > 0
      ? Math.round((stats.swap_used_bytes / stats.swap_total_bytes) * 1000) / 10
      : 0;

  return (
    <div className="space-y-3">
      {/* Host Identity Strip (Dokploy / Beszel style) */}
      <section
        aria-label="Identitas host server"
        className="px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--ink-secondary)]"
      >
        <StatusBadge tone="sage">Up</StatusBadge>
        <span className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-[var(--ink-primary)]">
          <Server size={13} strokeWidth={1.75} className="text-[var(--sage-ink)]" aria-hidden="true" />
          <span>{stats.lan_ip}</span>
        </span>
        <span className="font-mono-num text-[var(--ink-primary)]">
          {formatCompactUptime(stats.uptime_secs)}
        </span>
        <span className="text-[var(--ink-primary)] font-medium">{stats.os_name}</span>
        <span className="font-mono-num">
          {stats.kernel_version} ({stats.arch})
        </span>
        <span className="truncate max-w-full">
          {stats.cpu_brand} · <span className="font-mono-num">{stats.cpu_cores} cores</span>
        </span>
        <span className="font-mono-num">
          {formatBytes(stats.memory_total_bytes)} RAM
        </span>
        {primaryDisk && (
          <span className="font-mono-num">
            {formatDiskGB(primaryDisk.total_bytes)} Disk
          </span>
        )}
      </section>

      {/* 6 Compact Real-Time KPI Cards */}
      <section
        aria-label="Ringkasan metrik server"
        className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3"
      >
        {/* CPU */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">CPU</span>
            <Cpu size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-base font-semibold text-[var(--ink-primary)] leading-tight">
            {stats.cpu_usage_percent.toFixed(1)}%
          </p>
          <ProgressBar percent={stats.cpu_usage_percent} dangerAt={85} />
        </div>

        {/* Memory */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Memory</span>
            <MemoryStick size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {formatBytes(stats.memory_used_bytes)}{" "}
            <span className="font-normal text-[var(--ink-secondary)]">
              / {formatBytes(stats.memory_total_bytes)}
            </span>
          </p>
          <ProgressBar percent={stats.memory_used_percent} dangerAt={85} />
        </div>

        {/* Disk */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Disk</span>
            <HardDrive size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {primaryDisk ? formatDiskGB(primaryDisk.used_bytes) : "N/A"}{" "}
            <span className="font-normal text-[var(--ink-secondary)]">
              / {primaryDisk ? formatDiskGB(primaryDisk.total_bytes) : "N/A"}
            </span>
          </p>
          <ProgressBar percent={primaryDisk?.used_percent ?? 0} dangerAt={85} />
        </div>

        {/* Swap */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Swap</span>
            <Layers size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {formatBytes(stats.swap_used_bytes)}{" "}
            <span className="font-normal text-[var(--ink-secondary)]">
              / {formatBytes(stats.swap_total_bytes)}
            </span>
          </p>
          <ProgressBar percent={swapPercent} dangerAt={85} />
        </div>

        {/* Load Average (+ Temp if available) */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Load average</span>
            <Activity size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            {stats.load_avg[0].toFixed(2)} · {stats.load_avg[1].toFixed(2)} · {stats.load_avg[2].toFixed(2)}
          </p>
          <span className="text-xs font-mono-num text-[var(--ink-secondary)]">
            {stats.cpu_temp_c !== null ? `Suhu ${Math.round(stats.cpu_temp_c)}°C` : "1m · 5m · 15m"}
          </span>
        </div>

        {/* Network */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Network</span>
            <ArrowDownUp size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-num text-xs font-semibold text-[var(--ink-primary)] leading-snug">
            ↓ {formatRate(stats.net_rx_bytes_per_sec)}
          </p>
          <p className="font-mono-num text-xs text-[var(--ink-secondary)] leading-snug">
            ↑ {formatRate(stats.net_tx_bytes_per_sec)}
          </p>
        </div>
      </section>
    </div>
  );
}
