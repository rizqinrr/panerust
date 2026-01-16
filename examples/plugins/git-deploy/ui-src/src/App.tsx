import { useCallback, useEffect, useState } from "react";
import { FolderKanban, GitBranch, Github, RefreshCw, X } from "lucide-react";
import type { ActiveView, ComposeService, GitProvider, Project } from "./types";
import { api } from "./api";
import { ConfirmModal, Modal, StatusBadge } from "./components/UiPrimitives";
import { ProjectsView } from "./views/ProjectsView";
import { ProjectDetailView } from "./views/ProjectDetailView";
import { GitProvidersView } from "./views/GitProvidersView";
import { ServiceWorkspaceView } from "./views/ServiceWorkspaceView";

interface ConfirmState {
  title: string;
  message: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

export function App() {
  const [view, setView] = useState<ActiveView>("projects");
  const [providers, setProviders] = useState<GitProvider[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);

  const [daemonOk, setDaemonOk] = useState<boolean | null>(null);
  const [daemonErr, setDaemonErr] = useState<string | null>(null);

  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjErr, setNewProjErr] = useState<string | null>(null);
  const [creatingProj, setCreatingProj] = useState(false);

  const [newSvcOpen, setNewSvcOpen] = useState(false);
  const [newSvcName, setNewSvcName] = useState("");
  const [newSvcSrc, setNewSvcSrc] = useState<"github" | "git" | "raw">("github");
  const [newSvcErr, setNewSvcErr] = useState<string | null>(null);
  const [creatingSvc, setCreatingSvc] = useState(false);

  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const refreshAll = useCallback(async (silent = false) => {
    try {
      const [provList, projList] = await Promise.all([
        api<GitProvider[]>("/providers"),
        api<Project[]>("/projects"),
      ]);
      setProviders(provList);
      setProjects(projList);
      setDaemonOk(true);
      setDaemonErr(null);
    } catch (err) {
      setDaemonOk(false);
      if (!silent) {
        setDaemonErr((err as Error).message || "Unable to reach git-deploy daemon.");
      }
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const activeProject = projects.find((p) => p.id === projectId) || null;
  const activeService =
    activeProject?.services?.find((s) => s.id === serviceId) || null;

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setCreatingProj(true);
    setNewProjErr(null);
    try {
      const created = await api<Project>("/projects", {
        method: "POST",
        body: JSON.stringify({ name: newProjName.trim() }),
      });
      setNewProjOpen(false);
      setNewProjName("");
      setProjectId(created.id);
      setView("project");
      await refreshAll(true);
      notify(`Project "${created.name}" created.`);
    } catch (err) {
      setNewProjErr((err as Error).message || "Failed to create project.");
    } finally {
      setCreatingProj(false);
    }
  }

  async function handleCreateService(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    setCreatingSvc(true);
    setNewSvcErr(null);
    try {
      const created = await api<ComposeService>(
        `/projects/${encodeURIComponent(activeProject.id)}/services`,
        {
          method: "POST",
          body: JSON.stringify({
            name: newSvcName.trim(),
            source_type: newSvcSrc,
            provider_id: providers[0]?.id || "",
          }),
        },
      );
      setNewSvcOpen(false);
      setNewSvcName("");
      setServiceId(created.id);
      setView("service");
      await refreshAll(true);
      notify(`Service "${created.name}" added.`);
    } catch (err) {
      setNewSvcErr((err as Error).message || "Failed to create service.");
    } finally {
      setCreatingSvc(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      notify((err as Error).message || "Action failed.", true);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-3 sm:p-4">
      <header className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] px-3.5 py-2.5 mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <GitBranch size={16} className="text-[var(--accent-sage)]" />
            <strong className="text-[13.5px] font-semibold">Git Auto-Deploy</strong>
          </div>

          <nav className="flex items-center gap-1" aria-label="Git Deploy navigation">
            <button
              type="button"
              onClick={() => setView("projects")}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer transition-colors ${
                view !== "providers"
                  ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                  : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <FolderKanban size={13} />
              <span>Projects ({projects.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setView("providers")}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer transition-colors ${
                view === "providers"
                  ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                  : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Github size={13} />
              <span>Git Providers ({providers.length})</span>
            </button>
          </nav>
        </div>

        <StatusBadge
          status={daemonOk === true ? "active" : daemonOk === false ? "failed" : "idle"}
          label={
            daemonOk === true
              ? "Daemon Active · :9922"
              : daemonOk === false
                ? "Daemon Offline"
                : "Checking daemon..."
          }
        />
      </header>

      <main>
        {daemonOk === null ? (
          <div className="space-y-3" role="status" aria-label="Loading projects">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 flex items-center justify-between gap-3">
              <div className="space-y-2">
                <span className="block h-4 w-32 rounded-[2px] skeleton-shimmer" />
                <span className="block h-3 w-64 rounded-[2px] skeleton-shimmer" />
              </div>
              <span className="block h-8 w-28 rounded-[2px] skeleton-shimmer" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 space-y-3"
                >
                  <span className="block h-4 w-36 rounded-[2px] skeleton-shimmer" />
                  <span className="block h-3 w-24 rounded-[2px] skeleton-shimmer" />
                  <span className="block h-6 w-full rounded-[2px] skeleton-shimmer" />
                </div>
              ))}
            </div>
          </div>
        ) : daemonOk === false && daemonErr ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-5">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
              Connecting to panerust-git-deploy daemon...
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-3">{daemonErr}</p>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          </div>
        ) : view === "providers" ? (
          <GitProvidersView
            providers={providers}
            onChanged={() => refreshAll(true)}
            onDeleteProvider={(p) =>
              setConfirmState({
                title: "Disconnect Git Provider",
                message: `Disconnect "${p.label}" (@${p.account_login})?`,
                danger: true,
                onConfirm: async () => {
                  await api(`/providers/${encodeURIComponent(p.id)}`, { method: "DELETE" });
                  await refreshAll(true);
                  notify(`Account "${p.label}" disconnected.`);
                },
              })
            }
            onNotify={notify}
          />
        ) : view === "project" && activeProject ? (
          <ProjectDetailView
            project={activeProject}
            onBackProjects={() => setView("projects")}
            onAddService={() => {
              setNewSvcName("");
              setNewSvcErr(null);
              setNewSvcSrc(providers.length > 0 ? "github" : "git");
              setNewSvcOpen(true);
            }}
            onOpenService={(sid) => {
              setServiceId(sid);
              setView("service");
            }}
            onDeleteService={(s) =>
              setConfirmState({
                title: "Delete Service",
                message: `Delete service "${s.name}" from project "${activeProject.name}"?`,
                danger: true,
                onConfirm: async () => {
                  await api(
                    `/projects/${encodeURIComponent(activeProject.id)}/services/${encodeURIComponent(s.id)}`,
                    { method: "DELETE" },
                  );
                  await refreshAll(true);
                  notify(`Service "${s.name}" deleted.`);
                },
              })
            }
          />
        ) : view === "service" && activeProject && activeService ? (
          <ServiceWorkspaceView
            project={activeProject}
            service={activeService}
            providers={providers}
            onBackProjects={() => setView("projects")}
            onBackProject={() => setView("project")}
            onGoProviders={() => setView("providers")}
            onRefresh={refreshAll}
            onConfirmAction={setConfirmState}
            onNotify={notify}
          />
        ) : (
          <ProjectsView
            providers={providers}
            projects={projects}
            onGoProviders={() => setView("providers")}
            onCreateProject={() => {
              setNewProjName("");
              setNewProjErr(null);
              setNewProjOpen(true);
            }}
            onOpenProject={(pid) => {
              setProjectId(pid);
              setView("project");
            }}
            onDeleteProject={(p) =>
              setConfirmState({
                title: "Delete Project",
                message: `Delete project "${p.name}"? Already running Docker containers will not be removed automatically.`,
                danger: true,
                onConfirm: async () => {
                  await api(`/projects/${encodeURIComponent(p.id)}`, { method: "DELETE" });
                  await refreshAll(true);
                  notify(`Project "${p.name}" deleted.`);
                },
              })
            }
          />
        )}
      </main>

      <Modal open={newProjOpen} title="Create Project" onClose={() => setNewProjOpen(false)} maxWidth="max-w-md">
        <form onSubmit={handleCreateProject} className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Project Name
            </label>
            <input
              required
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="production / homelab"
              className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>
          {newProjErr && <p className="text-xs text-[var(--accent-rust)] m-0">{newProjErr}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNewProjOpen(false)}
              className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingProj}
              className="h-8 px-4 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
            >
              {creatingProj ? "Creating..." : "Create"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={newSvcOpen} title="Add Compose Service" onClose={() => setNewSvcOpen(false)} maxWidth="max-w-md">
        <form onSubmit={handleCreateService} className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Service Name
            </label>
            <input
              required
              autoFocus
              value={newSvcName}
              onChange={(e) => setNewSvcName(e.target.value)}
              placeholder="web-app / bot-wa"
              className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Source Type
            </label>
            <select
              value={newSvcSrc}
              onChange={(e) => setNewSvcSrc(e.target.value as "github" | "git" | "raw")}
              className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
            >
              <option value="github">GitHub (Connected Account)</option>
              <option value="git">Git URL (Public)</option>
              <option value="raw">Raw Compose</option>
            </select>
          </div>

          {newSvcSrc === "github" && providers.length === 0 && (
            <div className="p-2.5 rounded-[4px] border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] flex items-center justify-between gap-2">
              <p className="text-[11.5px] text-[var(--accent-amber)] m-0">
                No GitHub account connected yet.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewSvcOpen(false);
                  setView("providers");
                }}
                className="h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Connect GitHub
              </button>
            </div>
          )}

          {newSvcErr && <p className="text-xs text-[var(--accent-rust)] m-0">{newSvcErr}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNewSvcOpen(false)}
              className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingSvc}
              className="h-8 px-4 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
            >
              {creatingSvc ? "Creating..." : "Create Service"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title || ""}
        message={confirmState?.message || ""}
        danger={confirmState?.danger ?? true}
        busy={confirmBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={executeConfirm}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-[4px] border shadow-md text-xs font-medium ${
            toast.isError
              ? "bg-[var(--accent-rust-soft)] border-[var(--accent-rust-border)] text-[var(--accent-rust)]"
              : "bg-[var(--bg-surface)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="bg-transparent border-0 p-0.5 text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
