import { useState } from "react";
import { Folder, Plus, Search, Trash2 } from "lucide-react";
import type { GitProvider, Project } from "../types";
import { formatDate } from "../api";
import { OnboardingStepper } from "../components/OnboardingStepper";
import { StatusBadge } from "../components/UiPrimitives";

interface ProjectsViewProps {
  providers: GitProvider[];
  projects: Project[];
  onGoProviders: () => void;
  onCreateProject: () => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (project: Project) => void;
}

export function ProjectsView({
  providers,
  projects,
  onGoProviders,
  onCreateProject,
  onOpenProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const [query, setQuery] = useState("");

  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div>
      <OnboardingStepper
        providers={providers}
        projects={projects}
        onGoProviders={onGoProviders}
        onCreateProject={onCreateProject}
        onOpenFirstProject={() => {
          if (projects[0]) onOpenProject(projects[0].id);
        }}
      />

      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] p-4 mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[15px] font-semibold text-[var(--ink-primary)] m-0">Projects</h1>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0">
            Kelompokkan aplikasi dan Docker Compose stack server kamu per lingkungan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter projects..."
              className="h-8 w-48 sm:w-56 pl-8 pr-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#31513b] active:translate-y-px cursor-pointer transition-colors"
          >
            <Plus size={14} />
            <span>Create Project</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] p-8 text-center">
          <Folder size={28} className="mx-auto text-[var(--ink-secondary)] opacity-60 mb-2" />
          <p className="text-sm font-medium text-[var(--ink-primary)] m-0">
            {projects.length === 0 ? "Belum ada project" : "Project tidak ditemukan"}
          </p>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-3">
            {projects.length === 0
              ? "Buat project pertama kamu untuk mulai mengelola Compose service."
              : "Coba ubah kata kunci pencarian."}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={onCreateProject}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#31513b] cursor-pointer"
            >
              <Plus size={14} />
              <span>Create Project</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((p) => {
            const svcs = p.services || [];
            const running = svcs.filter((s) => s.status === "running").length;
            const failed = svcs.filter((s) => s.status === "failed").length;
            return (
              <article
                key={p.id}
                onClick={() => onOpenProject(p.id)}
                className="group bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-sage)] rounded-[6px] p-4 cursor-pointer transition-colors flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-[5px] bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)] flex items-center justify-center shrink-0">
                      <Folder size={16} strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate m-0">
                        {p.name}
                      </h3>
                      <p className="text-[11px] text-[var(--ink-secondary)] m-0">
                        Dibuat {formatDate(p.created_at)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    title={`Hapus project ${p.name}`}
                    aria-label={`Hapus project ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteProject(p);
                    }}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-[var(--ink-secondary)] hover:text-[var(--accent-rust)] hover:bg-[var(--accent-rust-soft)] cursor-pointer transition-colors shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-subtle)]">
                  <span className="text-xs font-mono-num text-[var(--ink-secondary)]">
                    {svcs.length} service{svcs.length === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {running > 0 && <StatusBadge status="running" label={`${running} running`} />}
                    {failed > 0 && <StatusBadge status="failed" label={`${failed} failed`} />}
                    {running === 0 && failed === 0 && (
                      <StatusBadge status="idle" label={svcs.length === 0 ? "kosong" : "idle"} />
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
