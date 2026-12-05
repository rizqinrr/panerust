import { useEffect, useState } from "react";
import {
  Blocks,
  Check,
  Copy,
  Download,
  ExternalLink,
  Power,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import type {
  PluginCatalogItem,
  PluginCatalogResponse,
  PluginInfo,
  PluginsListResponse,
} from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, Modal, Panel, StateView, StatusBadge } from "../../components/ui";

interface PluginsViewProps {
  data: PluginsListResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenPlugin: (pluginId: string) => void;
}

const CATALOG_URL = "https://raw.githubusercontent.com/rizqinrr/panerust/main/plugins-catalog.json";

export function PluginsView({
  data,
  loading,
  error,
  onRefresh,
  onOpenPlugin,
}: PluginsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<"installed" | "catalog">("installed");
  const [catalog, setCatalog] = useState<PluginCatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [toggleTarget, setToggleTarget] = useState<PluginInfo | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<PluginInfo | null>(null);
  const [installTarget, setInstallTarget] = useState<PluginCatalogItem | null>(null);
  const [manualModalItem, setManualModalItem] = useState<{
    title: string;
    installCmd: string;
    uninstallCmd: string;
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const loadCatalog = async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch(CATALOG_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as PluginCatalogResponse;
      setCatalog(Array.isArray(json.plugins) ? json.plugins : []);
    } catch {
      setCatalogError(
        "Gagal memuat katalog plugin dari GitHub. Pastikan browser terhubung internet.",
      );
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const copyCommand = async (cmd: string) => {
    const ok = await copyToClipboard(cmd);
    if (ok) {
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    }
  };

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

  const executeInstall = async () => {
    if (!installTarget || busy) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await apiRequest("/api/plugins/install", {
        method: "POST",
        body: JSON.stringify({
          id: installTarget.id,
          download_url: installTarget.download_url,
          sha256: installTarget.sha256,
        }),
      });
      setActionMsg({
        kind: "success",
        text: `Plugin "${installTarget.name}" v${installTarget.version} berhasil dipasang dan siap dipakai.`,
      });
      setInstallTarget(null);
      setActiveSubTab("installed");
      onRefresh();
    } catch (err) {
      setActionMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Gagal memasang plugin dari katalog.",
      });
      setInstallTarget(null);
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
  const installedIds = new Set(plugins.map((p) => p.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab("installed")}
            className={`btn btn-sm ${
              activeSubTab === "installed" ? "btn-primary" : "btn-secondary"
            }`}
          >
            <span>Terpasang ({plugins.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("catalog")}
            className={`btn btn-sm ${
              activeSubTab === "catalog" ? "btn-primary" : "btn-secondary"
            }`}
          >
            <span>Katalog Resmi ({catalog.length})</span>
          </button>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onRefresh();
            void loadCatalog();
          }}
        >
          <RefreshCw
            size={14}
            strokeWidth={1.75}
            className={catalogLoading ? "animate-spin" : ""}
            aria-hidden="true"
          />
          <span>Pindai Ulang</span>
        </Button>
      </div>

      {actionMsg && <AlertBanner tone={actionMsg.kind}>{actionMsg.text}</AlertBanner>}

      {activeSubTab === "installed" ? (
        plugins.length === 0 ? (
          <Panel
            title="Belum ada plugin opsional terpasang"
            subtitle={`Direktori plugin: ${data?.plugins_dir ?? "./plugins"}`}
            actions={
              <Button variant="primary" size="sm" onClick={() => setActiveSubTab("catalog")}>
                <Download size={14} aria-hidden="true" />
                <span>Lihat Katalog</span>
              </Button>
            }
          >
            <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
              <p className="text-sm text-[var(--ink-primary)]">
                PaneRust Core berjalan bersih tanpa beban plugin tambahan (
                <strong>0 MB overhead</strong>). Buka tab <strong>Katalog Resmi</strong> untuk
                pasang plugin 1-klik atau salin paket secara manual ke{" "}
                <code className="font-mono-num">{data?.plugins_dir ?? "./plugins"}</code>.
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
                      <Blocks
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--sage-ink)] shrink-0"
                        aria-hidden="true"
                      />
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
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setManualModalItem({
                          title: plugin.name,
                          installCmd: `curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/examples/plugins/${plugin.id}.tar.gz | tar -xz -C ${data?.plugins_dir ?? "/opt/panerust/plugins"}`,
                          uninstallCmd: `rm -rf ${data?.plugins_dir ?? "/opt/panerust/plugins"}/${plugin.id}`,
                        })
                      }
                    >
                      <Terminal size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>Manual</span>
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
        )
      ) : (
        <div className="space-y-3">
          {catalogError && <AlertBanner tone="error">{catalogError}</AlertBanner>}

          {catalogLoading && catalog.length === 0 ? (
            <StateView kind="loading" title="Memuat katalog plugin resmi..." />
          ) : (
            catalog.map((item) => {
              const isInstalled = installedIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className="p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                          {item.name}
                        </h3>
                        <StatusBadge tone="neutral">v{item.version}</StatusBadge>
                        <StatusBadge tone="sage">{item.category}</StatusBadge>
                        {isInstalled && <StatusBadge tone="sage">Terpasang</StatusBadge>}
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                        {item.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {item.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="px-2 py-0.5 text-xs font-mono-num bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px] text-[var(--ink-secondary)]"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setManualModalItem({
                            title: item.name,
                            installCmd: item.manual_install_cmd,
                            uninstallCmd: item.manual_uninstall_cmd,
                          })
                        }
                      >
                        <Terminal size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Cara Manual</span>
                      </Button>
                      {!isInstalled && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setInstallTarget(item)}
                        >
                          <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>Instal 1-Klik</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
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
        open={installTarget !== null}
        title={`Instal plugin "${installTarget?.name ?? ""}" v${installTarget?.version ?? ""}?`}
        description={
          installTarget
            ? `Paket akan diunduh dari GitHub resmi dan diverifikasi SHA256. Risiko & izin: ${installTarget.risk_note}`
            : ""
        }
        confirmLabel="Ya, Instal Plugin"
        busy={busy}
        onConfirm={() => void executeInstall()}
        onClose={() => setInstallTarget(null)}
      />

      <ConfirmModal
        open={uninstallTarget !== null}
        title={`Uninstall plugin "${uninstallTarget?.name ?? ""}"?`}
        description={`Peringatan risiko: seluruh folder "${uninstallTarget?.id ?? ""}" beserta konfigurasi lokal di dalamnya akan dihapus permanen. Core PaneRust (.env, settings.json, apps.json) dan data backup tetap aman.`}
        confirmLabel="Ya, Uninstall Plugin"
        danger
        busy={busy}
        onConfirm={() => void executeUninstall()}
        onClose={() => setUninstallTarget(null)}
      />

      <Modal
        open={manualModalItem !== null}
        title={`Perintah Terminal: ${manualModalItem?.title ?? ""}`}
        titleId="plugin-manual-modal-title"
        onClose={() => setManualModalItem(null)}
      >
        {manualModalItem && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[var(--amber-soft)] border border-[#E4CFA3] rounded-[4px] flex items-start gap-2 text-[var(--amber-ink)]">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Setelah menjalankan perintah instal/uninstall manual di server, klik tombol{" "}
                <strong>Pindai Ulang</strong> di halaman ini.
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)]">Instal Manual:</p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num overflow-x-auto">
                <code className="whitespace-nowrap">{manualModalItem.installCmd}</code>
                <button
                  type="button"
                  onClick={() => void copyCommand(manualModalItem.installCmd)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] text-xs font-medium shrink-0 cursor-pointer border transition-all active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7CC494] ${
                    copiedCmd === manualModalItem.installCmd
                      ? "bg-[#3D6348] border-[#6EA47E] text-white"
                      : "bg-[#243B2B] border-[#3D6348] text-[#EEF1EB] hover:bg-[#31513B]"
                  }`}
                >
                  {copiedCmd === manualModalItem.installCmd ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{copiedCmd === manualModalItem.installCmd ? "Disalin!" : "Salin"}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--rust-ink)]">Uninstall Manual:</p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num overflow-x-auto">
                <code className="whitespace-nowrap">{manualModalItem.uninstallCmd}</code>
                <button
                  type="button"
                  onClick={() => void copyCommand(manualModalItem.uninstallCmd)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] text-xs font-medium shrink-0 cursor-pointer border transition-all active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7CC494] ${
                    copiedCmd === manualModalItem.uninstallCmd
                      ? "bg-[#3D6348] border-[#6EA47E] text-white"
                      : "bg-[#243B2B] border-[#3D6348] text-[#EEF1EB] hover:bg-[#31513B]"
                  }`}
                >
                  {copiedCmd === manualModalItem.uninstallCmd ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{copiedCmd === manualModalItem.uninstallCmd ? "Disalin!" : "Salin"}</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setManualModalItem(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
