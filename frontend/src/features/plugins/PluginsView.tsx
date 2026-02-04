import { useEffect, useState } from "react";
import {
  ArrowUpCircle,
  Blocks,
  Download,
  ExternalLink,
  Power,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { isNewerVersion } from "../../lib/updates";
import type {
  PluginCatalogItem,
  PluginCatalogResponse,
  PluginInfo,
  PluginsListResponse,
} from "../../lib/types";
import {
  AlertBanner,
  Button,
  CardsSkeleton,
  ConfirmModal,
  CopyButton,
  GithubIcon,
  Modal,
  Panel,
  pushToast,
  StateView,
  StatusBadge,
} from "../../components/ui";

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
  const [installTarget, setInstallTarget] = useState<{
    item: PluginCatalogItem;
    upgrade: boolean;
  } | null>(null);
  const [installSteps, setInstallSteps] = useState<string[]>([]);
  const [manualModalItem, setManualModalItem] = useState<{
    title: string;
    installCmd: string;
    uninstallCmd: string;
  } | null>(null);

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
        "Failed to load the plugin catalog from GitHub. Make sure your browser has internet access.",
      );
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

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
        text: `Plugin "${toggleTarget.name}" has been ${nextEnabled ? "enabled" : "disabled"}.`,
      });
      setToggleTarget(null);
      onRefresh();
    } catch (err) {
      setActionMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to update plugin state.",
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
    const { item, upgrade } = installTarget;
    setInstallSteps([
      `> ${upgrade ? "Updating" : "Installing"} ${item.name} v${item.version}...`,
      `[1/4] Downloading ${item.download_url.split("/").pop() ?? item.id}...`,
    ]);
    const t1 = window.setTimeout(() => {
      setInstallSteps((prev) => [...prev, `[2/4] Verifying SHA-256 checksum...`]);
    }, 650);
    const t2 = window.setTimeout(() => {
      setInstallSteps((prev) => [...prev, `[3/4] Extracting package & starting daemon...`]);
    }, 1500);

    try {
      await apiRequest("/api/plugins/install", {
        method: "POST",
        body: JSON.stringify({
          id: item.id,
          download_url: item.download_url,
          sha256: item.sha256,
          upgrade,
        }),
      });
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setInstallSteps((prev) => [...prev, `[4/4] Done.`]);
      const okText = upgrade
        ? `Plugin "${item.name}" updated to v${item.version}. Your configuration data is preserved.`
        : `Plugin "${item.name}" v${item.version} installed and ready to use.`;
      setActionMsg({ kind: "success", text: okText });
      pushToast("success", okText);
      setInstallTarget(null);
      setInstallSteps([]);
      setActiveSubTab("installed");
      onRefresh();
    } catch (err) {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      const errText = err instanceof ApiError ? err.message : "Failed to install plugin from catalog.";
      setActionMsg({ kind: "error", text: errText });
      pushToast("error", errText);
      setInstallTarget(null);
      setInstallSteps([]);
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
        text: `Plugin "${uninstallTarget.name}" removed from plugins directory.`,
      });
      setUninstallTarget(null);
      onRefresh();
    } catch (err) {
      setActionMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to uninstall plugin.",
      });
      setUninstallTarget(null);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <CardsSkeleton count={3} />;
  }

  if (error && !data) {
    return (
      <StateView
        kind="error"
        title="Failed to load plugins"
        description={error}
        actionLabel="Try Again"
        onAction={onRefresh}
      />
    );
  }

  const plugins = data?.plugins ?? [];
  const installedIds = new Set(plugins.map((p) => p.id));
  const catalogById = new Map(catalog.map((c) => [c.id, c]));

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
            <span>Installed ({plugins.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("catalog")}
            className={`btn btn-sm ${
              activeSubTab === "catalog" ? "btn-primary" : "btn-secondary"
            }`}
          >
            <span>Official Catalog ({catalog.length})</span>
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
          <span>Rescan</span>
        </Button>
      </div>

      {actionMsg && <AlertBanner tone={actionMsg.kind}>{actionMsg.text}</AlertBanner>}

      {activeSubTab === "installed" ? (
        plugins.length === 0 ? (
          <Panel
            title="No optional plugins installed"
            subtitle={`Plugins directory: ${data?.plugins_dir ?? "./plugins"}`}
            actions={
              <Button variant="primary" size="sm" onClick={() => setActiveSubTab("catalog")}>
                <Download size={14} aria-hidden="true" />
                <span>Browse Catalog</span>
              </Button>
            }
          >
            <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
              <p className="text-sm text-[var(--ink-primary)]">
                PaneRust Core runs clean with zero plugin overhead (
                <strong>0 MB overhead</strong>). Open the <strong>Official Catalog</strong> tab for
                1-click installs, or unpack packages manually into{" "}
                <code className="font-mono-num">{data?.plugins_dir ?? "./plugins"}</code>.
              </p>
            </div>
          </Panel>
        ) : (
          <div className="space-y-3">
            {plugins.map((plugin) => {
              const catItem = catalogById.get(plugin.id);
              const hasUpdate = Boolean(catItem && isNewerVersion(catItem.version, plugin.version));
              return (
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
                      {hasUpdate && catItem && (
                        <StatusBadge tone="amber">Update v{catItem.version}</StatusBadge>
                      )}
                      {!plugin.enabled ? (
                        <StatusBadge tone="neutral">Disabled</StatusBadge>
                      ) : plugin.reachable ? (
                        <StatusBadge tone="sage">Active &amp; Connected</StatusBadge>
                      ) : (
                        <StatusBadge tone="amber">Active (Daemon Offline)</StatusBadge>
                      )}
                    </div>
                    {plugin.description && (
                      <p className="text-xs text-[var(--ink-secondary)]">{plugin.description}</p>
                    )}
                    <p className="text-xs font-mono-num text-[var(--ink-secondary)]">
                      id: {plugin.id} · transport: {plugin.transport_summary}
                      {plugin.author ? ` · by ${plugin.author}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasUpdate && catItem && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setInstallTarget({ item: catItem, upgrade: true })}
                      >
                        <ArrowUpCircle size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Update v{catItem.version}</span>
                      </Button>
                    )}
                    {plugin.enabled && plugin.has_ui && (
                      <Button variant="primary" size="sm" onClick={() => onOpenPlugin(plugin.id)}>
                        <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Open Plugin</span>
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setToggleTarget(plugin)}
                    >
                      <Power size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>{plugin.enabled ? "Disable" : "Enable"}</span>
                    </Button>
                    <a
                      href={
                        catItem?.repo_url ??
                        `https://github.com/rizqinrr/panerust/tree/main/examples/plugins/${plugin.id}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      title={`GitHub: ${plugin.name}`}
                      aria-label={`Open ${plugin.name} on GitHub`}
                      className="btn-secondary w-8 h-8 inline-flex items-center justify-center p-0"
                    >
                      <GithubIcon size={15} />
                    </a>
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
            );
            })}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {catalogError && <AlertBanner tone="error">{catalogError}</AlertBanner>}

          {catalogLoading && catalog.length === 0 ? (
            <CardsSkeleton count={4} />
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
                        {isInstalled && <StatusBadge tone="sage">Installed</StatusBadge>}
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
                      <a
                        href={
                          item.repo_url ??
                          `https://github.com/rizqinrr/panerust/tree/main/examples/plugins/${item.id}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        title={`GitHub: ${item.name}`}
                        aria-label={`Open ${item.name} on GitHub`}
                        className="btn-secondary w-8 h-8 inline-flex items-center justify-center p-0"
                      >
                        <GithubIcon size={15} />
                      </a>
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
                        <span>Manual CLI</span>
                      </Button>
                      {!isInstalled && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setInstallTarget({ item, upgrade: false })}
                        >
                          <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>1-Click Install</span>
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
            ? `Disable plugin "${toggleTarget.name}"?`
            : `Enable plugin "${toggleTarget?.name ?? ""}"?`
        }
        description={
          toggleTarget?.enabled
            ? "This plugin's proxy endpoints and UI menu will be hidden. Its files remain in the plugins/ directory."
            : "This plugin's menu and proxy endpoints will be re-enabled in PaneRust."
        }
        confirmLabel={toggleTarget?.enabled ? "Disable Plugin" : "Enable Plugin"}
        danger={toggleTarget?.enabled}
        busy={busy}
        onConfirm={() => void executeToggle()}
        onClose={() => setToggleTarget(null)}
      />

      <ConfirmModal
        open={installTarget !== null}
        title={
          installTarget?.upgrade
            ? `Update plugin "${installTarget.item.name}" to v${installTarget.item.version}?`
            : `Install plugin "${installTarget?.item.name ?? ""}" v${installTarget?.item.version ?? ""}?`
        }
        description={
          installTarget
            ? installTarget.upgrade
              ? "The new package will be downloaded from the official GitHub release, SHA256-verified, and unpacked without deleting your configuration data."
              : `Package will be downloaded from the official GitHub release and SHA256-verified. Permissions & risk note: ${installTarget.item.risk_note}`
            : ""
        }
        confirmLabel={installTarget?.upgrade ? "Update Plugin" : "Install Plugin"}
        busy={busy}
        onConfirm={() => void executeInstall()}
        onClose={() => {
          if (!busy) {
            setInstallTarget(null);
            setInstallSteps([]);
          }
        }}
      >
        {installSteps.length > 0 && (
          <pre className="p-2.5 rounded-[2px] bg-[#182019] text-[#EEF1EB] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap">
            {installSteps.join("\n")}
          </pre>
        )}
      </ConfirmModal>

      <ConfirmModal
        open={uninstallTarget !== null}
        title={`Uninstall plugin "${uninstallTarget?.name ?? ""}"?`}
        description={`Warning: the entire "${uninstallTarget?.id ?? ""}" folder and its local config will be permanently removed. PaneRust core files (.env, settings.json, apps.json) and backups remain safe.`}
        confirmLabel="Uninstall Plugin"
        danger
        busy={busy}
        onConfirm={() => void executeUninstall()}
        onClose={() => setUninstallTarget(null)}
      />

      <Modal
        open={manualModalItem !== null}
        title={`Terminal Commands: ${manualModalItem?.title ?? ""}`}
        titleId="plugin-manual-modal-title"
        onClose={() => setManualModalItem(null)}
      >
        {manualModalItem && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[var(--amber-soft)] border border-[var(--amber-border)] rounded-[4px] flex items-start gap-2 text-[var(--amber-ink)]">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                After running manual install or uninstall commands on the server, click{" "}
                <strong>Rescan</strong> on this page.
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)]">Manual Install:</p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num overflow-x-auto">
                <code className="whitespace-nowrap">{manualModalItem.installCmd}</code>
                <CopyButton value={manualModalItem.installCmd} label="Copy install command" />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--rust-ink)]">Manual Uninstall:</p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num overflow-x-auto">
                <code className="whitespace-nowrap">{manualModalItem.uninstallCmd}</code>
                <CopyButton value={manualModalItem.uninstallCmd} label="Copy uninstall command" />
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setManualModalItem(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
