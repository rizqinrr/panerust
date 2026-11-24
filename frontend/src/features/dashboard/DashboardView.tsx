import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "../../lib/api";
import type { TabId } from "../../lib/router";
import type {
  AppsConfig,
  AppsUsageResponse,
  BatteryStatus,
  ContainerInfo,
  ContainerStat,
  ListeningPort,
  SystemStats,
} from "../../lib/types";
import { StateView } from "../../components/ui/StateView";
import { AllContainersPanel } from "./AllContainersPanel";
import { BatteryPanel } from "./BatteryPanel";
import { DiskPanel } from "./DiskPanel";
import { PortsPanel } from "./PortsPanel";
import { QuickAppsPanel } from "./QuickAppsPanel";
import { ResourcePanel } from "./ResourcePanel";

interface DashboardViewProps {
  timezone: string;
  onHeaderMeta: (meta: {
    batteryPercent: number | null;
    selfRssBytes: number;
    selfCpuPercent: number;
  }) => void;
  onNavigate: (tab: TabId) => void;
}

export function DashboardView({
  timezone,
  onHeaderMeta,
  onNavigate,
}: DashboardViewProps) {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [apps, setApps] = useState<AppsConfig | null>(null);
  const [appsUsage, setAppsUsage] = useState<AppsUsageResponse | null>(null);
  const [ports, setPorts] = useState<ListeningPort[]>([]);
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [containerStats, setContainerStats] = useState<Record<string, ContainerStat>>({});
  const [dockerAvailable, setDockerAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      try {
        const [sysData, batData, appsData, usageData, portsData] = await Promise.all([
          apiRequest<SystemStats>("/api/system/stats"),
          apiRequest<BatteryStatus>("/api/battery"),
          apiRequest<AppsConfig>("/api/system/apps"),
          apiRequest<AppsUsageResponse>("/api/system/apps/usage").catch(() => null),
          apiRequest<ListeningPort[]>("/api/system/ports").catch(() => []),
        ]);
        setStats(sysData);
        setBattery(batData);
        setApps(appsData);
        if (usageData) setAppsUsage(usageData);
        setPorts(portsData);

        try {
          const cList = await apiRequest<ContainerInfo[]>("/api/docker/containers");
          setContainers(cList);
          setDockerAvailable(true);
          if (cList.some((c) => c.state === "running")) {
            const cStats = await apiRequest<Record<string, ContainerStat>>("/api/docker/stats").catch(
              () => ({}),
            );
            setContainerStats(cStats);
          } else {
            setContainerStats({});
          }
        } catch {
          setDockerAvailable(false);
          setContainers([]);
          setContainerStats({});
        }

        setError(null);
        onHeaderMeta({
          batteryPercent: batData.present ? batData.percent : null,
          selfRssBytes: sysData.self_rss_bytes,
          selfCpuPercent: sysData.self_cpu_percent,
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
        description="Membaca CPU, memori, jaringan, partisi disk, port aktif, dan container."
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
    <div className="space-y-3">
      {error && (
        <p
          role="alert"
          className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[4px]"
        >
          Pembaruan terakhir gagal: {error}
        </p>
      )}

      {stats && <ResourcePanel stats={stats} onRefresh={() => void fetchAll(false)} />}

      {apps && (
        <QuickAppsPanel
          apps={apps.apps}
          appsUsage={appsUsage}
          onDetected={() => void fetchAll(false)}
        />
      )}

      <div className={`grid grid-cols-1 ${battery?.present ? "lg:grid-cols-2" : ""} gap-3 items-start`}>
        {stats && <DiskPanel disks={stats.disks} />}
        {battery?.present && (
          <BatteryPanel
            battery={battery}
            onUpdated={(next) => {
              setBattery(next);
              if (stats) {
                onHeaderMeta({
                  batteryPercent: next.present ? next.percent : null,
                  selfRssBytes: stats.self_rss_bytes,
                  selfCpuPercent: stats.self_cpu_percent,
                });
              }
            }}
          />
        )}
      </div>

      <AllContainersPanel
        containers={containers}
        stats={containerStats}
        dockerAvailable={dockerAvailable}
        timezone={timezone}
        onOpenDocker={() => onNavigate("docker")}
      />

      <PortsPanel ports={ports} />
    </div>
  );
}
