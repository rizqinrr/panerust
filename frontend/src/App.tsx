import { useCallback, useEffect, useState } from "react";
import { Activity, Battery, Container, FolderArchive, LogOut, Server } from "lucide-react";
import { apiRequest, setUnauthorizedHandler } from "./lib/api";
import type { AuthUser } from "./lib/types";
import { Button } from "./components/ui/Button";
import { StateView } from "./components/ui/StateView";
import { StatusBadge } from "./components/ui/StatusBadge";
import { LoginView } from "./features/auth/LoginView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { DockerView } from "./features/docker/DockerView";
import { FilesView } from "./features/files/FilesView";

type TabId = "dashboard" | "docker" | "files";

const NAV_ITEMS: { id: TabId; label: string; title: string; icon: typeof Activity }[] = [
  { id: "dashboard", label: "Dashboard", title: "Dashboard Server", icon: Activity },
  { id: "docker", label: "Docker", title: "Container Docker", icon: Container },
  { id: "files", label: "Files", title: "Backup File Manager", icon: FolderArchive },
];

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [headerMeta, setHeaderMeta] = useState<{
    hostname: string;
    lanIp: string;
    batteryPercent: number | null;
  }>({ hostname: "", lanIp: "", batteryPercent: null });

  const handleUnauthorized = useCallback(() => {
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    apiRequest<AuthUser>("/api/auth/me")
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, [handleUnauthorized]);

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore logout network error
    }
    setUser(null);
  };

  if (!authChecked) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
        <StateView kind="loading" title="Memeriksa sesi login..." />
      </main>
    );
  }

  if (!user) {
    return <LoginView onSuccess={(u) => setUser(u)} />;
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-dvh flex bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Desktop Left Sidebar (>= 768px) */}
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
            <span className="block text-xs font-mono-num text-[var(--ink-secondary)] truncate">
              {headerMeta.hostname || "home-server"}
            </span>
          </div>
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-[2px] flex items-center gap-2.5 text-sm font-medium border transition-colors ${
                  active
                    ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[#B7CEBC]"
                    : "bg-transparent text-[var(--ink-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-2.5">
          {headerMeta.lanIp && (
            <div className="px-2.5 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px] flex items-center gap-2 text-xs font-mono-num text-[var(--ink-secondary)]">
              <Server size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{headerMeta.lanIp}</span>
            </div>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleLogout()}
            className="w-full"
          >
            <LogOut size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Keluar ({user.username})</span>
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="md:hidden w-7 h-7 rounded-[2px] bg-[var(--sage-primary)] border border-[#243F2C] text-white font-mono-num text-xs font-semibold flex items-center justify-center shrink-0"
            >
              PR
            </span>
            <h1 className="text-base font-semibold text-[var(--ink-primary)] truncate">
              {currentNav.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerMeta.batteryPercent !== null && (
              <StatusBadge tone="sage">
                <Battery size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono-num">{headerMeta.batteryPercent}%</span>
              </StatusBadge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleLogout()}
              className="md:hidden"
              aria-label="Keluar"
            >
              <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Keluar</span>
            </Button>
          </div>
        </header>

        {/* Main Content Area (bottom padding reserves space for mobile bottom nav) */}
        <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-8">
          {activeTab === "dashboard" && <DashboardView onHeaderMeta={setHeaderMeta} />}
          {activeTab === "docker" && <DockerView />}
          {activeTab === "files" && <FilesView />}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (< 768px) */}
      <nav
        aria-label="Navigasi mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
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
    </div>
  );
}
