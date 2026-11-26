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
      message: "Memulai unduhan versi baru...",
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
              setErrorMsg(st.message || "Pembaruan gagal, rollback dilakukan.");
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
            message: "Merestart layanan PaneRust...",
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
            "Server membutuhkan waktu lebih lama untuk restart. Muat ulang halaman secara manual.",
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
          : "Gagal menjalankan pembaruan otomatis. Gunakan perintah manual di bawah.",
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
      ? "Memverifikasi SHA256..."
      : progress?.stage === "installing"
        ? "Memasang binary..."
        : progress?.stage === "restarting"
          ? "Merestart layanan..."
          : "Mengunduh...";

  return (
    <>
      <Modal
        open={open}
        title="Status Pembaruan PaneRust"
        titleId="update-modal-title"
        busy={updating}
        onClose={updating ? () => {} : onClose}
      >
        <div className="space-y-4">
          {updating && progress ? (
            <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-[8px] space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Mengunduh versi baru {updateInfo ? `v${updateInfo.latestVersion}` : ""}
                </h4>
                <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
                  Panel tetap berjalan selama binary baru diunduh. Layanan baru akan restart
                  setelah unduhan dan verifikasi SHA256 selesai.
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
              Tidak dapat menghubungi GitHub Releases saat ini. Pastikan browser memiliki akses
              internet atau cek halaman Releases secara manual.
            </AlertBanner>
          ) : updateInfo.hasUpdate ? (
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[6px] space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[var(--sage-ink)] inline-flex items-center gap-2">
                  <ArrowUpCircle size={16} aria-hidden="true" />
                  <span>Versi baru tersedia: v{updateInfo.latestVersion}</span>
                </span>
                <StatusBadge tone="sage">Aktif: v{currentVersion}</StatusBadge>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Pembaruan hanya mengganti binary dengan verifikasi SHA256. File{" "}
                <code className="font-mono-num">.env</code>,{" "}
                <code className="font-mono-num">settings.json</code>,{" "}
                <code className="font-mono-num">apps.json</code>, dan folder{" "}
                <code className="font-mono-num">plugins/</code> tetap aman.
              </p>
            </div>
          ) : (
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[6px] flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-semibold text-[var(--sage-ink)] inline-flex items-center gap-2">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>PaneRust sudah menggunakan versi terbaru</span>
              </span>
              <StatusBadge tone="sage">v{currentVersion}</StatusBadge>
            </div>
          )}

          {errorMsg && <AlertBanner tone="error">{errorMsg}</AlertBanner>}

          {!updating && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                Perintah pembaruan manual via terminal SSH:
              </p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs">
                <code>sudo /opt/panerust/update.sh</code>
                <CopyButton value="sudo /opt/panerust/update.sh" label="Salin perintah update" />
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noreferrer"
              title="Lihat rilis di GitHub"
              aria-label="Lihat rilis di GitHub"
              className="w-9 h-9 rounded-[4px] inline-flex items-center justify-center border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95 transition-all"
            >
              <GithubIcon size={17} />
            </a>

            <div className="flex items-center gap-2">
              {updateInfo?.hasUpdate && !updating && (
                <Button variant="primary" size="sm" onClick={() => setConfirmOpen(true)}>
                  <ArrowUpCircle size={14} aria-hidden="true" />
                  <span>Perbarui Sekarang</span>
                </Button>
              )}
              <Button variant="ghost" size="sm" disabled={updating} onClick={onClose}>
                Tutup
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={confirmOpen}
        title={`Perbarui PaneRust ke v${updateInfo?.latestVersion ?? ""}?`}
        description="Binary baru akan diunduh, diverifikasi SHA256, lalu layanan panerust akan restart selama sekitar 3-5 detik. Konfigurasi kamu tidak akan tertimpa."
        confirmLabel="Ya, Perbarui Sekarang"
        busy={updating}
        onConfirm={() => void executeOneClickUpdate()}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
