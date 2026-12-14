import { NAV_ITEMS, type TabId } from "../../lib/router";

interface MobileNavProps {
  activeTab: TabId;
  onNavigate: (tab: TabId) => void;
}

export function MobileNav({ activeTab, onNavigate }: MobileNavProps) {
  return (
    <nav
      aria-label="Navigasi mobile"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onNavigate(id)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-1 text-xs font-medium border-t-2 transition-colors ${
                active
                  ? "border-[var(--sage-primary)] text-[var(--sage-ink)] bg-[var(--sage-soft)]/50"
                  : "border-transparent text-[var(--ink-secondary)] active:bg-[var(--bg-subtle)]"
              }`}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
