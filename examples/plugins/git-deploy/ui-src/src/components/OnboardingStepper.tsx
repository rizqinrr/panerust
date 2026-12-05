import { CheckCircle2, Circle, ArrowRight, Github, FolderPlus, Rocket } from "lucide-react";
import type { GitProvider, Project } from "../types";

interface OnboardingStepperProps {
  providers: GitProvider[];
  projects: Project[];
  onGoProviders: () => void;
  onCreateProject: () => void;
  onOpenFirstProject: () => void;
}

export function OnboardingStepper({
  providers,
  projects,
  onGoProviders,
  onCreateProject,
  onOpenFirstProject,
}: OnboardingStepperProps) {
  const hasProvider = providers.length > 0;
  const hasProject = projects.length > 0;
  const totalServices = projects.reduce((acc, p) => acc + (p.services?.length || 0), 0);
  const hasService = totalServices > 0;

  if (hasProvider && hasProject && hasService) {
    return null;
  }

  const steps = [
    {
      num: 1,
      done: hasProvider,
      title: "Hubungkan Akun GitHub",
      desc: hasProvider
        ? `Terhubung sebagai @${providers[0].account_login}`
        : "Sambungkan GitHub 1-klik agar bisa pilih repo private/public langsung.",
      actionLabel: hasProvider ? "Kelola Provider" : "Hubungkan GitHub",
      icon: Github,
      onClick: onGoProviders,
    },
    {
      num: 2,
      done: hasProject,
      title: "Buat Project",
      desc: hasProject
        ? `${projects.length} project sudah dibuat`
        : "Kelompokkan aplikasi per lingkungan (misal: production, staging).",
      actionLabel: hasProject ? "Buat Lagi" : "Buat Project",
      icon: FolderPlus,
      onClick: onCreateProject,
    },
    {
      num: 3,
      done: hasService,
      title: "Tambah Service & Deploy",
      desc: hasService
        ? `${totalServices} service siap di-deploy`
        : "Pilih repository, branch, docker-compose.yml, dan aktifkan Auto-Deploy.",
      actionLabel: hasProject ? "Buka Project" : "Mulai dari Project",
      icon: Rocket,
      onClick: hasProject ? onOpenFirstProject : onCreateProject,
    },
  ];

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] p-4 mb-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-[13px] font-semibold text-[var(--ink-primary)] m-0">
            Alur Mulai Cepat Git Auto-Deploy
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0">
            Ikuti 3 langkah ini untuk menghubungkan GitHub hingga menjalankan Compose stack.
          </p>
        </div>
        <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-[4px] bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)] font-semibold">
          {[hasProvider, hasProject, hasService].filter(Boolean).length}/3 selesai
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className={`rounded-[5px] border p-3 flex flex-col justify-between gap-2.5 ${
                step.done
                  ? "bg-[var(--accent-sage-soft)]/50 border-[#c3d6c8]"
                  : "bg-[var(--bg-canvas)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    {step.done ? (
                      <CheckCircle2 size={14} className="text-[var(--accent-sage)] shrink-0" />
                    ) : (
                      <Circle size={14} className="text-[var(--ink-secondary)] shrink-0" />
                    )}
                    <span>
                      {step.num}. {step.title}
                    </span>
                  </span>
                  <Icon size={14} className="text-[var(--ink-secondary)] shrink-0" />
                </div>
                <p className="text-[11.5px] text-[var(--ink-secondary)] leading-snug m-0">
                  {step.desc}
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={step.onClick}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[4px] text-[11.5px] font-semibold cursor-pointer transition-colors ${
                    step.done
                      ? "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      : "bg-[var(--accent-sage)] border border-[var(--accent-sage-ink)] text-white hover:bg-[#31513b]"
                  }`}
                >
                  <span>{step.actionLabel}</span>
                  <ArrowRight size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
