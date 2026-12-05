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
        setDaemonErr((err as Error).message || "Tidak dapat menghubungi daemon.");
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
      notify(`Project "${created.name}" dibuat.`);
    } catch (err) {
      setNewProjErr((err as Error).message || "Gagal membuat project.");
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
      notify(`Service "${created.name}" ditambahkan.`);
    } catch (err) {
      setNewSvcErr((err as Error).message || "Gagal membuat service.");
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
      notify((err as Error).message || "Aksi gagal dijalankan.", true);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-3 sm:p-4">
      <header className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] px-3.5 py-2.5 mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <GitBranch size={16} className="text-[var(--accent-sage)]" />
            <strong className="text-[13.5px] font-semibold">Git Auto-Deploy</strong>
          </div>

          <nav className="flex items-center gap-1" aria-label="Navigasi Git Deploy">
            <button
              type="button"
              onClick={() => setView("projects")}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[4px] text-xs font-semibold border cursor-pointer transition-colors ${
                view !== "providers"
                  ? "bg-[var(--accent-sage-soft)] border-[#b7cebc] text-[var(--accent-sage-ink)]"
                  : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <FolderKanban size={13} />
              <span>Projects ({projects.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setView("providers")}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[4px] text-xs font-semibold border cursor-pointer transition-colors ${
                view === "providers"
                  ? "bg-[var(--accent-sage-soft)] border-[#b7cebc] text-[var(--accent-sage-ink)]"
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
              ? "Daemon Aktif · :9922"
              : daemonOk === false
                ? "Daemon Terputus"
                : "Memeriksa daemon..."
          }
        />
      </header>

      <main>
        {daemonOk === false && daemonErr ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] p-5">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
              Menghubungkan ke daemon panerust-git-deploy...
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-3">{daemonErr}</p>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Muat Ulang</span>
            </button>
          </div>
        ) : view === "providers" ? (
          <GitProvidersView
            providers={providers}
            onChanged={() => refreshAll(true)}
            onDeleteProvider={(p) =>
              setConfirmState({
                title: "Putuskan Git Provider",
                message: `Putuskan akun "${p.label}" (@${p.account_login})?`,
                danger: true,
                onConfirm: async () => {
                  await api(`/providers/${encodeURIComponent(p.id)}`, { method: "DELETE" });
                  await refreshAll(true);
                  notify(`Akun "${p.label}" diputuskan.`);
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
                title: "Hapus Service",
                message: `Hapus service "${s.name}" dari project "${activeProject.name}"?`,
                danger: true,
                onConfirm: async () => {
                  await api(
                    `/projects/${encodeURIComponent(activeProject.id)}/services/${encodeURIComponent(s.id)}`,
                    { method: "DELETE" },
                  );
                  await refreshAll(true);
                  notify(`Service "${s.name}" dihapus.`);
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
                title: "Hapus Project",
                message: `Hapus project "${p.name}"? Container yang sudah berjalan tidak otomatis terhapus.`,
                danger: true,
                onConfirm: async () => {
                  await api(`/projects/${encodeURIComponent(p.id)}`, { method: "DELETE" });
                  await refreshAll(true);
                  notify(`Project "${p.name}" dihapus.`);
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
              Nama Project
            </label>
            <input
              required
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="production / homelab"
              className="h-9 w-full px-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>
          {newProjErr && <p className="text-xs text-[var(--accent-rust)] m-0">{newProjErr}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNewProjOpen(false)}
              className="h-8 px-3 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creatingProj}
              className="h-8 px-4 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#31513b] cursor-pointer disabled:opacity-50"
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
              Nama Service
            </label>
            <input
              required
              autoFocus
              value={newSvcName}
              onChange={(e) => setNewSvcName(e.target.value)}
              placeholder="itdesk / bot-wa"
              className="h-9 w-full px-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Source Type
            </label>
            <select
              value={newSvcSrc}
              onChange={(e) => setNewSvcSrc(e.target.value as "github" | "git" | "raw")}
              className="h-9 w-full px-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
            >
              <option value="github">GitHub (Connected Account)</option>
              <option value="git">Git URL (Public)</option>
              <option value="raw">Raw Compose</option>
            </select>
          </div>

          {newSvcSrc === "github" && providers.length === 0 && (
            <div className="p-2.5 rounded-[5px] border border-[#ead6a3] bg-[var(--accent-amber-soft)] flex items-center justify-between gap-2">
              <p className="text-[11.5px] text-[var(--accent-amber)] m-0">
                Belum ada akun GitHub terhubung.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewSvcOpen(false);
                  setView("providers");
                }}
                className="h-7 px-2.5 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Hubungkan GitHub
              </button>
            </div>
          )}

          {newSvcErr && <p className="text-xs text-[var(--accent-rust)] m-0">{newSvcErr}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNewSvcOpen(false)}
              className="h-8 px-3 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creatingSvc}
              className="h-8 px-4 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#31513b] cursor-pointer disabled:opacity-50"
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
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-[5px] border shadow-md text-xs font-medium ${
            toast.isError
              ? "bg-[var(--accent-rust-soft)] border-[#ecc4b6] text-[var(--accent-rust)]"
              : "bg-[var(--bg-surface)] border-[#b7cebc] text-[var(--accent-sage-ink)]"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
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
