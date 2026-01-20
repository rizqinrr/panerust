import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "../../lib/api";
import type { TabId } from "../../lib/router";
import type {
  AppsConfig,
  AppsUsageResponse,
  BatteryStatus,
  ContainerInfo,
  ContainerStat,
  DockerDiskUsage,
  ListeningPort,
  SystemStats,
} from "../../lib/types";
import { DashboardSkeleton, StateView } from "../../components/ui";
import { DockerCleanupModal } from "../docker/DockerCleanupModal";
import { AllContainersPanel } from "./AllContainersPanel";
import { BatteryPanel } from "./BatteryPanel";
import { DiskPanel } from "./DiskPanel";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { PortsPanel } from "./PortsPanel";
import { QuickAppsPanel } from "./QuickAppsPanel";
import { ResourcePanel } from "./ResourcePanel";

interface DashboardViewProps {
  timezone: string;
  stats: SystemStats | null;
  battery: BatteryStatus | null;
  hostLoading: boolean;
  hostError: string | null;
  defaultPasswordActive: boolean;
  installedPluginsCount: number;
  onRefreshHost: (isInitial?: boolean) => Promise<void>;
  onBatteryUpdated: (next: BatteryStatus) => void;
  onNavigate: (tab: TabId) => void;
}

export function DashboardView({
  timezone,
  stats,
  battery,
  hostLoading,
  hostError,
  defaultPasswordActive,
  installedPluginsCount,
  onRefreshHost,
  onBatteryUpdated,
  onNavigate,
}: DashboardViewProps) {
  const [apps, setApps] = useState<AppsConfig | null>(null);
  const [appsUsage, setAppsUsage] = useState<AppsUsageResponse | null>(null);
  const [ports, setPorts] = useState<ListeningPort[]>([]);
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [containerStats, setContainerStats] = useState<Record<string, ContainerStat>>({});
  const [dockerDisk, setDockerDisk] = useState<DockerDiskUsage | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [dockerAvailable, setDockerAvailable] = useState(true);
  const [extrasError, setExtrasError] = useState<string | null>(null);

  const fetchExtras = useCallback(async () => {
    try {
      const [appsData, usageData, portsData] = await Promise.all([
        apiRequest<AppsConfig>("/api/system/apps"),
        apiRequest<AppsUsageResponse>("/api/system/apps/usage").catch(() => null),
        apiRequest<ListeningPort[]>("/api/system/ports").catch(() => []),
      ]);
      setApps(appsData);
      if (usageData) setAppsUsage(usageData);
      setPorts(portsData);

      try {
        const cList = await apiRequest<ContainerInfo[]>("/api/docker/containers");
        setContainers(cList);
        setDockerAvailable(true);
        const [cStats, dDisk] = await Promise.all([
          cList.some((c) => c.state === "running")
            ? apiRequest<Record<string, ContainerStat>>("/api/docker/stats").catch(() => ({}))
            : Promise.resolve({}),
          apiRequest<DockerDiskUsage>("/api/docker/disk").catch(() => null),
        ]);
        setContainerStats(cStats);
        if (dDisk) setDockerDisk(dDisk);
      } catch {
        setDockerAvailable(false);
        setContainers([]);
        setContainerStats({});
        setDockerDisk(null);
      }

      setExtrasError(null);
    } catch (err) {
      setExtrasError(err instanceof ApiError ? err.message : "Failed to load dashboard data.");
    }
  }, []);

  const refreshAll = useCallback(
    async (isInitial = false) => {
      await Promise.all([onRefreshHost(isInitial), fetchExtras()]);
    },
    [onRefreshHost, fetchExtras],
  );

  useEffect(() => {
    void fetchExtras();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchExtras();
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [fetchExtras]);

  const error = hostError ?? extrasError;

  if (hostLoading && !stats) {
    return <DashboardSkeleton />;
  }

  if (error && !stats) {
    return (
      <StateView
        kind="error"
        title="Failed to load dashboard"
        description={error}
        actionLabel="Try Again"
        onAction={() => void refreshAll(true)}
      />
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <p
          role="alert"
          className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[var(--rust-border)] rounded-[4px]"
        >
          Last refresh failed: {error}
        </p>
      )}

      {stats && <ResourcePanel stats={stats} onRefresh={() => void refreshAll(false)} />}

      <OnboardingChecklist
        defaultPasswordActive={defaultPasswordActive}
        dockerAvailable={dockerAvailable}
        installedPluginsCount={installedPluginsCount}
        onNavigate={onNavigate}
      />

      {apps && (
        <QuickAppsPanel
          apps={apps.apps}
          appsUsage={appsUsage}
          onDetected={() => void fetchExtras()}
        />
      )}

      <div className={`grid grid-cols-1 ${battery?.present ? "lg:grid-cols-2" : ""} gap-3 items-start`}>
        {stats && (
          <DiskPanel
            disks={stats.disks}
            dockerDisk={dockerDisk}
            onRequestCleanup={() => setCleanupOpen(true)}
          />
        )}
        {battery?.present && (
          <BatteryPanel battery={battery} onUpdated={onBatteryUpdated} />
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

      <DockerCleanupModal
        open={cleanupOpen}
        usage={dockerDisk}
        onCleaned={() => void refreshAll(false)}
        onClose={() => setCleanupOpen(false)}
      />
    </div>
  );
}
