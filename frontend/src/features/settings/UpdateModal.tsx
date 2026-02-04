import { useEffect, useRef, useState } from "react";
import { ArrowUpCircle, CheckCircle2, Loader2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import type { UpdateReleaseInfo } from "../../lib/updates";
import type { UpdateStatusResponse } from "../../lib/types";
import {
  AlertBanner,
  Button,
  ConfirmModal,
  CopyButton,
  GithubIcon,
  Modal,
  StatusBadge,
} from "../../components/ui";

interface UpdateModalProps {
  open: boolean;
  repo: string;
  currentVersion: string;
  updateInfo: UpdateReleaseInfo | null;
  onClose: () => void;
}

export function UpdateModal({
  open,
  repo,
  currentVersion,
  updateInfo,
  onClose,
}: UpdateModalProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<UpdateStatusResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      setConfirmOpen(false);
      setUpdating(false);
      setProgress(null);
      setErrorMsg(null);
    }
    return () => stopPolling();
  }, [open]);

  const executeOneClickUpdate = async () => {
    setUpdating(true);
    setErrorMsg(null);
    setProgress({
      stage: "downloading",
      downloaded_bytes: 0,
      total_bytes: 0,
      message: "Starting download of new version...",
    });

    try {
      await apiRequest<{ ok: boolean; message: string }>("/api/settings/update", {
        method: "POST",
      });
      setConfirmOpen(false);

      let sawRestarting = false;
      let attempts = 0;

      pollRef.current = window.setInterval(async () => {
        attempts += 1;
        try {
          const st = await apiRequest<UpdateStatusResponse>("/api/settings/update/status");
          if (st.version && st.version !== currentVersion) {
            stopPolling();
            window.location.reload();
            return;
          }
          if (st.stage !== "idle") {
            setProgress(st);
            if (st.stage === "restarting") {
              sawRestarting = true;
            }
            if (st.stage === "error") {
              stopPolling();
              setUpdating(false);
              setErrorMsg(st.message || "Update failed; rolled back to previous binary.");
              return;
            }
          } else if (sawRestarting) {
            stopPolling();
            window.location.reload();
            return;
          }
        } catch {
          // Server is restarting; mark restarting and wait for health check
          sawRestarting = true;
          setProgress((prev) => ({
            stage: "restarting",
            downloaded_bytes: prev?.total_bytes ?? 0,
            total_bytes: prev?.total_bytes ?? 0,
            message: "Restarting PaneRust service...",
          }));
          try {
            const health = await fetch("/api/health", { cache: "no-store" });
            if (health.ok) {
              stopPolling();
              window.location.reload();
              return;
            }
          } catch {
            // Still restarting
          }
        }

        if (attempts >= 90) {
          stopPolling();
          setUpdating(false);
          setErrorMsg(
            "Server is taking longer than expected to restart. Please reload the page manually.",
          );
        }
      }, 500);
    } catch (err) {
      setConfirmOpen(false);
      setUpdating(false);
      setProgress(null);
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Automatic update failed. Use the manual SSH command below.",
      );
    }
  };

  const releasesUrl = updateInfo?.url ?? `https://github.com/${repo}/releases`;
  const pct =
    progress && progress.total_bytes > 0
      ? Math.min(100, Math.round((progress.downloaded_bytes / progress.total_bytes) * 100))
      : progress?.stage === "verifying" ||
          progress?.stage === "installing" ||
          progress?.stage === "restarting"
        ? 100
        : 12;

  const stageLabel =
    progress?.stage === "verifying"
      ? "Verifying SHA256..."
      : progress?.stage === "installing"
        ? "Installing binary..."
        : progress?.stage === "restarting"
          ? "Restarting service..."
          : "Downloading...";

  return (
    <>
      <Modal
        open={open}
        title="PaneRust Update Status"
        titleId="update-modal-title"
        busy={updating}
        onClose={updating ? () => {} : onClose}
      >
        <div className="space-y-4">
          {updating && progress ? (
            <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-[4px] space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Downloading new version {updateInfo ? `v${updateInfo.latestVersion}` : ""}
                </h4>
                <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
                  The panel stays available while the new binary downloads. The service will
                  restart once the download and SHA256 verification finish.
                </p>
              </div>

              <div className="w-full h-2 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--ink-primary)] transition-[width] duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-secondary)] font-mono-num">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 size={13} className="animate-spin text-[var(--sage-primary)]" aria-hidden="true" />
                  <span>{stageLabel}</span>
                </span>
                <span>
                  {progress.total_bytes > 0
                    ? `${formatBytes(progress.downloaded_bytes)} / ${formatBytes(progress.total_bytes)}`
                    : `${pct}%`}
                </span>
              </div>
            </div>
          ) : updateInfo === null ? (
            <AlertBanner tone="error">
              Unable to reach GitHub Releases right now. Check your internet connection or view
              the Releases page manually.
            </AlertBanner>
          ) : updateInfo.hasUpdate ? (
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[var(--sage-border)] rounded-[4px] space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[var(--sage-ink)] inline-flex items-center gap-2">
                  <ArrowUpCircle size={16} aria-hidden="true" />
                  <span>New version available: v{updateInfo.latestVersion}</span>
                </span>
                <StatusBadge tone="sage">Current: v{currentVersion}</StatusBadge>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Updates only replace the binary after SHA256 verification.{" "}
                <code className="font-mono-num">.env</code>,{" "}
                <code className="font-mono-num">settings.json</code>,{" "}
                <code className="font-mono-num">apps.json</code>, and{" "}
                <code className="font-mono-num">plugins/</code> remain untouched.
              </p>
            </div>
          ) : (
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[var(--sage-border)] rounded-[4px] flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-semibold text-[var(--sage-ink)] inline-flex items-center gap-2">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>PaneRust is up to date</span>
              </span>
              <StatusBadge tone="sage">v{currentVersion}</StatusBadge>
            </div>
          )}

          {errorMsg && <AlertBanner tone="error">{errorMsg}</AlertBanner>}

          {!updating && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                Manual update command via SSH terminal:
              </p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs">
                <code>sudo /opt/panerust/update.sh</code>
                <CopyButton value="sudo /opt/panerust/update.sh" label="Copy update command" />
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noreferrer"
              title="View release on GitHub"
              aria-label="View release on GitHub"
              className="h-9 px-3 rounded-[2px] inline-flex items-center justify-center gap-1.5 border border-[var(--border-subtle)] text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95 transition-all"
            >
              <GithubIcon size={15} />
              <span>Release</span>
            </a>

            <div className="flex items-center gap-2">
              {updateInfo?.hasUpdate && !updating && (
                <Button variant="primary" size="sm" onClick={() => setConfirmOpen(true)}>
                  <ArrowUpCircle size={14} aria-hidden="true" />
                  <span>Update Now</span>
                </Button>
              )}
              <Button variant="ghost" size="sm" disabled={updating} onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={confirmOpen}
        title={`Update PaneRust to v${updateInfo?.latestVersion ?? ""}?`}
        description="The new binary will be downloaded, SHA256-verified, and the panerust service will restart for about 3 to 5 seconds. Your configuration files will not be overwritten."
        confirmLabel="Update Now"
        busy={updating}
        onConfirm={() => void executeOneClickUpdate()}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
