import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Eraser,
  ExternalLink,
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

type Tab = "domains" | "config";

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
  const [dnsCheck, setDnsCheck] = useState<DnsResult | null>(null);
  const [checkingDns, setCheckingDns] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [copiedCfg, setCopiedCfg] = useState(false);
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
      const [st, rts, tgts, cf, lg] = await Promise.all([
        api<ProxyStatus>("/status"),
        api<ProxyRoute[]>("/routes"),
        api<DiscoveredTarget[]>("/targets"),
        api<{ content: string }>("/caddyfile"),
        api<{ logs: string }>(`/logs?${qs}`),
      ]);
      setStatus(st);
      setRoutes(rts);
      setTargets(tgts);
      setCaddyfile(cf.content);
      setLogs(lg.logs || (sinceVal ? "No new log output since cleared." : "No log output yet."));
    } catch (err) {
      notify((err as Error).message || "Failed to connect to proxy-manager daemon.", true);
    } finally {
      setLoading(false);
    }
  }, [logsSince, notify]);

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

  async function handleDeleteRoute(r: ProxyRoute) {
    try {
      await api(`/routes/${encodeURIComponent(r.id)}`, { method: "DELETE" });
      notify(`Removed ${r.domain}.`);
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message, true);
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

  const isRunning = status?.caddy_status === "running";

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
                        onClick={() => void handleDeleteRoute(r)}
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
