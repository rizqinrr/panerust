import { useEffect, useState } from "react";
import {
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import type { ComposeService, GitProvider, Project, RepoItem, ServiceTab } from "../types";
import { api, formatDate } from "../api";
import { CopyButton, Modal, StatusBadge, StatusDot } from "../components/UiPrimitives";

interface ServiceWorkspaceViewProps {
  project: Project;
  service: ComposeService;
  providers: GitProvider[];
  onBackProjects: () => void;
  onBackProject: () => void;
  onGoProviders: () => void;
  onRefresh: (silent?: boolean) => Promise<void>;
  onConfirmAction: (opts: {
    title: string;
    message: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ServiceWorkspaceView({
  project,
  service,
  providers,
  onBackProjects,
  onBackProject,
  onGoProviders,
  onRefresh,
  onConfirmAction,
  onNotify,
}: ServiceWorkspaceViewProps) {
  const [tab, setTab] = useState<ServiceTab>("general");
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [branches, setBranches] = useState<string[]>([service.branch || "main"]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoReloadKey, setRepoReloadKey] = useState(0);

  const [providerId, setProviderId] = useState(service.provider_id);
  const [repoFullName, setRepoFullName] = useState(service.repo_full_name);
  const [repoUrl, setRepoUrl] = useState(service.repo_url);
  const [branch, setBranch] = useState(service.branch || "main");
  const [composePath, setComposePath] = useState(service.compose_path || "./docker-compose.yml");
  const [rawCompose, setRawCompose] = useState(service.raw_compose || "");
  const [triggerType, setTriggerType] = useState(service.trigger_type || "on-push");
  const [pollSecs, setPollSecs] = useState(service.poll_interval_secs || 120);
  const [savingGeneral, setSavingGeneral] = useState(false);

  const [envContent, setEnvContent] = useState(service.env_content || "");
  const [showEnv, setShowEnv] = useState(false);
  const [savingEnv, setSavingEnv] = useState(false);

  const [selectedDeployId, setSelectedDeployId] = useState<string | null>(null);
  const [previewContent, setPreviewContent] = useState<string | null>(null);

  useEffect(() => {
    setProviderId(service.provider_id);
    setRepoFullName(service.repo_full_name);
    setRepoUrl(service.repo_url);
    setBranch(service.branch || "main");
    setComposePath(service.compose_path || "./docker-compose.yml");
    setRawCompose(service.raw_compose || "");
    setTriggerType(service.trigger_type || "on-push");
    setPollSecs(service.poll_interval_secs || 120);
    setEnvContent(service.env_content || "");
  }, [service.id, service.provider_id, service.repo_full_name, service.repo_url, service.branch, service.compose_path, service.raw_compose, service.trigger_type, service.poll_interval_secs, service.env_content]);

  useEffect(() => {
    if (service.source_type !== "github" || !providerId) {
      setRepos([]);
      return;
    }
    let cancelled = false;
    setLoadingRepos(true);
    api<RepoItem[]>(`/providers/${encodeURIComponent(providerId)}/repos`)
      .then((list) => {
        if (!cancelled) setRepos(list);
      })
      .catch(() => {
        if (!cancelled) setRepos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRepos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [service.source_type, providerId, repoReloadKey]);

  useEffect(() => {
    if (service.source_type !== "github" || !providerId || !repoFullName) {
      setBranches([branch || "main"]);
      return;
    }
    let cancelled = false;
    api<string[]>(
      `/providers/${encodeURIComponent(providerId)}/branches?repo=${encodeURIComponent(repoFullName)}`,
    )
      .then((list) => {
        if (!cancelled && list.length > 0) setBranches(list);
      })
      .catch(() => {
        if (!cancelled) setBranches([branch || "main"]);
      });
    return () => {
      cancelled = true;
    };
  }, [service.source_type, providerId, repoFullName, branch]);

  useEffect(() => {
    if (tab !== "deployments") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void onRefresh(true);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [tab, onRefresh]);

  const svcPath = `/projects/${encodeURIComponent(project.id)}/services/${encodeURIComponent(service.id)}`;

  async function patchService(payload: Record<string, unknown>, successMsg?: string) {
    await api(svcPath, { method: "PATCH", body: JSON.stringify(payload) });
    await onRefresh(true);
    if (successMsg) onNotify(successMsg);
  }

  async function handleSaveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const payload: Record<string, unknown> = {
        trigger_type: triggerType,
        poll_interval_secs: Number(pollSecs) || 120,
      };
      if (service.source_type === "github") {
        const chosen = repos.find((r) => r.full_name === repoFullName);
        payload.provider_id = providerId;
        payload.repo_full_name = repoFullName;
        if (chosen) payload.repo_url = chosen.clone_url;
        payload.branch = branch;
        payload.compose_path = composePath;
      } else if (service.source_type === "git") {
        payload.repo_url = repoUrl;
        payload.branch = branch;
        payload.compose_path = composePath;
      } else {
        payload.raw_compose = rawCompose;
      }
      await patchService(payload, "Service configuration saved.");
    } catch (err) {
      onNotify((err as Error).message || "Failed to save configuration.", true);
    } finally {
      setSavingGeneral(false);
    }
  }

  async function handleSaveEnv() {
    setSavingEnv(true);
    try {
      await patchService({ env_content: envContent }, ".env file saved.");
    } catch (err) {
      onNotify((err as Error).message || "Failed to save .env.", true);
    } finally {
      setSavingEnv(false);
    }
  }

  function triggerAction(action: "deploy" | "rebuild" | "stop") {
    onConfirmAction({
      title: `Confirm ${action}`,
      message: `Run "${action}" for service "${service.name}"?`,
      danger: action === "stop",
      onConfirm: async () => {
        await api(`${svcPath}/action`, {
          method: "POST",
          body: JSON.stringify({ action }),
        });
        setTab("deployments");
        await onRefresh(true);
        onNotify(`Action "${action}" started.`);
        setTimeout(() => void onRefresh(true), 2500);
      },
    });
  }

  async function openPreviewCompose() {
    try {
      const res = await api<{ content: string }>(`${svcPath}/compose-preview`);
      setPreviewContent(res.content || "(Empty)");
    } catch (err) {
      onNotify((err as Error).message || "Failed to load compose preview.", true);
    }
  }

  const deployments = service.deployments || [];
  const activeDeploy =
    deployments.find((d) => d.id === selectedDeployId) || deployments[0] || null;

  const localHook = `http://127.0.0.1:9922/hook/${service.id}`;
  const workflowYaml = `name: Auto-Deploy ${service.name}

on:
  push:
    branches: ["${service.branch || "main"}"]

jobs:
  deploy:
    runs-on: self-hosted
    steps:
      - name: Trigger PaneRust Git Auto-Deploy
        run: |
          curl -fsS -X POST "${localHook}" \\
            -H "X-Deploy-Token: ${service.secret_token}"`;

  return (
    <div className="space-y-3">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
        <button
          type="button"
          onClick={onBackProjects}
          className="hover:text-[var(--ink-primary)] hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs font-medium text-[var(--ink-secondary)]"
        >
          Projects
        </button>
        <ChevronRight size={13} />
        <button
          type="button"
          onClick={onBackProject}
          className="hover:text-[var(--ink-primary)] hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs font-medium text-[var(--ink-secondary)]"
        >
          {project.name}
        </button>
        <ChevronRight size={13} />
        <span className="font-semibold text-[var(--ink-primary)]">{service.name}</span>
      </nav>

      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusDot status={service.status} />
              <h1 className="text-[15px] font-semibold text-[var(--ink-primary)] m-0">
                {service.name}
              </h1>
              <StatusBadge status={service.status} />
            </div>
            <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] mt-0.5 m-0">
              id: {service.id}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onConfirmAction({
                title: "Delete Service",
                message: `Delete service "${service.name}" from project "${project.name}"?`,
                danger: true,
                onConfirm: async () => {
                  await api(svcPath, { method: "DELETE" });
                  onBackProject();
                  await onRefresh(true);
                  onNotify(`Service "${service.name}" deleted.`);
                },
              })
            }
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] text-xs font-semibold hover:bg-[#f7dfd7] cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Delete Service</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-[var(--border-subtle)]">
          {(
            [
              ["general", "General"],
              ["env", "Environment"],
              ["deployments", `Deployments (${deployments.length})`],
              ["webhooks", "Webhooks & Runner"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`h-8 px-3 rounded-[2px] text-xs font-semibold cursor-pointer border transition-colors ${
                tab === key
                  ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                  : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {tab === "general" && (
        <div className="space-y-3">
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0">
                  Deploy Settings
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] m-0">
                  Deploy, rebuild, or stop the Compose stack for this service.
                </p>
              </div>
              <StatusBadge status="idle" label="Compose" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerAction("deploy")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer"
              >
                <Play size={13} />
                <span>Deploy</span>
              </button>
              <button
                type="button"
                onClick={() => triggerAction("rebuild")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Rebuild</span>
              </button>
              <button
                type="button"
                onClick={() => triggerAction("stop")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] text-xs font-semibold hover:bg-[#f7dfd7] cursor-pointer"
              >
                <Square size={13} />
                <span>Stop</span>
              </button>

              <label className="inline-flex items-center gap-2 ml-2 text-xs font-semibold text-[var(--ink-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={service.autodeploy}
                  onChange={async (e) => {
                    try {
                      await patchService(
                        { autodeploy: e.target.checked },
                        e.target.checked ? "Autodeploy enabled." : "Autodeploy disabled.",
                      );
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    }
                  }}
                  className="accent-[var(--accent-sage)] w-4 h-4 cursor-pointer"
                />
                <span>Autodeploy</span>
              </label>
            </div>
          </section>

          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0">
                  Provider &amp; Source
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] m-0">
                  Select a repository source or write a Docker Compose file directly.
                </p>
              </div>
              <button
                type="button"
                onClick={openPreviewCompose}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <FileCode2 size={13} />
                <span>Preview Compose</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              {(
                [
                  ["github", "GitHub"],
                  ["git", "Git URL"],
                  ["raw", "Raw Compose"],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => void patchService({ source_type: st })}
                  className={`h-8 px-3 rounded-[2px] text-xs font-semibold cursor-pointer border transition-colors ${
                    service.source_type === st
                      ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                      : "bg-transparent border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {service.source_type === "github" && providers.length === 0 && (
              <div className="p-3 mb-3 rounded-[4px] border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--accent-amber)] m-0">
                  No GitHub account connected yet. Connect an account first to browse your repositories.
                </p>
                <button
                  type="button"
                  onClick={onGoProviders}
                  className="h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
                >
                  Connect GitHub
                </button>
              </div>
            )}

            <form onSubmit={handleSaveGeneral} className="space-y-3">
              {service.source_type === "github" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      GitHub Account
                    </label>
                    <select
                      value={providerId}
                      onChange={(e) => {
                        setProviderId(e.target.value);
                        void patchService({ provider_id: e.target.value });
                      }}
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                    >
                      <option value="">-- Select GitHub Account --</option>
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} (@{p.account_login})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                        Repository {loadingRepos ? "(loading...)" : ""}
                      </label>
                      <div className="flex items-center gap-2">
                        {providerId && (
                          <button
                            type="button"
                            onClick={() => setRepoReloadKey((k) => k + 1)}
                            disabled={loadingRepos}
                            title="Reload repository list from GitHub"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw size={11} className={loadingRepos ? "animate-spin" : ""} />
                            <span>Refresh</span>
                          </button>
                        )}
                        {repoFullName && (
                          <a
                            href={`https://github.com/${repoFullName}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-sage-ink)] hover:underline"
                          >
                            <span>View Repo</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>
                    <select
                      value={repoFullName}
                      onChange={(e) => {
                        const val = e.target.value;
                        const chosen = repos.find((r) => r.full_name === val);
                        setRepoFullName(val);
                        if (chosen) {
                          setRepoUrl(chosen.clone_url);
                          setBranch(chosen.default_branch);
                        }
                        void patchService({
                          repo_full_name: val,
                          repo_url: chosen ? chosen.clone_url : "",
                          branch: chosen ? chosen.default_branch : branch,
                        });
                      }}
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                    >
                      <option value="">-- Select Repository --</option>
                      {repos.map((r) => (
                        <option key={r.full_name} value={r.full_name}>
                          {r.full_name}
                          {r.private ? " (Private)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      Branch
                    </label>
                    <select
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                    >
                      {branches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      Compose Path
                    </label>
                    <input
                      value={composePath}
                      onChange={(e) => setComposePath(e.target.value)}
                      placeholder="./docker-compose.yml"
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                    />
                  </div>
                </div>
              ) : service.source_type === "git" ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      Git Clone URL
                    </label>
                    <input
                      value={repoUrl}
                      onChange={(e) => setRepoUrl(e.target.value)}
                      placeholder="https://github.com/user/repo.git"
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      Branch
                    </label>
                    <input
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                      Compose Path
                    </label>
                    <input
                      value={composePath}
                      onChange={(e) => setComposePath(e.target.value)}
                      className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                    docker-compose.yml Content
                  </label>
                  <textarea
                    rows={10}
                    value={rawCompose}
                    onChange={(e) => setRawCompose(e.target.value)}
                    placeholder={"services:\n  app:\n    image: nginx:alpine"}
                    className="w-full p-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                    Trigger Type
                  </label>
                  <select
                    value={triggerType}
                    onChange={(e) => setTriggerType(e.target.value as ComposeService["trigger_type"])}
                    className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                  >
                    <option value="on-push">On Push (Self-Hosted Runner / Webhook)</option>
                    <option value="poll">Outbound Git Polling (No Runner Needed)</option>
                    <option value="manual">Manual Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                    Polling Interval (seconds, for Git Polling)
                  </label>
                  <input
                    type="number"
                    min={30}
                    value={pollSecs}
                    onChange={(e) => setPollSecs(Number(e.target.value))}
                    className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingGeneral}
                  className="h-8 px-4 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
                >
                  {savingGeneral ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {tab === "env" && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0">
                Environment Variables (.env)
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] m-0">
                Automatically written to <code>.env</code> before running <code>docker compose up</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowEnv((v) => !v)}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {showEnv ? <EyeOff size={13} /> : <Eye size={13} />}
              <span>{showEnv ? "Hide Values" : "Show Values"}</span>
            </button>
          </div>

          <textarea
            rows={10}
            value={envContent}
            onChange={(e) => setEnvContent(e.target.value)}
            style={showEnv ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
            placeholder={"PORT=3000\nNODE_ENV=production"}
            className="w-full p-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
          />

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingEnv}
              onClick={handleSaveEnv}
              className="h-8 px-4 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
            >
              {savingEnv ? "Saving..." : "Save Environment"}
            </button>
          </div>
        </section>
      )}

      {tab === "deployments" && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0">
              Deployment History (Last 10)
            </h2>
            <button
              type="button"
              onClick={() => void onRefresh(true)}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <RefreshCw size={12} />
              <span>Refresh</span>
            </button>
          </div>

          {deployments.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)] m-0">
              No deployments recorded for this service yet.
            </p>
          ) : (
            <div className="space-y-2">
              {deployments.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDeployId(d.id)}
                  className={`w-full text-left flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-[4px] border cursor-pointer transition-colors ${
                    activeDeploy?.id === d.id
                      ? "border-[var(--accent-sage)] bg-[var(--accent-sage-soft)]/40"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <StatusBadge status={d.status} />
                    <strong className="text-xs text-[var(--ink-primary)]">{d.action}</strong>
                    <StatusBadge status="idle" label={d.trigger} />
                  </div>
                  <span className="text-[11px] font-mono-num text-[var(--ink-secondary)]">
                    {formatDate(d.started_at)} · {d.duration_secs}s
                  </span>
                </button>
              ))}
            </div>
          )}

          {activeDeploy && (
            <pre className="bg-[#161b17] text-[#e5ebe6] p-3 rounded-[4px] text-[11.5px] font-mono-num overflow-x-auto max-h-[360px] m-0 whitespace-pre-wrap">
              {activeDeploy.log || "(Empty log)"}
            </pre>
          )}
        </section>
      )}

      {tab === "webhooks" && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0">
              Hybrid Self-Hosted Runner &amp; Local Webhook
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0">
              Call this local URL from a GitHub Actions Self-Hosted Runner on your server (outbound to GitHub, no public IP required) or via a Reverse Proxy.
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Local Webhook URL
            </label>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={localHook}
                className="h-8 flex-1 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono-num"
              />
              <CopyButton text={localHook} title="Copy Local Webhook URL" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Secret Token (X-Deploy-Token / GitHub Webhook Secret)
            </label>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={service.secret_token}
                className="h-8 flex-1 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono-num"
              />
              <CopyButton text={service.secret_token} title="Copy Secret Token" />
              <button
                type="button"
                onClick={() =>
                  onConfirmAction({
                    title: "Regenerate Secret Token",
                    message: "Regenerate Secret Token? Existing workflows or webhooks must be updated with the new token.",
                    danger: true,
                    onConfirm: async () => {
                      await api(`${svcPath}/regenerate-token`, { method: "POST" });
                      await onRefresh(true);
                      onNotify("New Secret Token generated.");
                    },
                  })
                }
                className="h-8 px-2.5 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] text-xs font-semibold hover:bg-[#f7dfd7] cursor-pointer shrink-0"
              >
                Regenerate
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                .github/workflows/deploy.yml (for Self-Hosted Runner)
              </label>
              <CopyButton text={workflowYaml} title="Copy Workflow YAML" />
            </div>
            <pre className="bg-[#161b17] text-[#e5ebe6] p-3 rounded-[4px] text-[11.5px] font-mono-num overflow-x-auto m-0">
              {workflowYaml}
            </pre>
          </div>
        </section>
      )}

      <Modal
        open={previewContent !== null}
        title="Preview Compose"
        onClose={() => setPreviewContent(null)}
        maxWidth="max-w-2xl"
      >
        <pre className="bg-[#161b17] text-[#e5ebe6] p-3 rounded-[4px] text-[11.5px] font-mono-num overflow-x-auto m-0">
          {previewContent}
        </pre>
      </Modal>
    </div>
  );
}
