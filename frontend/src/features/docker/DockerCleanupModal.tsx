import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import type { DockerDiskUsage, DockerPruneRequest, DockerPruneResult } from "../../lib/types";
import { AlertBanner, Button, Modal, pushToast, StatusBadge } from "../../components/ui";

interface DockerCleanupModalProps {
  open: boolean;
  usage: DockerDiskUsage | null;
  onCleaned: () => void;
  onClose: () => void;
}

export function DockerCleanupModal({
  open,
  usage,
  onCleaned,
  onClose,
}: DockerCleanupModalProps) {
  const [buildCache, setBuildCache] = useState(true);
  const [imagesMode, setImagesMode] = useState<"none" | "dangling" | "all">("dangling");
  const [stoppedContainers, setStoppedContainers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBuildCache((usage?.build_cache.reclaimable_bytes ?? 0) > 0);
      setImagesMode((usage?.images.reclaimable_bytes ?? 0) > 0 ? "dangling" : "none");
      setStoppedContainers(false);
      setError(null);
    }
  }, [open, usage]);

  const nothingSelected = !buildCache && imagesMode === "none" && !stoppedContainers;
  const unusedImagesCount = usage
    ? Math.max(0, usage.images.total_count - usage.images.active_count)
    : 0;
  const stoppedCount = usage
    ? Math.max(0, usage.containers.total_count - usage.containers.active_count)
    : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (nothingSelected || busy) return;
    setBusy(true);
    setError(null);
    const payload: DockerPruneRequest = {
      build_cache: buildCache,
      images: imagesMode,
      stopped_containers: stoppedContainers,
    };
    try {
      const res = await apiRequest<DockerPruneResult>("/api/docker/prune", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      pushToast(
        "success",
        `Docker cleanup complete: freed ${formatBytes(res.reclaimed_bytes)} (${res.images_deleted} images, ${res.caches_deleted} caches, ${res.containers_deleted} containers).`,
      );
      onCleaned();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to clean Docker disk space.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Clean Docker Disk Space"
      titleId="docker-cleanup-title"
      busy={busy}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          Choose which unused Docker resources to remove. Running containers, persistent volumes,
          and protected containers are never deleted.
        </p>

        {/* Build Cache */}
        <label className="flex items-start justify-between gap-3 p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] cursor-pointer">
          <span className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={buildCache}
              disabled={busy}
              onChange={(e) => setBuildCache(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--sage-primary)]"
            />
            <span className="text-xs">
              <span className="block font-semibold text-[var(--ink-primary)]">
                Build Cache
              </span>
              <span className="block text-[var(--ink-secondary)] mt-0.5">
                Removes old BuildKit layers from previous image builds.
              </span>
            </span>
          </span>
          <StatusBadge tone="neutral">
            <span className="font-mono-num">
              {formatBytes(usage?.build_cache.reclaimable_bytes ?? 0)}
            </span>
          </StatusBadge>
        </label>

        {/* Images Mode */}
        <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--ink-primary)]">Unused Images</p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {unusedImagesCount} inactive image{unusedImagesCount === 1 ? "" : "s"}
              </p>
            </div>
            <StatusBadge tone="neutral">
              <span className="font-mono-num">
                {formatBytes(usage?.images.reclaimable_bytes ?? 0)}
              </span>
            </StatusBadge>
          </div>

          <div className="space-y-1.5 pt-1">
            {(
              [
                {
                  value: "none",
                  label: "Keep all images",
                  hint: "Do not delete any images.",
                },
                {
                  value: "dangling",
                  label: "Dangling images only (<none>)",
                  hint: "Safe default: removes untagged orphan layers left by rebuilds.",
                },
                {
                  value: "all",
                  label: "All unused images",
                  hint: "Removes every image not used by an existing container (max savings).",
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.value}
                className="flex items-start gap-2.5 text-xs cursor-pointer"
              >
                <input
                  type="radio"
                  name="prune-images-mode"
                  checked={imagesMode === opt.value}
                  disabled={busy}
                  onChange={() => setImagesMode(opt.value)}
                  className="mt-0.5 accent-[var(--sage-primary)]"
                />
                <span>
                  <span className="font-medium text-[var(--ink-primary)]">{opt.label}</span>
                  <span className="block text-[var(--ink-secondary)]">{opt.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Stopped Containers */}
        <label className="flex items-start justify-between gap-3 p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[4px] cursor-pointer">
          <span className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={stoppedContainers}
              disabled={busy}
              onChange={(e) => setStoppedContainers(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--sage-primary)]"
            />
            <span className="text-xs">
              <span className="block font-semibold text-[var(--ink-primary)]">
                Stopped Containers ({stoppedCount})
              </span>
              <span className="block text-[var(--ink-secondary)] mt-0.5">
                Removes exited containers (protected containers and volumes stay safe).
              </span>
            </span>
          </span>
          <StatusBadge tone="neutral">
            <span className="font-mono-num">
              {formatBytes(usage?.containers.reclaimable_bytes ?? 0)}
            </span>
          </StatusBadge>
        </label>

        {/* Live Preview of Affected Items */}
        {usage && (
          <div className="p-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] space-y-2 max-h-48 overflow-y-auto">
            <p className="text-xs font-semibold text-[var(--ink-primary)]">
              Preview ({nothingSelected ? "nothing selected" : "items matching selection"})
            </p>

            {imagesMode !== "none" && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[var(--ink-secondary)] uppercase tracking-wider">
                  Images
                </p>
                {usage.image_items.length === 0 ? (
                  <p className="text-xs text-[var(--ink-secondary)]">No images found.</p>
                ) : (
                  usage.image_items.map((img) => {
                    const willDelete =
                      !img.in_use && (imagesMode === "all" || (imagesMode === "dangling" && img.dangling));
                    return (
                      <div
                        key={img.id}
                        className="flex items-center justify-between gap-2 text-xs font-mono-num"
                      >
                        <span className="truncate text-[var(--ink-primary)]">
                          {img.tag} <span className="text-[var(--ink-secondary)]">({img.id})</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[var(--ink-secondary)]">
                            {formatBytes(img.size_bytes)}
                          </span>
                          <StatusBadge tone={willDelete ? "rust" : "neutral"}>
                            {willDelete ? "Will delete" : img.in_use ? "In use" : "Kept"}
                          </StatusBadge>
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {buildCache && (
              <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                <p className="text-[11px] font-medium text-[var(--ink-secondary)] uppercase tracking-wider">
                  Build Cache (top inactive layers)
                </p>
                {usage.build_cache_items.filter((c) => !c.in_use).slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 text-xs font-mono-num"
                  >
                    <span className="truncate text-[var(--ink-secondary)]">{c.description}</span>
                    <span className="shrink-0 text-[var(--rust-ink)]">
                      {formatBytes(c.size_bytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {stoppedContainers && (
              <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                <p className="text-[11px] font-medium text-[var(--ink-secondary)] uppercase tracking-wider">
                  Stopped Containers
                </p>
                {usage.container_items.filter((c) => c.state !== "running").length === 0 ? (
                  <p className="text-xs text-[var(--ink-secondary)]">No stopped containers.</p>
                ) : (
                  usage.container_items
                    .filter((c) => c.state !== "running")
                    .map((c) => (
                      <div
                        key={c.name}
                        className="flex items-center justify-between gap-2 text-xs font-mono-num"
                      >
                        <span className="truncate text-[var(--ink-primary)]">{c.name}</span>
                        <StatusBadge tone="rust">Will delete</StatusBadge>
                      </div>
                    ))
                )}
              </div>
            )}
          </div>
        )}

        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={nothingSelected || busy}>
            {!busy && <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
            <span>{busy ? "Cleaning..." : "Clean Selected"}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
