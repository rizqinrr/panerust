import { useState } from "react";
import { Blocks, ExternalLink, Power, RefreshCw, Trash2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { PluginInfo, PluginsListResponse } from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, Panel, StateView, StatusBadge } from "../../components/ui";

interface PluginsViewProps {
  data: PluginsListResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenPlugin: (pluginId: string) => void;
}

export function PluginsView({
  data,
  loading,
  error,
  onRefresh,
  onOpenPlugin,
}: PluginsViewProps) {
  const [toggleTarget, setToggleTarget] = useState<PluginInfo | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<PluginInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const executeToggle = async () => {
    if (!toggleTarget || busy) return;
    setBusy(true);
    setActionMsg(null);
    const nextEnabled = !toggleTarget.enabled;
    try {
      await apiRequest(`/api/plugins/${encodeURIComponent(toggleTarget.id)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      setActionMsg({
        kind: "success",
        text: `Plugin "${toggleTarget.name}" berhasil ${nextEnabled ? "diaktifkan" : "dinonaktifkan"}.`,
      });
      setToggleTarget(null);
      onRefresh();
    } catch (err) {
      setActionMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Gagal mengubah status plugin.",
      });
      setToggleTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const executeUninstall = async () => {
    if (!uninstallTarget || busy) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await apiRequest(`/api/plugins/${encodeURIComponent(uninstallTarget.id)}`, {
        method: "DELETE",
      });
      setActionMsg({
        kind: "success",
        text: `Plugin "${uninstallTarget.name}" berhasil dihapus dari folder plugins.`,
      });
      setUninstallTarget(null);
      onRefresh();
    } catch (err) {
      setActionMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Gagal menghapus plugin.",
      });
      setUninstallTarget(null);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <StateView
        kind="loading"
        title="Memindai paket plugin..."
        description="Membaca manifest.json di direktori plugin opsional."
      />
    );
  }

  if (error && !data) {
    return (
      <StateView
        kind="error"
        title="Gagal memuat daftar plugin"
        description={error}
        actionLabel="Coba Lagi"
        onAction={onRefresh}
      />
    );
  }

  const plugins = data?.plugins ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">
            Plugin Host (Opt-In)
          </h2>
          <StatusBadge tone="sage">
            <span className="font-mono-num">{plugins.length} terpasang</span>
          </StatusBadge>
        </div>

        <Button variant="secondary" size="sm" onClick={onRefresh}>
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Pindai Ulang</span>
        </Button>
      </div>

      {actionMsg && <AlertBanner tone={actionMsg.kind}>{actionMsg.text}</AlertBanner>}

      {plugins.length === 0 ? (
        <Panel
          title="Belum ada plugin opsional terpasang"
          subtitle={`Direktori plugin: ${data?.plugins_dir ?? "./plugins"}`}
        >
          <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
            <p className="text-sm text-[var(--ink-primary)]">
              PaneRust Core berjalan bersih tanpa beban plugin tambahan (<strong>0 MB overhead</strong>).
              Paket tambahan seperti Alerts, Compose Stacks, atau Git Deployer dipasang terpisah
              hanya saat kamu membutuhkannya.
            </p>
            <div className="p-3 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num overflow-x-auto">
              <p className="m-0"># Contoh mencoba plugin demo opsional secara terpisah:</p>
              <p className="m-0 mt-1">
                mkdir -p plugins &amp;&amp; cp -r examples/plugins/alerts-demo plugins/alerts-demo
              </p>
            </div>
            <p className="m-0">
              Setelah folder paket disalin ke <code className="font-mono-num">{data?.plugins_dir ?? "./plugins"}</code>, klik{" "}
              <strong>Pindai Ulang</strong> (tanpa perlu restart PaneRust). Lihat spesifikasi lengkap
              di <code className="font-mono-num">PLUGINS.md</code>.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="space-y-3">
          {plugins.map((plugin) => (
            <article
              key={plugin.id}
              className="p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col gap-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Blocks size={15} strokeWidth={1.75} className="text-[var(--sage-ink)] shrink-0" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {plugin.name}
                    </h3>
                    <StatusBadge tone="neutral">v{plugin.version}</StatusBadge>
                    {!plugin.enabled ? (
                      <StatusBadge tone="neutral">Nonaktif</StatusBadge>
                    ) : plugin.reachable ? (
                      <StatusBadge tone="sage">Aktif &amp; Terhubung</StatusBadge>
                    ) : (
                      <StatusBadge tone="amber">Aktif (Daemon Mati)</StatusBadge>
                    )}
                  </div>
                  {plugin.description && (
                    <p className="text-xs text-[var(--ink-secondary)]">{plugin.description}</p>
                  )}
                  <p className="text-xs font-mono-num text-[var(--ink-secondary)]">
                    id: {plugin.id} · transport: {plugin.transport_summary}
                    {plugin.author ? ` · oleh ${plugin.author}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {plugin.enabled && plugin.has_ui && (
                    <Button variant="primary" size="sm" onClick={() => onOpenPlugin(plugin.id)}>
                      <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>Buka Plugin</span>
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setToggleTarget(plugin)}
                  >
                    <Power size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{plugin.enabled ? "Nonaktifkan" : "Aktifkan"}</span>
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setUninstallTarget(plugin)}
                  >
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>Uninstall</span>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={toggleTarget !== null}
        title={
          toggleTarget?.enabled
            ? `Nonaktifkan plugin "${toggleTarget.name}"?`
            : `Aktifkan plugin "${toggleTarget?.name ?? ""}"?`
        }
        description={
          toggleTarget?.enabled
            ? "Endpoint proxy dan menu UI plugin ini akan disembunyikan. File plugin tetap ada di folder plugins/."
            : "Menu plugin dan endpoint proxy-nya akan aktif kembali di PaneRust."
        }
        confirmLabel={toggleTarget?.enabled ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
        danger={toggleTarget?.enabled}
        busy={busy}
        onConfirm={() => void executeToggle()}
        onClose={() => setToggleTarget(null)}
      />

      <ConfirmModal
        open={uninstallTarget !== null}
        title={`Uninstall plugin "${uninstallTarget?.name ?? ""}"?`}
        description={`Folder plugin "${uninstallTarget?.id ?? ""}" akan dihapus permanen dari direktori plugins/. Konfigurasi PaneRust Core (.env, settings.json, apps.json) dan data backup tidak terpengaruh.`}
        confirmLabel="Ya, Uninstall Plugin"
        danger
        busy={busy}
        onConfirm={() => void executeUninstall()}
        onClose={() => setUninstallTarget(null)}
      />
    </div>
  );
}
