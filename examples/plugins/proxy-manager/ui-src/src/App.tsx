import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { api, copyToClipboard } from "./api";

interface ProxyRoute {
  id: string;
  domain: string;
  target: string;
  label: string;
  https: boolean;
  websocket: boolean;
  enabled: boolean;
  redirect_www?: boolean;
  created_at: number;
}

interface ProxyStatus {
  caddy_status: string;
  total_routes: number;
  enabled_routes: number;
}

interface DiscoveredTarget {
  label: string;
  target: string;
  source: string;
}

interface DnsResult {
  domain: string;
  resolved: boolean;
  ips: string[];
  server_ip?: string | null;
  status?: "match" | "cloudflare" | "mismatch" | "unresolvable" | "unknown_host_ip";
  message?: string;
}

interface TunnelStatus {
  status: string;
  has_token: boolean;
  masked_token: string | null;
}

type Tab = "domains" | "tunnel" | "config";

export function App() {
  const [tab, setTab] = useState<Tab>("domains");
  const [status, setStatus] = useState<ProxyStatus | null>(null);
  const [routes, setRoutes] = useState<ProxyRoute[]>([]);
  const [targets, setTargets] = useState<DiscoveredTarget[]>([]);
  const [caddyfile, setCaddyfile] = useState("");
  const [logs, setLogs] = useState("");
  const [logsSince, setLogsSince] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [target, setTarget] = useState("127.0.0.1:8086");
  const [label, setLabel] = useState("");
  const [httpsEnabled, setHttpsEnabled] = useState(true);
  const [wsEnabled, setWsEnabled] = useState(true);
  const [routeEnabled, setRouteEnabled] = useState(true);
  const [redirectWww, setRedirectWww] = useState(false);
  const [dnsCheck, setDnsCheck] = useState<DnsResult | null>(null);
  const [checkingDns, setCheckingDns] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProxyRoute | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [copiedCfg, setCopiedCfg] = useState(false);
  const [tunnelStatus, setTunnelStatus] = useState<TunnelStatus | null>(null);
  const [tunnelTokenInput, setTunnelTokenInput] = useState("");
  const [showTunnelToken, setShowTunnelToken] = useState(false);
  const [savingTunnel, setSavingTunnel] = useState(false);
  const [tunnelLogs, setTunnelLogs] = useState("");
  const [tunnelLogsSince, setTunnelLogsSince] = useState<string | undefined>(undefined);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  const loadAll = useCallback(async (silent = false, sinceOverride?: string) => {
    if (!silent) setLoading(true);
    try {
      const sinceVal = sinceOverride !== undefined ? sinceOverride : logsSince;
      const qs = new URLSearchParams({ tail: "150" });
      if (sinceVal) qs.set("since", sinceVal);
      const [st, rts, tgts, cf, lg, tst, tlg] = await Promise.all([
        api<ProxyStatus>("/status"),
        api<ProxyRoute[]>("/routes"),
        api<DiscoveredTarget[]>("/targets"),
        api<{ content: string }>("/caddyfile"),
        api<{ logs: string }>(`/logs?${qs}`),
        api<TunnelStatus>("/tunnel/status"),
        api<{ logs: string }>(
          `/tunnel/logs?${new URLSearchParams({
            tail: "150",
            ...(tunnelLogsSince ? { since: tunnelLogsSince } : {}),
          })}`,
        ),
      ]);
      setStatus(st);
      setRoutes(rts);
      setTargets(tgts);
      setCaddyfile(cf.content);
      setLogs(lg.logs || (sinceVal ? "No new log output since cleared." : "No log output yet."));
      setTunnelStatus(tst);
      setTunnelLogs(
        tlg.logs || (tunnelLogsSince ? "No new log output since cleared." : "No log output yet."),
      );
    } catch (err) {
      notify((err as Error).message || "Failed to connect to proxy-manager daemon.", true);
    } finally {
      setLoading(false);
    }
  }, [logsSince, tunnelLogsSince, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openAddModal() {
    setEditingId(null);
    setDomain("");
    setTarget(targets[0]?.target ?? "127.0.0.1:8086");
    setLabel("");
    setHttpsEnabled(true);
    setWsEnabled(true);
    setRouteEnabled(true);
    setRedirectWww(false);
    setDnsCheck(null);
    setFormErr(null);
    setModalOpen(true);
  }

  function openEditModal(r: ProxyRoute) {
    setEditingId(r.id);
    setDomain(r.domain);
    setTarget(r.target);
    setLabel(r.label);
    setHttpsEnabled(r.https);
    setWsEnabled(r.websocket);
    setRouteEnabled(r.enabled);
    setRedirectWww(Boolean(r.redirect_www));
    setDnsCheck(null);
    setFormErr(null);
    setModalOpen(true);
  }

  async function handleCheckDns() {
    if (!domain.trim()) return;
    setCheckingDns(true);
    setDnsCheck(null);
    try {
      const res = await api<DnsResult>(`/dns/check?domain=${encodeURIComponent(domain.trim())}`);
      setDnsCheck(res);
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setCheckingDns(false);
    }
  }

  async function handleSaveRoute(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormErr(null);
    const payload = {
      domain: domain.trim(),
      target: target.trim(),
      label: label.trim(),
      https: httpsEnabled,
      websocket: wsEnabled,
      enabled: routeEnabled,
      redirect_www: redirectWww,
    };
    try {
      if (editingId) {
        await api(`/routes/${encodeURIComponent(editingId)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify(`Updated domain ${payload.domain}.`);
      } else {
        await api("/routes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify(`Added domain ${payload.domain}.`);
      }
      setModalOpen(false);
      await loadAll(true);
    } catch (err) {
      setFormErr((err as Error).message || "Failed to save domain route.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteRoute() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/routes/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      notify(`Removed ${deleteTarget.domain}.`);
      setDeleteTarget(null);
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setDeleting(false);
    }
  }

  async function handleCaddyAction(action: "start" | "stop" | "restart" | "reload") {
    setBusyAction(true);
    try {
      await api(`/caddy/${action}`, { method: "POST" });
      notify(`Caddy ${action} completed.`);
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveTunnelToken(e: React.FormEvent) {
    e.preventDefault();
    if (!tunnelTokenInput.trim()) return;
    setSavingTunnel(true);
    try {
      await api("/tunnel/token", {
        method: "POST",
        body: JSON.stringify({ token: tunnelTokenInput.trim() }),
      });
      setTunnelTokenInput("");
      notify("Cloudflare Tunnel token saved and container started.");
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setSavingTunnel(false);
    }
  }

  async function handleTunnelAction(action: "start" | "stop" | "restart") {
    setBusyAction(true);
    try {
      await api(`/tunnel/${action}`, { method: "POST" });
      notify(`Cloudflare Tunnel ${action} completed.`);
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setBusyAction(false);
    }
  }

  const isRunning = status?.caddy_status === "running";
  const isTunnelRunning = tunnelStatus?.status === "running";

  return (
    <div className="min-h-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-3 sm:p-4 space-y-3">
      {/* Top Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <nav className="flex items-center gap-1" aria-label="Proxy Manager navigation">
          <button
            type="button"
            onClick={() => setTab("domains")}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer ${
              tab === "domains"
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <Globe size={13} />
            <span>Domains ({routes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("tunnel")}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer ${
              tab === "tunnel"
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <Cloud size={13} />
            <span>Cloudflare Tunnel</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("config")}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer ${
              tab === "config"
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <FileCode2 size={13} />
            <span>Caddyfile &amp; Logs</span>
          </button>
        </nav>

        <div className="flex items-center gap-1.5">
          <span
            className={`px-2 py-0.5 rounded-[2px] border text-[11px] font-mono-num ${
              isRunning
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-[var(--accent-amber-soft)] border-[var(--accent-amber-border)] text-[var(--accent-amber)]"
            }`}
          >
            Caddy: {status?.caddy_status ?? "loading"}
          </span>
          {!isRunning ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleCaddyAction("start")}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Play size={12} />
              <span>Start Caddy</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCaddyAction("reload")}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer disabled:opacity-60"
              >
                <RotateCw size={12} />
                <span>Reload</span>
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCaddyAction("stop")}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer disabled:opacity-60"
              >
                <Square size={12} />
                <span>Stop</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus size={13} />
            <span>Add Domain</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-6 text-center text-xs text-[var(--ink-secondary)]">
          Loading Proxy Manager...
        </div>
      ) : tab === "domains" ? (
        <div className="space-y-3">
          {!isRunning && (
            <div className="bg-[var(--accent-amber-soft)] border border-[var(--accent-amber-border)] text-[var(--accent-amber)] rounded-[4px] px-3.5 py-2.5 text-xs">
              Caddy reverse proxy is not running yet. Add your domain(s) below, make sure ports{" "}
              <code className="font-mono-num">80</code> and <code className="font-mono-num">443</code>{" "}
              are open in your cloud firewall, then click <strong>Start Caddy</strong> to issue SSL certificates automatically.
            </div>
          )}

          {routes.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--ink-primary)] m-0">
                No custom domains configured yet
              </p>
              <p className="text-xs text-[var(--ink-secondary)] m-0">
                Point a domain A record to your VPS IP, then bind it to WordPress, Nextcloud, Immich, or PaneRust itself with automatic HTTPS.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {routes.map((r) => {
                const url = `${r.https ? "https" : "http"}://${r.domain}`;
                return (
                  <div
                    key={r.id}
                    className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm font-semibold text-[var(--ink-primary)] hover:underline inline-flex items-center gap-1"
                        >
                          <span>{r.domain}</span>
                          <ExternalLink size={12} />
                        </a>
                        {r.https && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[var(--accent-sage-soft)] border border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)] text-[10.5px] font-medium">
                            <ShieldCheck size={11} />
                            <span>Auto HTTPS</span>
                          </span>
                        )}
                        {!r.enabled && (
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] text-[10.5px]">
                            Disabled
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--ink-secondary)] font-mono-num">
                        → {r.target} {r.label ? `(${r.label})` : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] text-xs font-medium cursor-pointer"
                      >
                        <Trash2 size={12} />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === "tunnel" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Tunnel Control Card */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
                    Cloudflare Tunnel (cloudflared)
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] m-0 mt-0.5">
                    Expose local PaneRust &amp; Docker apps via Cloudflare Zero Trust without opening ports 80/443.
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-[2px] border text-[11px] font-mono-num ${
                    isTunnelRunning
                      ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                      : "bg-[var(--accent-amber-soft)] border-[var(--accent-amber-border)] text-[var(--accent-amber)]"
                  }`}
                >
                  Tunnel: {tunnelStatus?.status ?? "not_created"}
                </span>
              </div>

              {tunnelStatus?.has_token && (
                <div className="px-3 py-2 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono-num text-[var(--ink-secondary)]">
                    Saved token: {tunnelStatus.masked_token}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!isTunnelRunning ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleTunnelAction("start")}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Play size={12} />
                        <span>Start</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleTunnelAction("restart")}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          <RotateCw size={12} />
                          <span>Restart</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleTunnelAction("stop")}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer disabled:opacity-60"
                        >
                          <Square size={12} />
                          <span>Stop</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleSaveTunnelToken(e)} className="space-y-2">
                <label className="text-xs font-medium text-[var(--ink-primary)] block">
                  {tunnelStatus?.has_token ? "Update Tunnel Token" : "Cloudflare Tunnel Token"}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type={showTunnelToken ? "text" : "password"}
                    required
                    placeholder="Paste token or full cloudflared --token command..."
                    value={tunnelTokenInput}
                    onChange={(e) => setTunnelTokenInput(e.target.value)}
                    className="flex-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    aria-label={showTunnelToken ? "Hide token" : "Show token"}
                    onClick={() => setShowTunnelToken((v) => !v)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
                  >
                    {showTunnelToken ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="submit"
                    disabled={savingTunnel}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingTunnel && <Loader2 size={12} className="animate-spin" />}
                    <span>{savingTunnel ? "Starting..." : "Save & Run"}</span>
                  </button>
                </div>
              </form>

              {/* Discovered Local Service URLs for quick copy */}
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <p className="text-xs font-medium text-[var(--ink-primary)] m-0">
                  Local Service URLs (paste into Cloudflare Public Hostname):
                </p>
                <div className="space-y-1">
                  {targets.map((t) => {
                    const httpUrl = `http://${t.target}`;
                    return (
                      <div
                        key={t.target}
                        className="px-2.5 py-1.5 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-medium text-[var(--ink-primary)]">{t.label}</span>{" "}
                          <code className="font-mono-num text-[var(--ink-secondary)]">{httpUrl}</code>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void copyToClipboard(httpUrl).then((ok) => {
                              if (ok) {
                                setCopiedTarget(httpUrl);
                                window.setTimeout(() => setCopiedTarget(null), 1600);
                              }
                            });
                          }}
                          className="inline-flex items-center gap-1 h-6 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          {copiedTarget === httpUrl ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedTarget === httpUrl ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Step-by-step Tutorial Card */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
                How to Connect Your Domain via Cloudflare Tunnel
              </h3>
              <ol className="text-xs text-[var(--ink-secondary)] space-y-2.5 pl-4 m-0 leading-relaxed">
                <li>
                  <strong className="text-[var(--ink-primary)]">Create a Tunnel:</strong> Open{" "}
                  <a
                    href="https://one.dash.cloudflare.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--accent-sage-ink)] underline"
                  >
                    Cloudflare Zero Trust
                  </a>{" "}
                  &rarr; <strong>Networks</strong> &rarr; <strong>Tunnels</strong> &rarr;{" "}
                  <strong>Create a tunnel</strong> &rarr; choose <strong>Cloudflared</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink-primary)]">Copy the Token:</strong> In the
                  install step, choose <strong>Docker</strong>, copy the command (or just the long
                  token after <code className="font-mono-num">--token</code>), paste it on the
                  left, and click <strong>Save &amp; Run</strong>. Wait until Tunnel status shows{" "}
                  <code className="font-mono-num">running</code>.
                </li>
                <li>
                  <strong className="text-[var(--ink-primary)]">Add Domain / Public Hostname:</strong>{" "}
                  In the same Cloudflare Tunnel page, open the{" "}
                  <strong>Public Hostname</strong> tab &rarr; <strong>Add a public hostname</strong>:
                  <ul className="mt-1 space-y-1 pl-4 list-disc">
                    <li>
                      <strong>Subdomain / Domain:</strong> e.g.{" "}
                      <code className="font-mono-num">panel.yourdomain.com</code> or{" "}
                      <code className="font-mono-num">wp.yourdomain.com</code>
                    </li>
                    <li>
                      <strong>Service Type:</strong> <code className="font-mono-num">HTTP</code>
                    </li>
                    <li>
                      <strong>URL:</strong> paste from the list on the left (e.g.{" "}
                      <code className="font-mono-num">127.0.0.1:1111</code> for PaneRust or{" "}
                      <code className="font-mono-num">127.0.0.1:8086</code> for WordPress).
                    </li>
                  </ul>
                </li>
                <li>
                  <strong className="text-[var(--ink-primary)]">Done:</strong> Cloudflare
                  automatically creates the DNS record and HTTPS certificate. You can add as many
                  domains/subdomains as you want using that single tunnel.
                </li>
              </ol>
            </div>
          </div>

          {/* Tunnel Logs */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden flex flex-col">
            <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <strong className="text-xs font-semibold">Cloudflare Tunnel Logs</strong>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadAll(true)}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
                >
                  <RefreshCw size={12} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date().toISOString();
                    setTunnelLogsSince(now);
                    void loadAll(true);
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
                >
                  <Eraser size={12} />
                  <span>Clear</span>
                </button>
                {tunnelLogsSince && (
                  <button
                    type="button"
                    onClick={() => {
                      setTunnelLogsSince(undefined);
                      void loadAll(true);
                    }}
                    className="h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] text-[var(--ink-secondary)] cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </div>
            </div>
            <pre className="p-3 bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num overflow-auto max-h-[320px] m-0 whitespace-pre-wrap">
              {tunnelLogs}
            </pre>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden flex flex-col">
            <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <strong className="text-xs font-semibold">Generated Caddyfile</strong>
              <button
                type="button"
                onClick={() => {
                  void copyToClipboard(caddyfile).then((ok) => {
                    if (ok) {
                      setCopiedCfg(true);
                      window.setTimeout(() => setCopiedCfg(false), 1600);
                    }
                  });
                }}
                className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
              >
                {copiedCfg ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedCfg ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="p-3 bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num overflow-auto max-h-[460px] m-0">
              {caddyfile}
            </pre>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden flex flex-col">
            <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <strong className="text-xs font-semibold">Caddy Proxy &amp; SSL Logs</strong>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadAll(true)}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
                >
                  <RefreshCw size={12} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date().toISOString();
                    setLogsSince(now);
                    void loadAll(true, now);
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
                >
                  <Eraser size={12} />
                  <span>Clear</span>
                </button>
                {logsSince && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogsSince(undefined);
                      void loadAll(true, "");
                    }}
                    className="h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] text-[var(--ink-secondary)] cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </div>
            </div>
            <pre className="p-3 bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num overflow-auto max-h-[460px] m-0 whitespace-pre-wrap">
              {logs}
            </pre>
          </div>
        </div>
      )}

      {/* Add/Edit Route Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configure Domain Route"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <strong className="text-sm font-semibold">
                {editingId ? "Edit Domain Route" : "Add Custom Domain"}
              </strong>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveRoute(e)} className="p-4 space-y-3">
              {formErr && (
                <div className="p-2.5 rounded-[2px] bg-[var(--accent-rust-soft)] border border-[var(--accent-rust-border)] text-[var(--accent-rust)] text-xs">
                  {formErr}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--ink-primary)] block">
                  Domain Name
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    required
                    placeholder="wp.example.com"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="flex-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    disabled={checkingDns || !domain.trim()}
                    onClick={() => void handleCheckDns()}
                    className="h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {checkingDns ? "Checking..." : "Check DNS"}
                  </button>
                </div>
                {dnsCheck && (
                  <div
                    className={`p-2 rounded-[2px] border text-[11px] space-y-1 ${
                      dnsCheck.status === "match"
                        ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                        : dnsCheck.status === "cloudflare" || dnsCheck.status === "unknown_host_ip"
                          ? "bg-[var(--accent-amber-soft)] border-[var(--accent-amber-border)] text-[var(--accent-amber)]"
                          : "bg-[var(--accent-rust-soft)] border-[var(--accent-rust-border)] text-[var(--accent-rust)]"
                    }`}
                  >
                    <p className="m-0 font-medium leading-snug">
                      {dnsCheck.message ??
                        (dnsCheck.resolved
                          ? `DNS resolves to: ${dnsCheck.ips.join(", ")}`
                          : "Domain has no DNS A/AAAA record resolving yet.")}
                    </p>
                    {dnsCheck.ips.length > 0 && (
                      <p className="m-0 font-mono-num text-[10.5px] opacity-85">
                        Resolved: {dnsCheck.ips.join(", ")}
                        {dnsCheck.server_ip ? ` · VPS IP: ${dnsCheck.server_ip}` : ""}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--ink-primary)] block">
                  Target Service (App / Port)
                </label>
                {targets.length > 0 && (
                  <select
                    value={targets.some((t) => t.target === target) ? target : ""}
                    onChange={(e) => {
                      const found = targets.find((t) => t.target === e.target.value);
                      if (found) {
                        setTarget(found.target);
                        if (!label) setLabel(found.label);
                      }
                    }}
                    className="w-full h-8 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs mb-1.5"
                  >
                    <option value="">-- Select discovered service or enter custom below --</option>
                    {targets.map((t) => (
                      <option key={t.target} value={t.target}>
                        {t.label} ({t.target})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  required
                  placeholder="127.0.0.1:8086"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--ink-primary)] block">
                  Label (optional)
                </label>
                <input
                  type="text"
                  placeholder="WordPress Production"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={httpsEnabled}
                    onChange={(e) => setHttpsEnabled(e.target.checked)}
                  />
                  <span>Auto HTTPS (Let&apos;s Encrypt)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wsEnabled}
                    onChange={(e) => setWsEnabled(e.target.checked)}
                  />
                  <span>WebSocket Support</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeEnabled}
                    onChange={(e) => setRouteEnabled(e.target.checked)}
                  />
                  <span>Enabled</span>
                </label>
                {!domain.trim().toLowerCase().startsWith("www.") && (
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={redirectWww}
                      onChange={(e) => setRedirectWww(e.target.checked)}
                    />
                    <span>
                      Redirect <code className="font-mono-num">www.</code> &rarr; root
                    </span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 size={13} className="animate-spin" />}
                  <span>{saving ? "Saving..." : "Save Domain"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Remove ${deleteTarget.domain}`}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] w-full max-w-md p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
              Remove domain &ldquo;{deleteTarget.domain}&rdquo;?
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] m-0 leading-relaxed">
              This will remove the reverse proxy route to{" "}
              <code className="font-mono-num">{deleteTarget.target}</code> and reload Caddy. The
              underlying app container will stay running.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDeleteRoute()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-rust)] bg-[var(--accent-rust)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                <span>{deleting ? "Removing..." : "Remove Domain"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-[4px] border text-xs font-medium shadow-sm ${
            toast.isError
              ? "bg-[var(--accent-rust-soft)] border-[var(--accent-rust-border)] text-[var(--accent-rust)]"
              : "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
