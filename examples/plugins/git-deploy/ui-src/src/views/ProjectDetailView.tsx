import { useState } from "react";
import {
  ChevronRight,
  GitBranch,
  Layers,
  Plus,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import type { ComposeService, Project } from "../types";
import { formatDate } from "../api";
import { StatusBadge, StatusDot } from "../components/UiPrimitives";

interface ProjectDetailViewProps {
  project: Project;
  onBackProjects: () => void;
  onAddService: () => void;
  onOpenService: (serviceId: string) => void;
  onDeleteService: (service: ComposeService) => void;
}

export function ProjectDetailView({
  project,
  onBackProjects,
  onAddService,
  onOpenService,
  onDeleteService,
}: ProjectDetailViewProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const services = project.services || [];
  const runningCount = services.filter((s) => s.status === "running").length;
  const failedCount = services.filter((s) => s.status === "failed").length;
  const idleCount = services.length - runningCount - failedCount;

  const filtered = services.filter((s) => {
    const matchText =
      s.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      (s.repo_full_name || s.repo_url || "").toLowerCase().includes(query.trim().toLowerCase());
    const matchStatus = statusFilter === "all" || s.status === statusFilter;
    return matchText && matchStatus;
  });

  return (
    <div>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] mb-3">
        <button
          type="button"
          onClick={onBackProjects}
          className="hover:text-[var(--ink-primary)] hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs font-medium text-[var(--ink-secondary)]"
        >
          Projects
        </button>
        <ChevronRight size={13} />
        <span className="font-semibold text-[var(--ink-primary)]">{project.name}</span>
      </nav>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[15px] font-semibold text-[var(--ink-primary)] m-0">
              {project.name}
            </h1>
            <StatusBadge status="running" label={`${runningCount} running`} />
            <StatusBadge status="idle" label={`${idleCount} idle`} />
            {failedCount > 0 && <StatusBadge status="failed" label={`${failedCount} failed`} />}
          </div>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 m-0">
            Production environment · {services.length} Compose service{services.length === 1 ? "" : "s"}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddService}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] active:translate-y-px cursor-pointer transition-colors"
        >
          <Plus size={14} />
          <span>Add Service</span>
        </button>
      </div>

      {services.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter services or repositories..."
              className="h-8 w-full pl-8 pr-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-sage)]"
            />
          </div>
          <select
            aria-label="Filter service status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-sage)]"
          >
            <option value="all">All statuses ({services.length})</option>
            <option value="running">Running ({runningCount})</option>
            <option value="idle">Idle ({idleCount})</option>
            <option value="failed">Failed ({failedCount})</option>
          </select>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-8 text-center">
          <Layers size={28} className="mx-auto text-[var(--ink-secondary)] opacity-60 mb-2" />
          <p className="text-sm font-medium text-[var(--ink-primary)] m-0">
            {services.length === 0
              ? "No services in this project yet"
              : "No services match the current filter"}
          </p>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-3">
            {services.length === 0
              ? "Add a Compose service from a GitHub repository, Git URL, or Raw Compose."
              : "Try changing the status filter or search term."}
          </p>
          {services.length === 0 && (
            <button
              type="button"
              onClick={onAddService}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Service</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((s) => (
            <article
              key={s.id}
              onClick={() => onOpenService(s.id)}
              className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-sage)] rounded-[4px] p-4 cursor-pointer transition-colors flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <StatusDot status={s.status} />
                    <h3 className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate m-0">
                      {s.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <StatusBadge status={s.status} />
                    <button
                      type="button"
                      title={`Delete service ${s.name}`}
                      aria-label={`Delete service ${s.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteService(s);
                      }}
                      className="inline-flex items-center justify-center w-6 h-6 rounded-[2px] text-[var(--ink-secondary)] hover:text-[var(--accent-rust)] hover:bg-[var(--accent-rust-soft)] cursor-pointer transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="text-[11.5px] font-mono-num text-[var(--ink-secondary)] truncate flex items-center gap-1.5">
                  <GitBranch size={12} className="shrink-0" />
                  <span className="truncate">
                    {s.repo_full_name || s.repo_url || s.source_type} ({s.branch || "main"})
                  </span>
                </div>

                {s.source_type !== "raw" && (
                  <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] truncate m-0">
                    {s.compose_path || "./docker-compose.yml"}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1">
                  {s.autodeploy && <Zap size={11} className="text-[var(--accent-sage)]" />}
                  <span>
                    {s.trigger_type === "on-push"
                      ? "On Push"
                      : s.trigger_type === "poll"
                        ? "Git Polling"
                        : "Manual"}
                  </span>
                </span>
                <span>{formatDate(s.created_at)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
