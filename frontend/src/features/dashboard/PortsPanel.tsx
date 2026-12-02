import { Network } from "lucide-react";
import type { ListeningPort } from "../../lib/types";
import { Panel, StatusBadge } from "../../components/ui";

interface PortsPanelProps {
  ports: ListeningPort[];
}

export function PortsPanel({ ports }: PortsPanelProps) {
  return (
    <Panel
      title="Port Terbuka (Listening)"
      subtitle="Daftar port TCP/UDP yang aktif menerima koneksi (read-only)"
      actions={
        <StatusBadge tone="neutral">
          <span className="font-mono-num">{ports.length} port</span>
        </StatusBadge>
      }
    >
      {ports.length === 0 ? (
        <p className="text-xs text-[var(--ink-secondary)]">
          Tidak ada port listening terdeteksi (atau utilitas <code className="font-mono-num">ss</code> belum tersedia).
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {ports.map((p) => {
            const isPublic = p.address === "0.0.0.0" || p.address === "*" || p.address === "::";
            return (
              <div
                key={`${p.proto}-${p.address}-${p.port}`}
                className="px-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Network
                    size={13}
                    strokeWidth={1.75}
                    className={isPublic ? "text-[var(--sage-ink)] shrink-0" : "text-[var(--ink-secondary)] shrink-0"}
                    aria-hidden="true"
                  />
                  <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                    :{p.port}
                  </span>
                  <span className="font-mono-num text-[var(--ink-secondary)] truncate">
                    {p.address}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {p.process && (
                    <span className="font-mono-num text-[var(--ink-secondary)] max-w-[90px] truncate">
                      {p.process}
                    </span>
                  )}
                  <StatusBadge tone={isPublic ? "sage" : "neutral"}>{p.proto}</StatusBadge>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
