import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpCircle, X } from "lucide-react";
import { apiRequest, ApiError, setUnauthorizedHandler } from "./lib/api";
import { NAV_ITEMS, parseRouteFromPath, type ParsedRoute, type TabId } from "./lib/router";
import {
  checkGithubUpdate,
  dismissUpdateVersion,
  isUpdateDismissed,
  type UpdateReleaseInfo,
} from "./lib/updates";
import type { AuthUser, BatteryStatus, PluginsListResponse, PublicSettings, SystemStats } from "./lib/types";
import { Button, ConfirmModal, StateView, ToastViewport } from "./components/ui";
import { MobileNav } from "./components/layout/MobileNav";
import { Sidebar } from "./components/layout/Sidebar";
import { TopBar } from "./components/layout/TopBar";
import { LoginView } from "./features/auth/LoginView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { DockerView } from "./features/docker/DockerView";
import { FilesView } from "./features/files/FilesView";
import { GuideView } from "./features/guide/GuideView";
import { PluginFrameView } from "./features/plugins/PluginFrameView";
import { PluginsView } from "./features/plugins/PluginsView";
import { SettingsView } from "./features/settings/SettingsView";

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [route, setRoute] = useState<ParsedRoute>(() =>
    parseRouteFromPath(window.location.pathname),
  );
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateReleaseInfo | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [pluginsData, setPluginsData] = useState<PluginsListResponse | null>(null);
  const [pluginsLoading, setPluginsLoading] = useState(false);
  const [pluginsError, setPluginsError] = useState<string | null>(null);
  const [headerMeta, setHeaderMeta] = useState<{
    batteryPercent: number | null;
    selfRssBytes: number;
    selfCpuPercent: number;
  }>({ batteryPercent: null, selfRssBytes: 0, selfCpuPercent: 0 });

  const navigate = useCallback((tab: TabId, pluginId: string | null = null) => {
    setRoute({ tab, pluginId });
    const targetPath = tab === "plugins" && pluginId ? `/plugins/${pluginId}` : `/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab, pluginId }, "", targetPath);
    }
  }, []);

  useEffect(() => {
    const initial = parseRouteFromPath(window.location.pathname);
    if (window.location.pathname === "/" || window.location.pathname === "") {
      window.history.replaceState(initial, "", `/${initial.tab}`);
    }
    const onPopState = () => setRoute(parseRouteFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const refreshPlugins = useCallback(async () => {
    setPluginsLoading(true);
    try {
      const res = await apiRequest<PluginsListResponse>("/api/plugins");
      setPluginsData(res);
      setPluginsError(null);
    } catch (err) {
      setPluginsError(err instanceof ApiError ? err.message : "Gagal memuat daftar plugin.");
    } finally {
      setPluginsLoading(false);
    }
  }, []);

  const handleUnauthorized = useCallback(() => setUser(null), []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    apiRequest<AuthUser>("/api/auth/me")
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!user) return;
    void refreshPlugins();
  }, [user, refreshPlugins]);

  useEffect(() => {
    if (!user) return;
    const syncHostMeta = async () => {
      try {
        const [sys, bat] = await Promise.all([
          apiRequest<SystemStats>("/api/system/stats"),
          apiRequest<BatteryStatus>("/api/battery"),
        ]);
        setHeaderMeta({
          batteryPercent: bat.present ? bat.percent : null,
          selfRssBytes: sys.self_rss_bytes,
          selfCpuPercent: sys.self_cpu_percent,
        });
      } catch {
        // Keep previous meta on transient poll failure
      }
    };
    void syncHostMeta();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncHostMeta();
      }
    }, 10000);
    return () => window.clearInterval(id);
  }, [user]);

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

  const activeUiPlugins = useMemo(
    () => (pluginsData?.plugins ?? []).filter((p) => p.enabled && p.has_ui),
    [pluginsData],
  );

  const selectedPlugin = useMemo(
    () => (pluginsData?.plugins ?? []).find((p) => p.id === route.pluginId) ?? null,
    [pluginsData, route.pluginId],
  );

  const pageTitle = useMemo(() => {
    if (route.tab === "guide") return "Panduan Setup Server";
    if (route.tab === "plugins" && route.pluginId && selectedPlugin) {
      return `Plugin: ${selectedPlugin.name}`;
    }
    const nav = NAV_ITEMS.find((i) => i.id === route.tab);
    return nav?.title ?? "Dashboard Server";
  }, [route, selectedPlugin]);

  useEffect(() => {
    document.title = `PaneRust | ${pageTitle}`;
  }, [pageTitle]);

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
            default_password_active: next.default_password_active,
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

  const showUpdateBanner = Boolean(updateInfo?.hasUpdate && !bannerDismissed);

  return (
    <div className="min-h-dvh flex bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <Sidebar
        activeTab={route.tab}
        activePluginId={route.pluginId}
        activePlugins={activeUiPlugins}
        version={user.version}
        repo={user.repo}
        username={user.username}
        selfRssBytes={headerMeta.selfRssBytes}
        selfCpuPercent={headerMeta.selfCpuPercent}
        hasUpdate={Boolean(updateInfo?.hasUpdate)}
        onNavigate={navigate}
        onRequestLogout={() => setLogoutModalOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          title={pageTitle}
          timezone={user.timezone}
          batteryPercent={headerMeta.batteryPercent}
          onChangeTimezone={(tz) => void handleTimezoneChange(tz)}
          onRequestLogout={() => setLogoutModalOpen(true)}
        />

        <main className="flex-1 w-full px-3 sm:px-5 py-3.5 pb-24 md:pb-6 space-y-3">
          {user.default_password_active && (
            <div
              role="alert"
              className="px-4 py-3 bg-[var(--amber-soft)] border border-[#E4CFA3] rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--amber-ink)]"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <AlertTriangle size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Kamu masih menggunakan password bawaan (<strong>admin</strong>). Segera ganti
                  password admin demi keamanan server.
                </span>
              </div>
              {route.tab !== "settings" && (
                <Button variant="secondary" size="sm" onClick={() => navigate("settings")}>
                  Ganti Password
                </Button>
              )}
            </div>
          )}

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
                <Button variant="primary" size="sm" onClick={() => navigate("settings")}>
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

          {route.tab === "dashboard" && (
            <DashboardView
              timezone={user.timezone}
              onHeaderMeta={setHeaderMeta}
              onNavigate={navigate}
            />
          )}
          {route.tab === "guide" && (
            <GuideView
              defaultPasswordActive={user.default_password_active}
              onNavigate={navigate}
            />
          )}
          {route.tab === "docker" && <DockerView />}
          {route.tab === "files" && <FilesView />}
          {route.tab === "plugins" && !route.pluginId && (
            <PluginsView
              data={pluginsData}
              loading={pluginsLoading}
              error={pluginsError}
              onRefresh={() => void refreshPlugins()}
              onOpenPlugin={(id) => navigate("plugins", id)}
            />
          )}
          {route.tab === "plugins" && route.pluginId && (
            <PluginFrameView
              plugin={selectedPlugin}
              onBack={() => navigate("plugins", null)}
            />
          )}
          {route.tab === "settings" && (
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

      <MobileNav activeTab={route.tab} onNavigate={navigate} />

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

      <ToastViewport />
    </div>
  );
}
