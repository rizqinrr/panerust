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
      title: "Connect GitHub Account",
      desc: hasProvider
        ? `Connected as @${providers[0].account_login}`
        : "Connect GitHub in 1 click to select private or public repositories directly.",
      actionLabel: hasProvider ? "Manage Providers" : "Connect GitHub",
      icon: Github,
      onClick: onGoProviders,
    },
    {
      num: 2,
      done: hasProject,
      title: "Create a Project",
      desc: hasProject
        ? `${projects.length} project${projects.length === 1 ? "" : "s"} created`
        : "Group your services by environment (e.g. production, staging).",
      actionLabel: hasProject ? "Create Another" : "Create Project",
      icon: FolderPlus,
      onClick: onCreateProject,
    },
    {
      num: 3,
      done: hasService,
      title: "Add Service & Deploy",
      desc: hasService
        ? `${totalServices} service${totalServices === 1 ? "" : "s"} ready to deploy`
        : "Pick a repository, branch, docker-compose.yml, and enable Auto-Deploy.",
      actionLabel: hasProject ? "Open Project" : "Start from Project",
      icon: Rocket,
      onClick: hasProject ? onOpenFirstProject : onCreateProject,
    },
  ];

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4 mb-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-[13px] font-semibold text-[var(--ink-primary)] m-0">
            Git Auto-Deploy Quick Start
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0">
            Follow these 3 steps to connect GitHub and deploy your first Compose stack.
          </p>
        </div>
        <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-[2px] bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)] font-semibold">
          {[hasProvider, hasProject, hasService].filter(Boolean).length}/3 done
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className={`rounded-[4px] border p-3 flex flex-col justify-between gap-2.5 ${
                step.done
                  ? "bg-[var(--accent-sage-soft)]/50 border-[var(--accent-sage-border)]"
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
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[2px] text-[11.5px] font-semibold cursor-pointer transition-colors ${
                    step.done
                      ? "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      : "bg-[var(--accent-sage)] border border-[var(--accent-sage-ink)] text-white hover:bg-[#2F5039]"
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
