import { useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type {
  AppLink,
  AppsConfig,
  AppsUsageResponse,
  DiscoveredDockerConfig,
} from "../../lib/types";
import { formatBytes } from "../../lib/format";
import { Button, Panel, pushToast, StateView, StatusBadge } from "../../components/ui";

interface QuickAppsPanelProps {
  apps: AppLink[];
  appsUsage: AppsUsageResponse | null;
  onDetected: () => void;
}

export function QuickAppsPanel({ apps, appsUsage, onDetected }: QuickAppsPanelProps) {
  const [detecting, setDetecting] = useState(false);

  const handleQuickDetect = async () => {
    setDetecting(true);
    try {
      const disc = await apiRequest<DiscoveredDockerConfig>("/api/docker/discover");
      if (disc.suggested_apps.length === 0) {
        pushToast("info", "Tidak ada container Docker yang terdeteksi untuk ditambahkan.");
        return;
      }
      const nextCfg: AppsConfig = {
        apps: disc.suggested_apps,
        protected_containers: disc.suggested_protected,
      };
      await apiRequest("/api/system/apps", {
        method: "PUT",
        body: JSON.stringify(nextCfg),
      });
      pushToast("success", `${disc.suggested_apps.length} layanan otomatis terdeteksi & disimpan.`);
      onDetected();
    } catch (err) {
      pushToast(
        "error",
        err instanceof ApiError ? err.message : "Gagal mendeteksi layanan Docker.",
      );
    } finally {
      setDetecting(false);
    }
  };

  return (
    <Panel
      title="Aplikasi & Layanan"
      subtitle="Pintasan cepat beserta pemakaian CPU, RAM, & Storage container"
      actions={
        appsUsage && !appsUsage.docker_available ? (
          <StatusBadge tone="neutral">Docker nonaktif</StatusBadge>
        ) : apps.length === 0 ? (
          <Button
            variant="primary"
            size="sm"
            disabled={detecting}
            onClick={() => void handleQuickDetect()}
          >
            <Sparkles size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{detecting ? "Mendeteksi..." : "Auto-Detect Docker"}</span>
          </Button>
        ) : undefined
      }
    >
      {apps.length === 0 ? (
        <StateView
          kind="empty"
          title="Belum ada kartu layanan"
          description="Klik Auto-Detect Docker di atas untuk otomatis menampilkan aplikasi yang sedang berjalan, atau atur manual di Settings."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {apps.map((app) => {
            const metric = appsUsage?.usage[app.name];
            const dockerReady = appsUsage?.docker_available ?? false;
            const isRunning = metric && metric.running_containers > 0;

            return (
              <a
                key={`${app.name}-${app.url}`}
                href={app.url}
                target="_blank"
                rel="noreferrer"
                className="app-link-card p-3.5 flex flex-col justify-between gap-3 no-underline"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[var(--ink-primary)]">
                        {app.name}
                      </span>
                      {app.tag && <StatusBadge tone="neutral">{app.tag}</StatusBadge>}
                      {dockerReady && metric && metric.matched_containers > 0 && (
                        <StatusBadge tone={isRunning ? "sage" : "rust"}>
                          {metric.running_containers}/{metric.matched_containers} aktif
                        </StatusBadge>
                      )}
                    </div>
                    {app.description && (
                      <p className="text-xs text-[var(--ink-secondary)] mt-1 truncate">
                        {app.description}
                      </p>
                    )}
                    <p className="text-xs font-mono-num text-[var(--sage-ink)] mt-1 truncate">
                      {app.url}
                    </p>
                  </div>
                  <ExternalLink
                    size={15}
                    strokeWidth={1.75}
                    className="text-[var(--ink-secondary)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                </div>

                {/* Per-app live CPU / RAM / MEM / Disk strip */}
                <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-4 gap-2 font-mono-num text-xs">
                  {!dockerReady ? (
                    <span className="col-span-4 text-[var(--ink-secondary)]">
                      Stats container tersedia saat Docker aktif
                    </span>
                  ) : !metric || metric.matched_containers === 0 ? (
                    <span className="col-span-4 text-[var(--ink-secondary)]">
                      Belum ada container cocok di apps.json
                    </span>
                  ) : (
                    <>
                      <div>
                        <span className="block text-[var(--ink-primary)] font-semibold">
                          {metric.cpu_percent.toFixed(1)}%
                        </span>
                        <span className="text-[var(--ink-secondary)]">CPU</span>
                      </div>
                      <div>
                        <span className="block text-[var(--ink-primary)] font-semibold">
                          {formatBytes(metric.memory_used_bytes)}
                        </span>
                        <span className="text-[var(--ink-secondary)]">RAM</span>
                      </div>
                      <div>
                        <span className="block text-[var(--ink-primary)] font-semibold">
                          {metric.memory_percent_of_host.toFixed(1)}%
                        </span>
                        <span className="text-[var(--ink-secondary)]">MEM</span>
                      </div>
                      <div>
                        <span className="block text-[var(--ink-primary)] font-semibold">
                          {metric.disk_used_bytes > 0 ? formatBytes(metric.disk_used_bytes) : "-"}
                        </span>
                        <span className="text-[var(--ink-secondary)]">Disk</span>
                      </div>
                    </>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
