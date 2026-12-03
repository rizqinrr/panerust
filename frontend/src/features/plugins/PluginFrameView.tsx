import { ArrowLeft } from "lucide-react";
import type { PluginInfo } from "../../lib/types";
import { Button, StateView, StatusBadge } from "../../components/ui";

interface PluginFrameViewProps {
  plugin: PluginInfo | null;
  onBack: () => void;
}

export function PluginFrameView({ plugin, onBack }: PluginFrameViewProps) {
  if (!plugin) {
    return (
      <StateView
        kind="error"
        title="Plugin tidak ditemukan"
        description="Paket plugin mungkin sudah di-uninstall atau belum terpasang di direktori plugins/."
        actionLabel="Kembali ke Daftar Plugin"
        onAction={onBack}
      />
    );
  }

  if (!plugin.enabled) {
    return (
      <StateView
        kind="empty"
        title={`Plugin "${plugin.name}" sedang nonaktif`}
        description="Aktifkan kembali plugin ini di halaman Plugins untuk membuka antarmukanya."
        actionLabel="Buka Daftar Plugin"
        onAction={onBack}
      />
    );
  }

  if (!plugin.has_ui) {
    return (
      <StateView
        kind="empty"
        title={`Plugin "${plugin.name}" tidak memiliki halaman UI`}
        description={`Plugin ini hanya menyediakan endpoint API di /api/plugins/${plugin.id}/proxy/*.`}
        actionLabel="Kembali ke Daftar Plugin"
        onAction={onBack}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Semua Plugin</span>
          </Button>
          <span className="text-sm font-semibold text-[var(--ink-primary)]">{plugin.name}</span>
          <StatusBadge tone="neutral">v{plugin.version}</StatusBadge>
          <StatusBadge tone={plugin.reachable ? "sage" : "amber"}>
            {plugin.reachable ? "Terhubung" : "Daemon Mati"}
          </StatusBadge>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden">
        <iframe
          title={`Antarmuka plugin ${plugin.name}`}
          src={`/api/plugins/${encodeURIComponent(plugin.id)}/ui`}
          sandbox="allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation allow-popups allow-modals"
          width="100%"
          height="680"
          className="w-full min-h-[68dvh] border-0 block"
        />
      </div>
    </div>
  );
}
