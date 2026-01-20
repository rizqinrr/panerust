import { useEffect, useState } from "react";
import { CheckCircle2, Circle, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import type { TabId } from "../../lib/router";
import type { PublicSettings } from "../../lib/types";
import { Button } from "../../components/ui";

const DISMISS_KEY = "panerust.onboarding.dismissed";

interface OnboardingChecklistProps {
  defaultPasswordActive: boolean;
  dockerAvailable: boolean;
  installedPluginsCount: number;
  onNavigate: (tab: TabId) => void;
}

export function OnboardingChecklist({
  defaultPasswordActive,
  dockerAvailable,
  installedPluginsCount,
  onNavigate,
}: OnboardingChecklistProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [hasPublicUrl, setHasPublicUrl] = useState(false);

  useEffect(() => {
    if (dismissed) return;
    let cancelled = false;
    void apiRequest<PublicSettings>("/api/settings")
      .then((s) => {
        if (!cancelled) setHasPublicUrl(Boolean(s.public_url?.trim()));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dismissed]);

  if (dismissed) return null;

  const items = [
    {
      done: !defaultPasswordActive,
      label: "Change default admin password",
      actionLabel: "Settings",
      tab: "settings" as TabId,
    },
    {
      done: hasPublicUrl,
      label: "Set Public URL for links & discovery",
      actionLabel: "Settings",
      tab: "settings" as TabId,
    },
    {
      done: dockerAvailable,
      label: "Docker Engine connected",
      actionLabel: dockerAvailable ? "Docker" : "Setup Guide",
      tab: (dockerAvailable ? "docker" : "guide") as TabId,
    },
    {
      done: installedPluginsCount > 0,
      label: "Install your first plugin",
      actionLabel: "Plugins",
      tab: "plugins" as TabId,
    },
  ];

  const doneCount = items.filter((i) => i.done).length;

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "true");
    } catch {
      // ignore storage failure
    }
    setDismissed(true);
  };

  return (
    <section
      aria-label="Initial server setup checklist"
      className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-xs font-semibold text-[var(--ink-primary)] uppercase tracking-wider">
            Quick Setup Checklist
          </h2>
          <span className="text-xs font-mono-num text-[var(--ink-secondary)]">
            {doneCount}/{items.length} completed
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => onNavigate("guide")}>
            Open Guide
          </Button>
          <button
            type="button"
            aria-label="Dismiss setup checklist"
            onClick={handleDismiss}
            className="btn btn-ghost btn-sm !min-h-[30px] !px-2"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {items.map((item) => (
          <div
            key={item.label}
            className={`px-3 py-2 rounded-[4px] border flex items-center justify-between gap-2 ${
              item.done
                ? "bg-[var(--sage-soft)]/50 border-[var(--sage-border)]"
                : "bg-[var(--bg-canvas)] border-[var(--border-subtle)]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.done ? (
                <CheckCircle2
                  size={15}
                  className="text-[var(--sage-primary)] shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  size={15}
                  className="text-[var(--ink-secondary)] shrink-0"
                  aria-hidden="true"
                />
              )}
              <span className="text-xs text-[var(--ink-primary)] truncate">{item.label}</span>
            </div>
            {!item.done && (
              <Button variant="secondary" size="sm" onClick={() => onNavigate(item.tab)}>
                {item.actionLabel}
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
