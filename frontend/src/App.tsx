import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpCircle,
  Battery,
  Container,
  FolderArchive,
  LogOut,
  Server,
  Settings,
  X,
} from "lucide-react";
import { apiRequest, setUnauthorizedHandler } from "./lib/api";
import {
  checkGithubUpdate,
  dismissUpdateVersion,
  isUpdateDismissed,
  type UpdateReleaseInfo,
} from "./lib/updates";
import type { AuthUser, PublicSettings } from "./lib/types";
import { Button } from "./components/ui/Button";
import { ConfirmModal } from "./components/ui/ConfirmModal";
import { StateView } from "./components/ui/StateView";
import { StatusBadge } from "./components/ui/StatusBadge";
import { NavbarClock } from "./components/NavbarClock";
import { LoginView } from "./features/auth/LoginView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { DockerView } from "./features/docker/DockerView";
import { FilesView } from "./features/files/FilesView";
import { SettingsView } from "./features/settings/SettingsView";

type TabId = "dashboard" | "docker" | "files" | "settings";

const NAV_ITEMS: { id: TabId; path: string; label: string; title: string; icon: typeof Activity }[] = [
  { id: "dashboard", path: "/dashboard", label: "Dashboard", title: "Dashboard Server", icon: Activity },
  { id: "docker", path: "/docker", label: "Docker", title: "Container Docker", icon: Container },
  { id: "files", path: "/files", label: "Files", title: "Backup File Manager", icon: FolderArchive },
  { id: "settings", path: "/settings", label: "Settings", title: "Pengaturan & Sistem", icon: Settings },
];

function parseTabFromPath(pathname: string): TabId {
  const clean = pathname.replace(/\/+$/, "").toLowerCase();
  if (clean === "/docker") return "docker";
  if (clean === "/files") return "files";
  if (clean === "/settings") return "settings";
  return "dashboard";
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    parseTabFromPath(window.location.pathname),
  );
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateReleaseInfo | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [headerMeta, setHeaderMeta] = useState<{
    hostname: string;
    lanIp: string;
    batteryPercent: number | null;
  }>({ hostname: "", lanIp: "", batteryPercent: null });

  const navigateTab = useCallback((next: TabId) => {
    setActiveTab(next);
    const targetPath = `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab: next }, "", targetPath);
    }
  }, []);

  useEffect(() => {
    const initial = parseTabFromPath(window.location.pathname);
    if (window.location.pathname === "/" || window.location.pathname === "") {
      window.history.replaceState({ tab: initial }, "", `/${initial}`);
    }
    const onPopState = () => {
      setActiveTab(parseTabFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const nav = NAV_ITEMS.find((i) => i.id === activeTab);
    document.title = nav ? `PaneRust | ${nav.title}` : "PaneRust";
  }, [activeTab]);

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

  // Check GitHub Releases (12h browser cache) when authenticated & enabled
  useEffect(() => {
    if (!user || !user.check_updates) {
      setUpdateInfo(null);
      return;
    }
    let cancelled = false;
    void checkGithubUpdate(user.repo, user.version, false).then((info) => {
      if (cancelled || !info) return;
      setUpdateInfo(info);
      setBannerDismissed(isUpdateDismissed(info.latestVersion));
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const executeLogout = async () => {
    setLogoutBusy(true);
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore logout network error
    } finally {
      setLogoutBusy(false);
      setLogoutModalOpen(false);
      setUser(null);
    }
  };

  const handleTimezoneChange = async (tz: string) => {
    setUser((prev) => (prev ? { ...prev, timezone: tz } : prev));
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/preferences", {
        method: "PATCH",
        body: JSON.stringify({ timezone: tz }),
      });
      setUser((prev) => (prev ? { ...prev, timezone: updated.timezone } : prev));
    } catch {
      // Revert silently on next refresh if failed
    }
  };

  const handleSettingsSynced = (next: PublicSettings) => {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            username: next.username,
            email: next.email,
            timezone: next.timezone,
            check_updates: next.check_updates,
          }
        : prev,
    );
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
  const showUpdateBanner = Boolean(updateInfo?.hasUpdate && !bannerDismissed);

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
              v{user.version} · {headerMeta.hostname || "home-server"}
            </span>
          </div>
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            const hasSettingsDot = id === "settings" && Boolean(updateInfo?.hasUpdate);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => navigateTab(id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-[2px] flex items-center justify-between gap-2 text-sm font-medium border transition-colors ${
                  active
                    ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[#B7CEBC]"
                    : "bg-transparent text-[var(--ink-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </span>
                {hasSettingsDot && (
                  <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded-[2px] bg-[var(--sage-primary)] text-white">
                    New
                  </span>
                )}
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
            onClick={() => setLogoutModalOpen(true)}
            className="w-full"
          >
            <LogOut size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Keluar ({user.username})</span>
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Compact Top Bar with Live Date & Clock */}
        <header className="sticky top-0 z-30 min-h-14 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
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
            <NavbarClock
              timezone={user.timezone}
              onChangeTimezone={(tz) => void handleTimezoneChange(tz)}
            />
            {headerMeta.batteryPercent !== null && (
              <StatusBadge tone="sage">
                <Battery size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono-num">{headerMeta.batteryPercent}%</span>
              </StatusBadge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLogoutModalOpen(true)}
              className="md:hidden !px-2"
              aria-label="Keluar"
            >
              <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-8 space-y-4">
          {showUpdateBanner && updateInfo && (
            <div
              role="status"
              className="px-4 py-3 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sage-ink)]"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <ArrowUpCircle size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Pembaruan <strong>PaneRust v{updateInfo.latestVersion}</strong> tersedia (aktif:
                  v{user.version}). Konfigurasi kamu tetap aman saat update.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigateTab("settings")}
                >
                  Lihat Cara Update
                </Button>
                <button
                  type="button"
                  aria-label="Tutup notifikasi update"
                  onClick={() => {
                    dismissUpdateVersion(updateInfo.latestVersion);
                    setBannerDismissed(true);
                  }}
                  className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {activeTab === "dashboard" && <DashboardView onHeaderMeta={setHeaderMeta} />}
          {activeTab === "docker" && <DockerView />}
          {activeTab === "files" && <FilesView />}
          {activeTab === "settings" && (
            <SettingsView
              onSettingsSynced={handleSettingsSynced}
              updateInfo={updateInfo}
              onUpdateChecked={(info) => {
                setUpdateInfo(info);
                if (info) setBannerDismissed(false);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (< 768px) */}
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
                onClick={() => navigateTab(id)}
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

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        open={logoutModalOpen}
        title="Keluar dari PaneRust?"
        description="Sesi login kamu di browser ini akan diakhiri dan kamu perlu memasukkan username/email serta password lagi untuk masuk."
        confirmLabel="Ya, Keluar"
        danger
        busy={logoutBusy}
        onConfirm={() => void executeLogout()}
        onClose={() => setLogoutModalOpen(false)}
      />
    </div>
  );
}
