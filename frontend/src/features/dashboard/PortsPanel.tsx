import { useState } from "react";
import { Network } from "lucide-react";
import type { ListeningPort } from "../../lib/types";
import { Button, Panel, StatusBadge } from "../../components/ui";

interface PortsPanelProps {
  ports: ListeningPort[];
}

export function PortsPanel({ ports }: PortsPanelProps) {
  const [showInternal, setShowInternal] = useState(false);

  const publicPorts = ports.filter((p) => !p.is_internal);
  const internalCount = ports.length - publicPorts.length;
  const visible = showInternal ? ports : publicPorts;

  return (
    <Panel
      title="Port Terbuka (Listening)"
      subtitle="Port publik yang aktif menerima koneksi (read-only, digabung per port)"
      actions={
        <div className="flex items-center gap-2">
          {internalCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowInternal((v) => !v)}
            >
              <span>
                {showInternal
                  ? "Sembunyikan internal"
                  : `Tampilkan internal (+${internalCount})`}
              </span>
            </Button>
          )}
          <StatusBadge tone="neutral">
            <span className="font-mono-num">{visible.length} port</span>
          </StatusBadge>
        </div>
      }
    >
      {visible.length === 0 ? (
        <p className="text-xs text-[var(--ink-secondary)]">
          Tidak ada port publik terdeteksi.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
          {visible.map((p) => (
            <div
              key={p.port}
              className="px-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] flex items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Network
                  size={13}
                  strokeWidth={1.75}
                  className={
                    p.is_public
                      ? "text-[var(--sage-ink)] shrink-0"
                      : "text-[var(--ink-secondary)] shrink-0"
                  }
                  aria-hidden="true"
                />
                <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                  :{p.port}
                </span>
                {p.process && (
                  <span className="font-mono-num text-[var(--ink-secondary)] truncate">
                    {p.process}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <StatusBadge tone={p.is_public ? "sage" : "neutral"}>{p.proto}</StatusBadge>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
