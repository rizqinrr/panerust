import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  siAdminer,
  siCaddy,
  siGithub,
  siImmich,
  siMariadb,
  siMysql,
  siN8n,
  siNextcloud,
  siNginx,
  siNodedotjs,
  siPhp,
  siPhpmyadmin,
  siPostgresql,
  siPython,
  siRedis,
  siUptimekuma,
  siWordpress,
  type SimpleIcon,
} from "simple-icons";
import { api, copyToClipboard } from "./api";
import type { AppTemplate, DeployJob, InstalledInstance, PortCheckResult } from "./types";

type Tab = "catalog" | "installed";

const CATEGORIES = ["All", "Runtimes", "Databases", "Admin Tools", "Apps"] as const;

function randomSecret(len = 20): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

const BRAND_ICONS: Record<string, SimpleIcon> = {
  php: siPhp,
  nodejs: siNodedotjs,
  python: siPython,
  nginx: siNginx,
  caddy: siCaddy,
  postgres: siPostgresql,
  mysql: siMysql,
  mariadb: siMariadb,
  redis: siRedis,
  phpmyadmin: siPhpmyadmin,
  adminer: siAdminer,
  "uptime-kuma": siUptimekuma,
  n8n: siN8n,
  wordpress: siWordpress,
  nextcloud: siNextcloud,
  immich: siImmich,
};

function TemplateLogo({ id }: { id: string }) {
  const icon = BRAND_ICONS[id];
  if (!icon) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-[var(--accent-sage)] text-white font-mono-num text-[11px] font-bold shrink-0"
      >
        APP
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      title={icon.title}
      style={{ backgroundColor: `#${icon.hex}18`, borderColor: `#${icon.hex}44` }}
      className="inline-flex items-center justify-center w-9 h-9 rounded-[4px] border shrink-0"
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill={`#${icon.hex}`}
        role="img"
        aria-label={icon.title}
      >
        <path d={icon.path} />
      </svg>
    </span>
  );
}

function CopyIconBtn({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={copied ? "Copied" : label}
      aria-label={copied ? "Copied" : label}
      onClick={() => {
        void copyToClipboard(value).then((ok) => {
          if (ok) {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }
        });
      }}
      className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
    >
      {copied ? (
        <Check size={13} className="text-[var(--accent-sage)]" />
      ) : (
        <Copy size={13} />
      )}
    </button>
  );
}

function resolveConnectionText(inst: InstalledInstance): string {
  const host = window.location.hostname || "127.0.0.1";
  let out = inst.connection_hint
    .replaceAll("<HOST>", host)
    .replaceAll("<PORT>", String(inst.host_port));
  for (const [k, v] of Object.entries(inst.env)) {
    out = out.replaceAll(`\${${k}}`, v);
  }
  return out;
}

export function App() {
  const [tab, setTab] = useState<Tab>("catalog");
  const [templates, setTemplates] = useState<AppTemplate[]>([]);
  const [instances, setInstances] = useState<InstalledInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [daemonOffline, setDaemonOffline] = useState<string | null>(null);

  const [category, setCategory] = useState<string>("All");
  const [search, setSearch] = useState("");

  // Deploy modal state
  const [selectedTpl, setSelectedTpl] = useState<AppTemplate | null>(null);
  const [instName, setInstName] = useState("");
  const [instTag, setInstTag] = useState("");
  const [instPort, setInstPort] = useState<number>(8080);
  const [portCheck, setPortCheck] = useState<PortCheckResult | null>(null);
  const [checkingPort, setCheckingPort] = useState(false);
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [showAdvancedEnv, setShowAdvancedEnv] = useState(false);
  const [composePreview, setComposePreview] = useState<string | null>(null);
  const [deploying, setDeploying] = useState(false);
  const [deployJob, setDeployJob] = useState<DeployJob | null>(null);
  const [deployErr, setDeployErr] = useState<string | null>(null);
  const deployLogRef = useRef<HTMLPreElement | null>(null);

  // Installed actions state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [logsModal, setLogsModal] = useState<{ id: string; text: string; since?: string } | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<InstalledInstance | null>(null);
  const [removeVolumes, setRemoveVolumes] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [tpls, insts] = await Promise.all([
        api<AppTemplate[]>("/templates"),
        api<InstalledInstance[]>("/instances"),
      ]);
      setTemplates(tpls);
      setInstances(insts);
      setDaemonOffline(null);
    } catch (err) {
      setDaemonOffline((err as Error).message || "Unable to reach app-templates daemon.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const checkPort = useCallback(async (port: number) => {
    if (!port || port < 1 || port > 65535) {
      setPortCheck(null);
      return;
    }
    setCheckingPort(true);
    try {
      const res = await api<PortCheckResult>(`/ports/check?port=${port}`);
      setPortCheck(res);
    } catch {
      setPortCheck(null);
    } finally {
      setCheckingPort(false);
    }
  }, []);

  const openDeployModal = (tpl: AppTemplate) => {
    setSelectedTpl(tpl);
    setInstName(`${tpl.id}-${instances.filter((i) => i.template_id === tpl.id).length + 1}`);
    setInstTag(tpl.default_tag);
    setInstPort(tpl.suggested_port);
    setPortCheck({
      requested: tpl.suggested_port,
      available: true,
      suggested: tpl.suggested_port,
    });
    const initialEnv: Record<string, string> = {};
    for (const f of tpl.env_fields) {
      initialEnv[f.key] = f.secret ? randomSecret(20) : f.default_value;
    }
    setEnvValues(initialEnv);
    setRevealedSecrets({});
    setShowAdvancedEnv(false);
    setComposePreview(null);
    setDeployJob(null);
    setDeployErr(null);
  };

  useEffect(() => {
    if (!selectedTpl) return;
    const t = window.setTimeout(() => {
      void checkPort(instPort);
    }, 240);
    return () => window.clearTimeout(t);
  }, [instPort, selectedTpl, checkPort]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (category !== "All" && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.image.toLowerCase().includes(q)
      );
    });
  }, [templates, category, search]);

  async function handlePreviewCompose() {
    if (!selectedTpl) return;
    try {
      const res = await api<{ yaml: string }>("/instances/preview", {
        method: "POST",
        body: JSON.stringify({
          template_id: selectedTpl.id,
          name: instName || selectedTpl.id,
          tag: instTag,
          host_port: instPort,
          env: envValues,
        }),
      });
      setComposePreview(res.yaml);
    } catch (err) {
      notify((err as Error).message, true);
    }
  }

  useEffect(() => {
    if (!deployJob || deployJob.status !== "running") return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await api<DeployJob>(`/jobs/${encodeURIComponent(deployJob.id)}`);
        setDeployJob(latest);
        if (latest.status === "succeeded") {
          setDeploying(false);
          await loadAll(true);
          notify(
            `Deployed ${latest.instance?.template_name ?? selectedTpl?.name ?? latest.slug} (${latest.slug}).`,
          );
        } else if (latest.status === "failed") {
          setDeploying(false);
          setDeployErr(latest.error || "Deployment failed.");
        }
      } catch {
        // Keep polling on transient network hiccup
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [deployJob, loadAll, notify, selectedTpl]);

  useEffect(() => {
    if (deployLogRef.current) {
      deployLogRef.current.scrollTop = deployLogRef.current.scrollHeight;
    }
  }, [deployJob?.lines.length]);

  async function handleDeploy(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTpl) return;
    setDeploying(true);
    setDeployErr(null);
    try {
      const started = await api<{ job_id: string; slug: string }>("/instances/deploy", {
        method: "POST",
        body: JSON.stringify({
          template_id: selectedTpl.id,
          name: instName.trim(),
          tag: instTag,
          host_port: instPort,
          env: envValues,
        }),
      });
      setDeployJob({
        id: started.job_id,
        slug: started.slug,
        status: "running",
        lines: [`Starting deployment for ${started.slug}...`],
        error: null,
        instance: null,
      });
    } catch (err) {
      setDeploying(false);
      setDeployErr((err as Error).message || "Deployment failed.");
    }
  }

  async function runInstanceAction(id: string, action: "start" | "stop" | "restart") {
    setBusyId(id);
    try {
      await api(`/instances/${encodeURIComponent(id)}/${action}`, { method: "POST" });
      await loadAll(true);
      notify(`Instance ${id}: ${action} completed.`);
    } catch (err) {
      notify((err as Error).message || `Failed to ${action} instance.`, true);
    } finally {
      setBusyId(null);
    }
  }

  async function openLogs(id: string, since?: string) {
    setBusyId(id);
    try {
      const qs = new URLSearchParams({ tail: "150" });
      if (since) qs.set("since", since);
      const res = await api<{ logs: string }>(`/instances/${encodeURIComponent(id)}/logs?${qs}`);
      setLogsModal({
        id,
        since,
        text: res.logs || (since ? "No new log output since cleared." : "No log output yet."),
      });
    } catch (err) {
      notify((err as Error).message || "Failed to fetch logs.", true);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(
        `/instances/${encodeURIComponent(deleteTarget.id)}?remove_volumes=${removeVolumes}`,
        { method: "DELETE" },
      );
      notify(`Removed ${deleteTarget.id}.`);
      setDeleteTarget(null);
      setRemoveVolumes(false);
      await loadAll(true);
    } catch (err) {
      notify((err as Error).message || "Failed to remove instance.", true);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-3 sm:p-4 space-y-3">
      {/* Compact Navigation Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <nav className="flex items-center gap-1" aria-label="App Templates navigation">
          <button
            type="button"
            onClick={() => setTab("catalog")}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer transition-colors ${
              tab === "catalog"
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Boxes size={13} />
            <span>Catalog ({templates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("installed")}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer transition-colors ${
              tab === "installed"
                ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Layers size={13} />
            <span>Installed ({instances.length})</span>
          </button>
        </nav>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <RefreshCw size={13} />
          <span>Refresh</span>
        </button>
      </div>

      {daemonOffline && (
        <div
          role="alert"
          className="p-3 bg-[var(--accent-rust-soft)] border border-[var(--accent-rust-border)] rounded-[4px] text-xs text-[var(--accent-rust)]"
        >
          <strong>Daemon Offline:</strong> {daemonOffline}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-2.5"
            >
              <span className="block h-4 w-32 rounded-[2px] skeleton-shimmer" />
              <span className="block h-3 w-full rounded-[2px] skeleton-shimmer" />
              <span className="block h-8 w-24 rounded-[2px] skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : tab === "catalog" ? (
        <div className="space-y-3">
          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-8 px-2.5 rounded-[2px] text-xs font-medium border cursor-pointer transition-colors ${
                    category === cat
                      ? "bg-[var(--accent-sage)] border-[var(--accent-sage-ink)] text-white"
                      : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)]"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search templates..."
                className="w-full h-8 pl-8 pr-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-sage)]"
              />
            </div>
          </div>

          {/* Template Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <TemplateLogo id={tpl.id} />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)] m-0 truncate">
                          {tpl.name}
                        </h3>
                        <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] m-0 mt-0.5 truncate">
                          {tpl.image}:{tpl.default_tag}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {tpl.repo_url && (
                        <a
                          href={tpl.repo_url}
                          target="_blank"
                          rel="noreferrer"
                          title={`GitHub: ${tpl.name}`}
                          aria-label={`Open ${tpl.name} on GitHub`}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                            <path d={siGithub.path} />
                          </svg>
                        </a>
                      )}
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10.5px] font-medium text-[var(--ink-secondary)]">
                        {tpl.category}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed m-0">
                    {tpl.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <span
                    className={`text-[11px] font-mono-num ${
                      tpl.default_port_available
                        ? "text-[var(--accent-sage-ink)]"
                        : "text-[var(--accent-amber)]"
                    }`}
                  >
                    {tpl.default_port_available
                      ? `Port :${tpl.default_port} free`
                      : `:${tpl.default_port} busy -> :${tpl.suggested_port}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => openDeployModal(tpl)}
                    className="h-8 px-3 rounded-[2px] bg-[var(--accent-sage)] border border-[var(--accent-sage-ink)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer"
                  >
                    Configure &amp; Deploy
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : instances.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[var(--ink-primary)] m-0">
            No deployed templates yet
          </p>
          <p className="text-xs text-[var(--ink-secondary)] m-0">
            Pick a runtime, database, or self-hosted app from the Catalog tab to deploy it in one click.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setTab("catalog")}
              className="h-8 px-3 rounded-[2px] bg-[var(--accent-sage)] border border-[var(--accent-sage-ink)] text-white text-xs font-semibold cursor-pointer"
            >
              Browse Catalog
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {instances.map((inst) => {
            const connStr = resolveConnectionText(inst);
            const isWeb = connStr.startsWith("http://");
            const isBusy = busyId === inst.id;
            return (
              <div
                key={inst.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        inst.status === "running"
                          ? "bg-[var(--accent-sage)]"
                          : "bg-[var(--accent-amber)]"
                      }`}
                    />
                    <strong className="text-sm font-semibold text-[var(--ink-primary)]">
                      {inst.id}
                    </strong>
                    <span className="text-xs text-[var(--ink-secondary)]">
                      {inst.template_name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono-num text-[var(--ink-secondary)]">
                      {inst.image}:{inst.tag}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--accent-sage-soft)] border border-[var(--accent-sage-border)] text-[11px] font-mono-num text-[var(--accent-sage-ink)]">
                      :{inst.host_port} -&gt; {inst.container_port}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isWeb && inst.status === "running" && (
                      <a
                        href={connStr}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-border)] bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)] text-xs font-semibold no-underline hover:opacity-90"
                      >
                        <ExternalLink size={12} />
                        <span>Open</span>
                      </a>
                    )}
                    {inst.status === "running" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runInstanceAction(inst.id, "stop")}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                      >
                        <Square size={12} />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runInstanceAction(inst.id, "start")}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                      >
                        <Play size={12} />
                        <span>Start</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInstanceAction(inst.id, "restart")}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                    >
                      <RotateCw size={12} />
                      <span>Restart</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void openLogs(inst.id)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                    >
                      <FileText size={12} />
                      <span>Logs</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRemoveVolumes(false);
                        setDeleteTarget(inst);
                      }}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-xs font-medium text-[var(--accent-rust)] cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                {/* Connection & Workspace Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                    <div className="min-w-0">
                      <span className="text-[10.5px] uppercase tracking-wider text-[var(--ink-secondary)] block">
                        Endpoint / Connection
                      </span>
                      <code className="font-mono-num text-xs text-[var(--ink-primary)] break-all">
                        {connStr}
                      </code>
                    </div>
                    <CopyIconBtn value={connStr} label="Copy connection info" />
                  </div>

                  {inst.workspace_dir ? (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <FolderOpen size={14} className="text-[var(--ink-secondary)] shrink-0" />
                        <div className="min-w-0">
                          <span className="text-[10.5px] uppercase tracking-wider text-[var(--ink-secondary)] block">
                            Mounted Workspace
                          </span>
                          <code className="font-mono-num text-xs text-[var(--ink-primary)] break-all">
                            {inst.workspace_dir}
                          </code>
                        </div>
                      </div>
                      <CopyIconBtn value={inst.workspace_dir} label="Copy workspace path" />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="min-w-0">
                        <span className="text-[10.5px] uppercase tracking-wider text-[var(--ink-secondary)] block">
                          Compose Directory
                        </span>
                        <code className="font-mono-num text-xs text-[var(--ink-primary)] break-all">
                          {inst.stack_dir}
                        </code>
                      </div>
                      <CopyIconBtn value={inst.stack_dir} label="Copy stack directory" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deploy Modal */}
      {selectedTpl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Deploy ${selectedTpl.name}`}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
                  Deploy {selectedTpl.name}
                </h2>
                <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] m-0">
                  {selectedTpl.image}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close deploy modal"
                onClick={() => setSelectedTpl(null)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <form onSubmit={(e) => void handleDeploy(e)} className="p-4 space-y-3 overflow-y-auto">
              {deployErr && (
                <div className="p-2.5 rounded-[2px] bg-[var(--accent-rust-soft)] border border-[var(--accent-rust-border)] text-xs text-[var(--accent-rust)]">
                  {deployErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[var(--ink-primary)]">
                    Instance Name
                  </span>
                  <input
                    required
                    value={instName}
                    onChange={(e) => setInstName(e.target.value)}
                    placeholder="my-app"
                    className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[var(--ink-primary)]">
                    Image Version (Tag)
                  </span>
                  <select
                    value={instTag}
                    onChange={(e) => setInstTag(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                  >
                    {selectedTpl.tag_options.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="host-port-input" className="text-xs font-medium text-[var(--ink-primary)]">
                    Host Port (maps to container :{selectedTpl.container_port})
                  </label>
                  {checkingPort ? (
                    <span className="text-[11px] text-[var(--ink-secondary)]">Checking...</span>
                  ) : portCheck ? (
                    portCheck.available ? (
                      <span className="text-[11px] font-medium text-[var(--accent-sage-ink)]">
                        Port :{portCheck.requested} available
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setInstPort(portCheck.suggested)}
                        className="text-[11px] font-medium text-[var(--accent-amber)] underline bg-transparent border-0 cursor-pointer p-0"
                      >
                        :{portCheck.requested} in use — switch to :{portCheck.suggested}
                      </button>
                    )
                  ) : null}
                </div>
                <input
                  id="host-port-input"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  value={instPort}
                  onChange={(e) => setInstPort(Number(e.target.value))}
                  className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
                />
              </div>

              {selectedTpl.env_fields.length > 0 && (
                <div className="border border-[var(--border-subtle)] rounded-[2px] bg-[var(--bg-canvas)]">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedEnv((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-[var(--ink-primary)] bg-transparent border-0 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {showAdvancedEnv ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <span>Environment &amp; Database Credentials</span>
                    </span>
                    <span className="text-[10.5px] font-mono-num text-[var(--accent-sage-ink)]">
                      Auto-filled ({selectedTpl.env_fields.length})
                    </span>
                  </button>
                  {showAdvancedEnv && (
                    <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[var(--border-subtle)]">
                      {selectedTpl.env_fields.map((field) => {
                        const isRevealed = Boolean(revealedSecrets[field.key]);
                        return (
                          <div key={field.key} className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-[var(--ink-primary)]">
                                {field.label}{" "}
                                <code className="text-[10.5px] font-mono-num text-[var(--ink-secondary)]">
                                  ({field.key})
                                </code>
                              </span>
                              {field.secret && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEnvValues((prev) => ({
                                      ...prev,
                                      [field.key]: randomSecret(20),
                                    }))
                                  }
                                  className="text-[11px] text-[var(--accent-sage)] bg-transparent border-0 cursor-pointer p-0 underline"
                                >
                                  Regenerate
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type={field.secret && !isRevealed ? "password" : "text"}
                                required={field.required}
                                value={envValues[field.key] ?? ""}
                                onChange={(e) =>
                                  setEnvValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                                }
                                className="flex-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                              />
                              {field.secret && (
                                <button
                                  type="button"
                                  aria-label={isRevealed ? "Hide value" : "Show value"}
                                  onClick={() =>
                                    setRevealedSecrets((prev) => ({
                                      ...prev,
                                      [field.key]: !isRevealed,
                                    }))
                                  }
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
                                >
                                  {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                              )}
                              <CopyIconBtn
                                value={envValues[field.key] ?? ""}
                                label={`Copy ${field.key}`}
                              />
                            </div>
                            <p className="text-[11px] text-[var(--ink-secondary)] m-0">
                              {field.help}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {selectedTpl.has_workspace && (
                <p className="p-2.5 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px] text-[var(--ink-secondary)] m-0">
                  A starter project folder will be mounted to{" "}
                  <code className="font-mono-num">{selectedTpl.workspace_mount_hint}</code> so you
                  can upload or edit files directly from PaneRust Files.
                </p>
              )}

              {composePreview && (
                <pre className="p-2.5 rounded-[2px] bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num overflow-x-auto m-0">
                  {composePreview}
                </pre>
              )}

              {deployJob && (
                <div className="border border-[var(--border-strong)] rounded-[2px] overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#121813] text-[#EEF1EB] flex items-center justify-between text-[11px] font-mono-num">
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal size={12} />
                      <span>Deploy Terminal ({deployJob.status})</span>
                    </span>
                    {deployJob.status === "running" && (
                      <Loader2 size={12} className="animate-spin text-[var(--accent-sage)]" />
                    )}
                  </div>
                  <pre
                    ref={deployLogRef}
                    className="p-2.5 bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num max-h-52 overflow-auto m-0 whitespace-pre-wrap"
                  >
                    {deployJob.lines.join("\n")}
                  </pre>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() =>
                    composePreview ? setComposePreview(null) : void handlePreviewCompose()
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Code2 size={13} />
                  <span>{composePreview ? "Hide YAML" : "Preview Compose"}</span>
                </button>

                <div className="flex items-center gap-2">
                  {deployJob?.status === "succeeded" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTpl(null);
                        setDeployJob(null);
                        setTab("installed");
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Check size={13} />
                      <span>Go to Installed</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedTpl(null)}
                        className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={deploying}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {deploying && <Loader2 size={13} className="animate-spin" />}
                        <span>{deploying ? "Deploying..." : "Deploy Stack"}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {logsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Logs for ${logsModal.id}`}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <strong className="text-xs font-semibold font-mono-num">
                Logs: {logsModal.id}
              </strong>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void openLogs(logsModal.id, logsModal.since)}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--ink-primary)] cursor-pointer"
                >
                  <RefreshCw size={12} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openLogs(logsModal.id, new Date().toISOString())}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--ink-primary)] cursor-pointer"
                >
                  <Eraser size={12} />
                  <span>Clear</span>
                </button>
                {logsModal.since && (
                  <button
                    type="button"
                    onClick={() => void openLogs(logsModal.id)}
                    className="inline-flex items-center gap-1 h-7 px-2 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--ink-secondary)] cursor-pointer"
                  >
                    <span>Show all</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close logs"
                  onClick={() => setLogsModal(null)}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            <pre className="p-3 bg-[#182019] text-[#EEF1EB] text-[11px] font-mono-num overflow-auto flex-1 m-0 whitespace-pre-wrap">
              {logsModal.text}
            </pre>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Remove ${deleteTarget.id}`}
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] w-full max-w-md p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
              Remove stack "{deleteTarget.id}"?
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] m-0 leading-relaxed">
              This stops and removes the Docker container(s) and deletes{" "}
              <code className="font-mono-num">{deleteTarget.stack_dir}</code>.
            </p>
            <label className="flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={removeVolumes}
                onChange={(e) => setRemoveVolumes(e.target.checked)}
              />
              <span>Also delete Docker named volumes (database data will be lost)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-rust)] bg-[var(--accent-rust)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                <span>{deleting ? "Removing..." : "Remove Stack"}</span>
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
