import { useCallback, useEffect, useState } from "react";
import { ArrowUpCircle, X } from "lucide-react";
import { apiRequest, setUnauthorizedHandler } from "./lib/api";
import { NAV_ITEMS, parseTabFromPath, type TabId } from "./lib/router";
import {
  checkGithubUpdate,
  dismissUpdateVersion,
  isUpdateDismissed,
  type UpdateReleaseInfo,
} from "./lib/updates";
import type { AuthUser, PublicSettings } from "./lib/types";
import { Button, ConfirmModal, StateView } from "./components/ui";
import { MobileNav } from "./components/layout/MobileNav";
import { Sidebar } from "./components/layout/Sidebar";
import { TopBar } from "./components/layout/TopBar";
import { LoginView } from "./features/auth/LoginView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { DockerView } from "./features/docker/DockerView";
import { FilesView } from "./features/files/FilesView";
import { SettingsView } from "./features/settings/SettingsView";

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
    const onPopState = () => setActiveTab(parseTabFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const nav = NAV_ITEMS.find((i) => i.id === activeTab);
    document.title = nav ? `PaneRust | ${nav.title}` : "PaneRust";
  }, [activeTab]);

  const handleUnauthorized = useCallback(() => setUser(null), []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    apiRequest<AuthUser>("/api/auth/me")
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, [handleUnauthorized]);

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
      // Keep optimistic value; refreshes on next fetch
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
      <Sidebar
        activeTab={activeTab}
        version={user.version}
        username={user.username}
        hostname={headerMeta.hostname}
        lanIp={headerMeta.lanIp}
        hasUpdate={Boolean(updateInfo?.hasUpdate)}
        onNavigate={navigateTab}
        onRequestLogout={() => setLogoutModalOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          title={currentNav.title}
          timezone={user.timezone}
          batteryPercent={headerMeta.batteryPercent}
          onChangeTimezone={(tz) => void handleTimezoneChange(tz)}
          onRequestLogout={() => setLogoutModalOpen(true)}
        />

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
                <Button variant="primary" size="sm" onClick={() => navigateTab("settings")}>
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

      <MobileNav activeTab={activeTab} onNavigate={navigateTab} />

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
