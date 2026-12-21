import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { AppsConfig, AppsUsageResponse, BatteryStatus, SystemStats } from "../../lib/types";
import { Button } from "../../components/ui/Button";
import { StateView } from "../../components/ui/StateView";
import { ResourcePanel } from "./ResourcePanel";
import { BatteryPanel } from "./BatteryPanel";
import { DiskPanel } from "./DiskPanel";
import { QuickAppsPanel } from "./QuickAppsPanel";
import { PowerPanel } from "./PowerPanel";

interface DashboardViewProps {
  onHeaderMeta: (meta: { hostname: string; lanIp: string; batteryPercent: number | null }) => void;
}

export function DashboardView({ onHeaderMeta }: DashboardViewProps) {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [apps, setApps] = useState<AppsConfig | null>(null);
  const [appsUsage, setAppsUsage] = useState<AppsUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      try {
        const [sysData, batData, appsData, usageData] = await Promise.all([
          apiRequest<SystemStats>("/api/system/stats"),
          apiRequest<BatteryStatus>("/api/battery"),
          apiRequest<AppsConfig>("/api/system/apps"),
          apiRequest<AppsUsageResponse>("/api/system/apps/usage").catch(() => null),
        ]);
        setStats(sysData);
        setBattery(batData);
        setApps(appsData);
        if (usageData) setAppsUsage(usageData);
        setError(null);
        onHeaderMeta({
          hostname: sysData.hostname,
          lanIp: sysData.lan_ip,
          batteryPercent: batData.percent,
        });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Gagal memuat telemetri server.");
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [onHeaderMeta],
  );

  useEffect(() => {
    void fetchAll(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchAll(false);
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [fetchAll]);

  if (loading && !stats) {
    return (
      <StateView
        kind="loading"
        title="Memuat telemetri server..."
        description="Membaca CPU, memori, partisi disk, baterai, dan resource aplikasi."
      />
    );
  }

  if (error && !stats) {
    return (
      <StateView
        kind="error"
        title="Gagal memuat dashboard"
        description={error}
        actionLabel="Coba Lagi"
        onAction={() => void fetchAll(true)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--ink-secondary)] font-mono-num">
          {stats ? `${stats.hostname} (${stats.lan_ip}) · Refresh otomatis 4d` : ""}
        </p>
        <Button variant="secondary" size="sm" onClick={() => void fetchAll(false)}>
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]"
        >
          Pembaruan terakhir gagal: {error}
        </p>
      )}

      {stats && <ResourcePanel stats={stats} />}

      {apps && <QuickAppsPanel apps={apps.apps} appsUsage={appsUsage} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {battery && (
          <BatteryPanel
            battery={battery}
            onUpdated={(next) => {
              setBattery(next);
              if (stats) {
                onHeaderMeta({
                  hostname: stats.hostname,
                  lanIp: stats.lan_ip,
                  batteryPercent: next.percent,
                });
              }
            }}
          />
        )}
        {stats && <DiskPanel disks={stats.disks} />}
      </div>

      <PowerPanel />
    </div>
  );
}
