import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import type { ContainerInfo, ContainerStat, DockerDiskUsage } from "../../lib/types";
import { Button, ConfirmModal, SearchInput, StateView, StatusBadge } from "../../components/ui";
import { ContainerRow } from "./ContainerRow";
import { DockerCleanupModal } from "./DockerCleanupModal";
import { LogsModal } from "./LogsModal";

interface PendingAction {
  container: ContainerInfo;
  action: "start" | "stop" | "restart" | "remove";
}

export function DockerView() {
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, ContainerStat>>({});
  const [diskUsage, setDiskUsage] = useState<DockerDiskUsage | null>(null);
  const [storageOpen, setStorageOpen] = useState(false);
  const [storageTab, setStorageTab] = useState<"images" | "cache" | "volumes">("images");
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<{ id: string; action: string } | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [logsTarget, setLogsTarget] = useState<ContainerInfo | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const [stats, disk] = await Promise.all([
        apiRequest<Record<string, ContainerStat>>("/api/docker/stats"),
        apiRequest<DockerDiskUsage>("/api/docker/disk").catch(() => null),
      ]);
      setStatsMap(stats);
      if (disk) setDiskUsage(disk);
    } catch {
      // Keep previous stats silently if stats poll fails transiently
    }
  }, []);

  const fetchContainers = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      try {
        const list = await apiRequest<ContainerInfo[]>("/api/docker/containers");
        setContainers(list);
        setError(null);
        // Only query stats when Docker daemon is reachable (avoids 503 spam)
        void fetchStats();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Failed to load Docker containers.");
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [fetchStats],
  );

  useEffect(() => {
    void fetchContainers(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchContainers(false);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [fetchContainers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return containers;
    return containers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.image.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q),
    );
  }, [containers, query]);

  const runAction = async (
    container: ContainerInfo,
    action: "start" | "stop" | "restart" | "remove",
  ) => {
    setActionBusyId({ id: container.id, action });
    setActionError(null);
    try {
      await apiRequest(`/api/docker/containers/${encodeURIComponent(container.id)}/${action}`, {
        method: "POST",
      });
      setPendingAction(null);
      await fetchContainers(false);
      void fetchStats();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : `Failed to ${action} container.`);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRequestAction = (
    container: ContainerInfo,
    action: "start" | "stop" | "restart" | "remove",
  ) => {
    setActionError(null);
    setPendingAction({ container, action });
  };

  const runningCount = containers.filter((c) => c.state === "running").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">Containers</h2>
          {!loading && !error && (
            <StatusBadge tone="sage">
              <span className="font-mono-num">
                {runningCount} / {containers.length} running
              </span>
            </StatusBadge>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {diskUsage && (
            <Button
              variant={diskUsage.total_reclaimable_bytes > 0 ? "primary" : "secondary"}
              size="sm"
              onClick={() => setCleanupOpen(true)}
            >
              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>
                Clean Disk ({formatBytes(diskUsage.total_reclaimable_bytes)})
              </span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void fetchContainers(false);
              void fetchStats();
            }}
          >
            <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {diskUsage && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden">
          <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--ink-secondary)]">
              <HardDrive size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="font-medium text-[var(--ink-primary)]">Docker Storage:</span>
              <span className="font-mono-num">
                Images {formatBytes(diskUsage.images.total_bytes)} · Build Cache{" "}
                {formatBytes(diskUsage.build_cache.total_bytes)} · Volumes{" "}
                {formatBytes(diskUsage.volumes.total_bytes)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge tone={diskUsage.total_reclaimable_bytes > 0 ? "amber" : "sage"}>
                <span className="font-mono-num">
                  {formatBytes(diskUsage.total_reclaimable_bytes)} reclaimable
                </span>
              </StatusBadge>
              <button
                type="button"
                onClick={() => setStorageOpen((v) => !v)}
                aria-expanded={storageOpen}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer font-medium"
              >
                <span>Details</span>
                <ChevronDown
                  size={13}
                  className={`transition-transform ${storageOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {storageOpen && (
            <div className="border-t border-[var(--border-subtle)] p-3.5 bg-[var(--bg-canvas)]/60 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["images", `Images (${diskUsage.image_items.length})`],
                    ["cache", `Build Cache (${diskUsage.build_cache.total_count})`],
                    ["volumes", `Volumes (${diskUsage.volume_items.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStorageTab(key)}
                    className={`px-2.5 py-1 rounded-[2px] text-xs font-medium border cursor-pointer transition-colors ${
                      storageTab === key
                        ? "bg-[var(--sage-soft)] border-[var(--sage-border)] text-[var(--sage-ink)]"
                        : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {storageTab === "images" && (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {diskUsage.image_items.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)]">No Docker images.</p>
                  ) : (
                    diskUsage.image_items.map((img) => (
                      <div
                        key={img.id}
                        className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-[var(--ink-primary)] truncate">
                            {img.tag}
                          </span>
                          <span className="text-[var(--ink-secondary)]">{img.id}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[var(--ink-primary)]">
                            {formatBytes(img.size_bytes)}
                          </span>
                          <StatusBadge
                            tone={img.in_use ? "sage" : img.dangling ? "rust" : "amber"}
                          >
                            {img.in_use ? "In Use" : img.dangling ? "Dangling" : "Unused"}
                          </StatusBadge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {storageTab === "cache" && (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {diskUsage.build_cache_items.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)]">No build cache layers.</p>
                  ) : (
                    diskUsage.build_cache_items.map((c) => (
                      <div
                        key={c.id}
                        className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] flex items-center justify-between gap-2 text-xs font-mono-num"
                      >
                        <span className="truncate text-[var(--ink-primary)]">{c.description}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span>{formatBytes(c.size_bytes)}</span>
                          <StatusBadge tone={c.in_use ? "sage" : "neutral"}>
                            {c.in_use ? "Active" : "Reclaimable"}
                          </StatusBadge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {storageTab === "volumes" && (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {diskUsage.volume_items.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)]">No Docker volumes.</p>
                  ) : (
                    diskUsage.volume_items.map((v) => (
                      <div
                        key={v.name}
                        className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-[var(--ink-primary)] truncate">
                            {v.name}
                          </span>
                          <span className="text-[var(--ink-secondary)]">({v.driver})</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span>{formatBytes(v.size_bytes)}</span>
                          <StatusBadge tone={v.in_use ? "sage" : "neutral"}>
                            {v.in_use ? "In Use (Preserved)" : "Preserved"}
                          </StatusBadge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <SearchInput
        id="docker-search"
        srLabel="Search container name or image"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search container name, image, or state..."
      />

      {loading && containers.length === 0 ? (
        <StateView
          kind="loading"
          title="Loading Docker containers..."
          description="Connecting to /var/run/docker.sock on the host."
        />
      ) : error && containers.length === 0 ? (
        <StateView
          kind="error"
          title="Docker daemon unreachable"
          description={error}
          actionLabel="Try Again"
          onAction={() => void fetchContainers(true)}
        />
      ) : filtered.length === 0 ? (
        <StateView
          kind="empty"
          title={query ? "No matching containers" : "No Docker containers found"}
          description={
            query
              ? `No containers matched "${query}".`
              : "There are currently no containers registered in the Docker daemon."
          }
          actionLabel={query ? "Clear Search" : undefined}
          onAction={query ? () => setQuery("") : undefined}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => (
            <ContainerRow
              key={c.id}
              container={c}
              stat={statsMap[c.id]}
              busyAction={actionBusyId?.id === c.id ? actionBusyId.action : null}
              onRequestAction={handleRequestAction}
              onOpenLogs={setLogsTarget}
            />
          ))}
        </div>
      )}

      <ConfirmModal
        open={pendingAction !== null}
        title={
          pendingAction?.action === "start"
            ? `Start container ${pendingAction.container.name}?`
            : pendingAction?.action === "stop"
              ? `Stop container ${pendingAction.container.name}?`
              : pendingAction?.action === "remove"
                ? `Remove container ${pendingAction.container.name}?`
                : `Restart container ${pendingAction?.container.name ?? ""}?`
        }
        description={
          pendingAction?.action === "remove"
            ? pendingAction.container.protected
              ? `Container "${pendingAction.container.name}" is marked as a protected service. Removing it will stop and delete the container (persistent volumes remain untouched).`
              : `Container "${pendingAction.container.name}" will be stopped (if running) and removed from Docker. Persistent volumes will not be deleted.`
            : pendingAction?.container.protected && pendingAction.action !== "start"
              ? `Container "${pendingAction.container.name}" is marked as a protected service. Make sure this will not disrupt active applications.`
              : `This action will ${pendingAction?.action ?? ""} container "${pendingAction?.container.name ?? ""}".`
        }
        confirmLabel={
          pendingAction?.action === "start"
            ? "Start Container"
            : pendingAction?.action === "stop"
              ? "Stop Container"
              : pendingAction?.action === "remove"
                ? "Remove Container"
                : "Restart Container"
        }
        danger={
          pendingAction?.action === "stop" ||
          pendingAction?.action === "remove" ||
          (pendingAction?.container.protected && pendingAction.action !== "start")
        }
        requireExactText={
          pendingAction?.container.protected && pendingAction.action !== "start"
            ? pendingAction.container.name
            : undefined
        }
        busy={actionBusyId !== null}
        error={actionError}
        onConfirm={() => {
          if (pendingAction) {
            void runAction(pendingAction.container, pendingAction.action);
          }
        }}
        onClose={() => {
          setPendingAction(null);
          setActionError(null);
        }}
      />

      <LogsModal container={logsTarget} onClose={() => setLogsTarget(null)} />

      <DockerCleanupModal
        open={cleanupOpen}
        usage={diskUsage}
        onCleaned={() => {
          void fetchContainers(false);
          void fetchStats();
        }}
        onClose={() => setCleanupOpen(false)}
      />
    </div>
  );
}
