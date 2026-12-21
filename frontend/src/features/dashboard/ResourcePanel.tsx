import { Clock, Cpu, HardDrive, MemoryStick, Thermometer } from "lucide-react";
import type { SystemStats } from "../../lib/types";
import { formatBytes, formatCompactUptime, formatDiskGB } from "../../lib/format";
import { Panel } from "../../components/ui/Panel";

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
    <div className="w-full h-2 bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-[2px] overflow-hidden">
      <div className={`h-full ${fillColor}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function ResourcePanel({ stats }: ResourcePanelProps) {
  const hotCpu = stats.cpu_temp_c !== null && stats.cpu_temp_c >= 75;
  const primaryDisk =
    stats.disks.find((d) => d.mount_point === "/") ?? stats.disks[0] ?? null;
  const swapPercent =
    stats.swap_total_bytes > 0
      ? Math.round((stats.swap_used_bytes / stats.swap_total_bytes) * 1000) / 10
      : 0;

  return (
    <div className="space-y-4">
      {/* Compact Glancable Telemetry Strip (Homepage-style KPI blocks) */}
      <section aria-label="Ringkasan metrik server" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* CPU + Load */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">CPU</span>
            <Cpu size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <p className="font-mono-num text-lg font-semibold text-[var(--ink-primary)] leading-tight">
                {Math.round(stats.cpu_usage_percent)}%
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">CPU</span>
            </div>
            <div>
              <p className="font-mono-num text-base font-medium text-[var(--ink-primary)] leading-tight">
                {stats.load_avg[0].toFixed(2)}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Load</span>
            </div>
          </div>
        </div>

        {/* RAM Free + Total */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">RAM</span>
            <MemoryStick size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <p className="font-mono-num text-base font-semibold text-[var(--ink-primary)] leading-tight">
                {formatBytes(stats.memory_available_bytes)}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Free</span>
            </div>
            <div>
              <p className="font-mono-num text-base font-medium text-[var(--ink-primary)] leading-tight">
                {formatBytes(stats.memory_total_bytes)}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Total</span>
            </div>
          </div>
        </div>

        {/* Primary Disk Free + Total */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">
              Disk {primaryDisk ? primaryDisk.mount_point : "/"}
            </span>
            <HardDrive size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <p className="font-mono-num text-base font-semibold text-[var(--ink-primary)] leading-tight">
                {primaryDisk ? formatDiskGB(primaryDisk.available_bytes) : "N/A"}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Free</span>
            </div>
            <div>
              <p className="font-mono-num text-base font-medium text-[var(--ink-primary)] leading-tight">
                {primaryDisk ? formatDiskGB(primaryDisk.total_bytes) : "N/A"}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Total</span>
            </div>
          </div>
        </div>

        {/* CPU Temp + Max */}
        <div
          className={`p-3.5 rounded-[4px] border flex flex-col justify-between gap-2 ${
            hotCpu
              ? "bg-[var(--rust-soft)] border-[#E6B8A8]"
              : "bg-[var(--bg-surface)] border-[var(--border-subtle)]"
          }`}
        >
          <div
            className={`flex items-center justify-between text-xs ${
              hotCpu ? "text-[var(--rust-ink)]" : "text-[var(--ink-secondary)]"
            }`}
          >
            <span className="font-medium">Suhu</span>
            <Thermometer size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <p
                className={`font-mono-num text-lg font-semibold leading-tight ${
                  hotCpu ? "text-[var(--rust-ink)]" : "text-[var(--ink-primary)]"
                }`}
              >
                {stats.cpu_temp_c !== null ? `${Math.round(stats.cpu_temp_c)}°C` : "N/A"}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">TEMP</span>
            </div>
            <div>
              <p className="font-mono-num text-base font-medium text-[var(--ink-primary)] leading-tight">
                {stats.cpu_temp_max_c !== null ? `${Math.round(stats.cpu_temp_max_c)}°C` : "N/A"}
              </p>
              <span className="text-xs text-[var(--ink-secondary)]">Max</span>
            </div>
          </div>
        </div>

        {/* Uptime */}
        <div className="col-span-2 sm:col-span-1 p-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span className="font-medium">Uptime</span>
            <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono-num text-lg font-semibold text-[var(--sage-ink)] leading-tight">
              {formatCompactUptime(stats.uptime_secs)}
            </p>
            <span className="text-xs text-[var(--ink-secondary)]">UP · {stats.hostname}</span>
          </div>
        </div>
      </section>

      {/* Detailed CPU & RAM/Swap Utilization Bars */}
      <Panel
        title="Beban Resource Real-Time"
        subtitle={`${stats.cpu_cores} core · Load ${stats.load_avg[0].toFixed(2)} / ${stats.load_avg[1].toFixed(2)} / ${stats.load_avg[2].toFixed(2)}`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">Penggunaan CPU</span>
              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                {stats.cpu_usage_percent.toFixed(1)}%
              </span>
            </div>
            <MeterBar percent={stats.cpu_usage_percent} dangerAt={85} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">
                RAM Terpakai ({formatBytes(stats.memory_used_bytes)} / {formatBytes(stats.memory_total_bytes)})
              </span>
              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                {stats.memory_used_percent.toFixed(1)}%
              </span>
            </div>
            <MeterBar percent={stats.memory_used_percent} dangerAt={85} />
            <p className="text-xs font-mono-num text-[var(--ink-secondary)]">
              Swap: {formatBytes(stats.swap_used_bytes)} / {formatBytes(stats.swap_total_bytes)} ({swapPercent}%)
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
