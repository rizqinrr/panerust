import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { ContainerInfo, ContainerStat } from "../../lib/types";
import { Button, ConfirmModal, SearchInput, StateView, StatusBadge } from "../../components/ui";
import { ContainerRow } from "./ContainerRow";
import { LogsModal } from "./LogsModal";

interface PendingAction {
  container: ContainerInfo;
  action: "start" | "stop" | "restart" | "remove";
}

export function DockerView() {
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, ContainerStat>>({});
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<{ id: string; action: string } | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [logsTarget, setLogsTarget] = useState<ContainerInfo | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const stats = await apiRequest<Record<string, ContainerStat>>("/api/docker/stats");
      setStatsMap(stats);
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
        setError(err instanceof ApiError ? err.message : "Gagal memuat daftar container Docker.");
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
      setActionError(err instanceof ApiError ? err.message : `Gagal menjalankan ${action}.`);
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
          <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">Daftar Container</h2>
          {!loading && !error && (
            <StatusBadge tone="sage">
              <span className="font-mono-num">
                {runningCount} / {containers.length} berjalan
              </span>
            </StatusBadge>
          )}
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void fetchContainers(false);
            void fetchStats();
          }}
        >
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Muat Ulang</span>
        </Button>
      </div>

      <SearchInput
        id="docker-search"
        srLabel="Cari nama atau image container"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari nama container, image, atau status..."
      />

      {loading && containers.length === 0 ? (
        <StateView
          kind="loading"
          title="Memuat daftar container Docker..."
          description="Menghubungi /var/run/docker.sock di host."
        />
      ) : error && containers.length === 0 ? (
        <StateView
          kind="error"
          title="Docker daemon tidak dapat diakses"
          description={error}
          actionLabel="Coba Lagi"
          onAction={() => void fetchContainers(true)}
        />
      ) : filtered.length === 0 ? (
        <StateView
          kind="empty"
          title={query ? "Tidak ada container yang cocok" : "Belum ada container Docker"}
          description={
            query
              ? `Pencarian "${query}" tidak menemukan container.`
              : "Tidak ada container terdaftar di Docker daemon saat ini."
          }
          actionLabel={query ? "Reset Pencarian" : undefined}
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
            ? `Jalankan container ${pendingAction.container.name}?`
            : pendingAction?.action === "stop"
              ? `Hentikan container ${pendingAction.container.name}?`
              : pendingAction?.action === "remove"
                ? `Hapus container ${pendingAction.container.name}?`
                : `Restart container ${pendingAction?.container.name ?? ""}?`
        }
        description={
          pendingAction?.action === "remove"
            ? pendingAction.container.protected
              ? `Container "${pendingAction.container.name}" ditandai sebagai layanan kritis (protected). Penghapusan akan menghentikan dan menghapus container ini (volume data permanen tetap aman).`
              : `Container "${pendingAction.container.name}" akan dihentikan (jika masih berjalan) dan dihapus dari Docker. Volume data permanen tidak ikut terhapus.`
            : pendingAction?.container.protected && pendingAction.action !== "start"
              ? `Container "${pendingAction.container.name}" ditandai sebagai layanan kritis (protected). Pastikan tidak mengganggu aplikasi yang sedang aktif.`
              : `Tindakan ini akan ${
                  pendingAction?.action === "start"
                    ? "menjalankan"
                    : pendingAction?.action === "stop"
                      ? "menghentikan"
                      : "memulai ulang"
                } container "${pendingAction?.container.name ?? ""}".`
        }
        confirmLabel={
          pendingAction?.action === "start"
            ? "Ya, Jalankan"
            : pendingAction?.action === "stop"
              ? "Ya, Hentikan"
              : pendingAction?.action === "remove"
                ? "Ya, Hapus Container"
                : "Ya, Restart"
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
    </div>
  );
}
