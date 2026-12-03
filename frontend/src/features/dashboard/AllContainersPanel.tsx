import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Container } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatBytes, formatRate, formatTimeClock } from "../../lib/format";
import type { ContainerHistoryPoint, ContainerInfo, ContainerStat } from "../../lib/types";
import { Button, Modal, Panel, SearchInput, StatusBadge } from "../../components/ui";

interface AllContainersPanelProps {
  containers: ContainerInfo[];
  stats: Record<string, ContainerStat>;
  dockerAvailable: boolean;
  timezone: string;
  onOpenDocker: () => void;
}

function Sparkline({
  values,
  stroke,
  formatVal,
}: {
  values: number[];
  stroke: string;
  formatVal: (v: number) => string;
}) {
  const width = 420;
  const height = 84;
  const pad = 8;
  const peak = values.length > 0 ? Math.max(...values) : 0;
  const max = Math.max(peak, 0.001);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 0.001);
  const last = values[values.length - 1] ?? 0;

  const points = values
    .map((v, idx) => {
      const x =
        values.length <= 1
          ? width / 2
          : pad + (idx / (values.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs font-mono-num text-[var(--ink-secondary)]">
        <span>Terakhir: {formatVal(last)}</span>
        <span>Puncak: {formatVal(peak)}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[84px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px]"
        role="img"
        aria-label="Grafik riwayat metrik container"
      >
        {values.length > 1 ? (
          <polyline
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
        ) : (
          <circle cx={width / 2} cy={height / 2} r="3.5" fill={stroke} />
        )}
      </svg>
    </div>
  );
}

export function AllContainersPanel({
  containers,
  stats,
  dockerAvailable,
  timezone,
  onOpenDocker,
}: AllContainersPanelProps) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<ContainerInfo | null>(null);
  const [history, setHistory] = useState<ContainerHistoryPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = !q
      ? containers
      : containers.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.image.toLowerCase().includes(q) ||
            c.state.toLowerCase().includes(q),
        );
    return [...list].sort((a, b) => {
      const cpuA = stats[a.id]?.cpu_percent ?? -1;
      const cpuB = stats[b.id]?.cpu_percent ?? -1;
      return cpuB - cpuA || a.name.localeCompare(b.name);
    });
  }, [containers, stats, filter]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const loadHistory = async () => {
      setHistoryLoading(true);
      try {
        const pts = await apiRequest<ContainerHistoryPoint[]>(
          `/api/docker/containers/${encodeURIComponent(selected.id)}/history`,
        );
        if (!cancelled) setHistory(pts);
      } catch {
        if (!cancelled) setHistory([]);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void loadHistory();
    const id = window.setInterval(() => void loadHistory(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selected]);

  return (
    <>
      <Panel
        title="All Containers"
        subtitle="Klik baris container untuk melihat riwayat CPU, Memory, & Network."
        actions={
          <Button variant="secondary" size="sm" onClick={onOpenDocker}>
            <Container size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Buka Docker</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Button>
        }
      >
        {!dockerAvailable ? (
          <p className="text-xs text-[var(--ink-secondary)]">
            Docker daemon tidak aktif di server ini.
          </p>
        ) : containers.length === 0 ? (
          <p className="text-xs text-[var(--ink-secondary)]">
            Belum ada container Docker yang terpasang.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="max-w-xs">
              <SearchInput
                id="dashboard-container-filter"
                srLabel="Filter container"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter..."
              />
            </div>

            <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-[4px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                    <th className="py-2.5 px-3 font-semibold">Name</th>
                    <th className="py-2.5 px-3 font-semibold">CPU</th>
                    <th className="py-2.5 px-3 font-semibold">Memory</th>
                    <th className="py-2.5 px-3 font-semibold">Net</th>
                    <th className="py-2.5 px-3 font-semibold">Health</th>
                    <th className="py-2.5 px-3 font-semibold">Image</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {filtered.map((c) => {
                    const st = stats[c.id];
                    const healthTone =
                      c.health === "Healthy"
                        ? "sage"
                        : c.health === "Unhealthy"
                          ? "rust"
                          : c.health === "Starting"
                            ? "amber"
                            : "neutral";
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelected(c)}
                        className="hover:bg-[var(--bg-canvas)] cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono-num font-medium text-[var(--ink-primary)] whitespace-nowrap">
                          {c.name}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--ink-primary)] whitespace-nowrap">
                          {st ? `${st.cpu_percent.toFixed(2)}%` : "-"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--ink-primary)] whitespace-nowrap">
                          {st ? formatBytes(st.memory_used_bytes) : "-"}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                          {st ? formatRate(st.net_bytes_per_sec) : "-"}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge tone={healthTone}>{c.health}</StatusBadge>
                        </td>
                        <td
                          title={c.image}
                          className="py-2.5 px-3 font-mono-num text-[var(--ink-secondary)] max-w-[260px] truncate"
                        >
                          {c.image}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge tone={c.state === "running" ? "sage" : "neutral"}>
                            {c.state}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                          {st ? formatTimeClock(st.updated_epoch, timezone) : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>

      <Modal
        open={selected !== null}
        title={selected ? `Riwayat Container: ${selected.name}` : "Riwayat Container"}
        titleId="container-history-title"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num text-[var(--ink-secondary)]">
              <StatusBadge tone={selected.state === "running" ? "sage" : "neutral"}>
                {selected.state}
              </StatusBadge>
              <StatusBadge tone={selected.health === "Healthy" ? "sage" : "neutral"}>
                Health: {selected.health}
              </StatusBadge>
              <span className="truncate">{selected.image}</span>
            </div>

            {historyLoading && history.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">Memuat sampel riwayat...</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">
                Belum ada sampel riwayat untuk container ini (hanya container aktif yang dicatat
                tiap refresh).
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-[var(--ink-primary)] mb-1">CPU (%)</p>
                  <Sparkline
                    values={history.map((h) => h.cpu_percent)}
                    stroke="#3D6348"
                    formatVal={(v) => `${v.toFixed(2)}%`}
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--ink-primary)] mb-1">Memory</p>
                  <Sparkline
                    values={history.map((h) => h.memory_used_bytes)}
                    stroke="#2B5B84"
                    formatVal={(v) => formatBytes(v)}
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
                    Network I/O
                  </p>
                  <Sparkline
                    values={history.map((h) => h.net_bytes_per_sec)}
                    stroke="#A8431E"
                    formatVal={(v) => formatRate(v)}
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setSelected(null);
                  onOpenDocker();
                }}
              >
                <span>Kelola di Halaman Docker</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
