import { useCallback, useEffect, useState } from "react";
import { Activity, Battery, Container, FolderArchive, LogOut } from "lucide-react";
import { apiRequest, setUnauthorizedHandler } from "./lib/api";
import type { AuthUser } from "./lib/types";
import { Button } from "./components/ui/Button";
import { StateView } from "./components/ui/StateView";
import { StatusBadge } from "./components/ui/StatusBadge";
import { LoginView } from "./features/auth/LoginView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { DockerView } from "./features/docker/DockerView";

type TabId = "dashboard" | "docker" | "files";

const NAV_ITEMS: { id: TabId; label: string; icon: typeof Activity }[] = [
  { id: "dashboard", label: "Dashboard", icon: Activity },
  { id: "docker", label: "Docker", icon: Container },
  { id: "files", label: "Files", icon: FolderArchive },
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

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Compact Top Header (56px) */}
      <header className="sticky top-0 z-30 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
        <div className="max-w-[1120px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              PaneRust
            </span>
            {headerMeta.hostname && (
              <span className="hidden md:inline text-xs font-mono-num text-[var(--ink-secondary)] truncate">
                {headerMeta.hostname} ({headerMeta.lanIp})
              </span>
            )}
          </div>

          {/* Desktop & Tablet Horizontal Tabs */}
          <nav
            aria-label="Navigasi utama"
            className="hidden sm:flex items-center gap-1 h-full"
          >
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`h-full px-3.5 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? "border-[var(--sage-primary)] text-[var(--sage-ink)] bg-[var(--sage-soft)]/50"
                      : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {headerMeta.batteryPercent !== null && (
              <StatusBadge tone="sage">
                <Battery size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono-num">{headerMeta.batteryPercent}%</span>
              </StatusBadge>
            )}
            <Button variant="ghost" size="sm" onClick={() => void handleLogout()}>
              <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Keluar</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content (bottom padding reserves space for mobile fixed bottom nav) */}
      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 py-5 pb-24 sm:pb-8">
        {activeTab === "dashboard" && <DashboardView onHeaderMeta={setHeaderMeta} />}
        {activeTab === "docker" && <DockerView />}
        {activeTab === "files" && (
          <StateView
            kind="empty"
            title="Backup File Manager (Fase 2)"
            description="Modul upload streaming dan download Range sedang disiapkan pada fase berikutnya."
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation (< 640px) */}
      <nav
        aria-label="Navigasi mobile"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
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
