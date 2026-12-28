import { ExternalLink } from "lucide-react";
import type { AppLink } from "../../lib/types";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { StateView } from "../../components/ui/StateView";

interface QuickAppsPanelProps {
  apps: AppLink[];
}

export function QuickAppsPanel({ apps }: QuickAppsPanelProps) {
  return (
    <Panel title="Pintasan Layanan" subtitle="Dibaca dinamis dari apps.json tanpa restart">
      {apps.length === 0 ? (
        <StateView
          kind="empty"
          title="Belum ada pintasan aplikasi"
          description="Tambahkan daftar layanan di file apps.json untuk menampilkannya di sini."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {apps.map((app) => (
            <a
              key={`${app.name}-${app.url}`}
              href={app.url}
              target="_blank"
              rel="noreferrer"
              className="app-link-card p-3.5 flex items-start justify-between gap-3 no-underline"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-[var(--ink-primary)]">{app.name}</span>
                  {app.tag && <StatusBadge tone="neutral">{app.tag}</StatusBadge>}
                </div>
                {app.description && (
                  <p className="text-xs text-[var(--ink-secondary)] mt-1">{app.description}</p>
                )}
                <p className="text-xs font-mono-num text-[var(--sage-ink)] mt-1.5 truncate">
                  {app.url}
                </p>
              </div>
              <ExternalLink
                size={15}
                strokeWidth={1.75}
                className="text-[var(--ink-secondary)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>
      )}
    </Panel>
  );
}
