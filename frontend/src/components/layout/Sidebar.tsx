import { BookOpen, Compass, LogOut, Plug } from "lucide-react";
import { NAV_ITEMS, type TabId } from "../../lib/router";
import { formatBytes } from "../../lib/format";
import type { PluginInfo } from "../../lib/types";
import { Button, GithubIcon } from "../ui";

interface SidebarProps {
  activeTab: TabId;
  activePluginId: string | null;
  activePlugins: PluginInfo[];
  version: string;
  repo: string;
  username: string;
  selfRssBytes: number;
  selfCpuPercent: number;
  hasUpdate: boolean;
  defaultPasswordActive?: boolean;
  onNavigate: (tab: TabId, pluginId?: string | null) => void;
  onRequestLogout: () => void;
}

export function Sidebar({
  activeTab,
  activePluginId,
  activePlugins,
  version,
  repo,
  username,
  selfRssBytes,
  selfCpuPercent,
  hasUpdate,
  defaultPasswordActive = false,
  onNavigate,
  onRequestLogout,
}: SidebarProps) {
  return (
    <aside className="hidden md:flex md:flex-col md:w-56 md:shrink-0 sticky top-0 h-dvh bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]">
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[var(--border-subtle)]">
        <span
          aria-hidden="true"
          className="w-7 h-7 rounded-[2px] bg-[var(--sage-primary)] border border-[#243F2C] text-white font-mono-num text-xs font-semibold flex items-center justify-center shrink-0"
        >
          PR
        </span>
        <div className="min-w-0">
          <span className="block text-sm font-semibold text-[var(--ink-primary)] leading-tight">
            PaneRust
          </span>
          <span className="block text-xs font-mono-num text-[var(--ink-secondary)]">
            v{version}
          </span>
        </div>
      </div>

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id && activePluginId === null;
          const showBadge = id === "settings" && hasUpdate;
          const showPasswordDot = id === "settings" && defaultPasswordActive && !showBadge;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onNavigate(id, null)}
              className={`w-full min-h-[42px] px-3 py-2 rounded-[2px] flex items-center justify-between gap-2 text-sm font-medium border transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[var(--sage-border)]"
                  : "bg-transparent text-[var(--ink-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </span>
              {showBadge && (
                <span className="text-xs font-mono-num px-1.5 py-0.5 rounded-[2px] bg-[var(--sage-primary)] text-white">
                  New
                </span>
              )}
              {showPasswordDot && (
                <span
                  title="Default password is still active"
                  aria-label="Default password warning"
                  className="w-2 h-2 rounded-full bg-[#C27803] shrink-0"
                />
              )}
            </button>
          );
        })}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "guide"}
          onClick={() => onNavigate("guide", null)}
          className={`w-full min-h-[42px] px-3 py-2 rounded-[2px] flex items-center gap-2.5 text-sm font-medium border transition-colors cursor-pointer ${
            activeTab === "guide"
              ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[var(--sage-border)]"
              : "bg-transparent text-[var(--ink-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <Compass size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Setup Guide</span>
        </button>

        {/* Dynamic section for separately installed & active UI plugins */}
        {activePlugins.length > 0 && (
          <div className="pt-3 mt-3 border-t border-[var(--border-subtle)] space-y-1">
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
              Active Plugins
            </p>
            {activePlugins.map((plugin) => {
              const active = activeTab === "plugins" && activePluginId === plugin.id;
              return (
                <button
                  key={plugin.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onNavigate("plugins", plugin.id)}
                  className={`w-full min-h-[40px] px-3 py-2 rounded-[2px] flex items-center gap-2.5 text-sm font-medium border transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[var(--sage-border)]"
                      : "bg-transparent text-[var(--ink-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Plug size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{plugin.sidebar_label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
        <div className="flex items-center gap-1.5">
          <a
            href="https://rizqinrr.github.io/panerust/docs/"
            target="_blank"
            rel="noreferrer"
            className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-[2px] flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition-colors"
          >
            <BookOpen size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Docs</span>
          </a>
          <a
            href={`https://github.com/${repo}`}
            target="_blank"
            rel="noreferrer"
            title="Open PaneRust GitHub repository"
            aria-label="PaneRust GitHub"
            className="w-9 h-9 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95 transition-all"
          >
            <GithubIcon size={16} />
          </a>
        </div>

        {selfRssBytes > 0 && (
          <div className="px-2.5 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] font-mono-num text-xs text-[var(--ink-secondary)] leading-snug space-y-0.5">
            <div className="font-medium text-[var(--ink-primary)]">
              {formatBytes(selfRssBytes)} RAM
            </div>
            <div>{selfCpuPercent.toFixed(1)}% CPU</div>
          </div>
        )}

        <Button variant="secondary" size="sm" onClick={onRequestLogout} className="w-full">
          <LogOut size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Sign Out ({username})</span>
        </Button>
      </div>
    </aside>
  );
}
