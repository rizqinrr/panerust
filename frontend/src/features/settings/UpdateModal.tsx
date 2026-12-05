import { useEffect, useState } from "react";
import { ArrowUpCircle, Check, CheckCircle2, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import type { UpdateReleaseInfo } from "../../lib/updates";
import { AlertBanner, Button, ConfirmModal, Modal, StatusBadge } from "../../components/ui";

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
  const [updateMsg, setUpdateMsg] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmOpen(false);
      setUpdating(false);
      setUpdateMsg(null);
    }
  }, [open]);

  const copyUpdateCmd = async () => {
    const ok = await copyToClipboard("sudo /opt/panerust/update.sh");
    if (ok) {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  const executeOneClickUpdate = async () => {
    setUpdating(true);
    setUpdateMsg(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>("/api/settings/update", {
        method: "POST",
      });
      setConfirmOpen(false);
      setUpdateMsg({
        kind: "success",
        text: `${res.message} Menunggu server aktif kembali...`,
      });

      let attempts = 0;
      const poll = window.setInterval(async () => {
        attempts += 1;
        try {
          const health = await fetch("/api/health", { cache: "no-store" });
          if (health.ok && attempts >= 2) {
            window.clearInterval(poll);
            window.location.reload();
          }
        } catch {
          // Server is restarting; keep polling
        }
        if (attempts >= 20) {
          window.clearInterval(poll);
          setUpdating(false);
          setUpdateMsg({
            kind: "error",
            text: "Server membutuhkan waktu lebih lama untuk restart. Muat ulang halaman secara manual.",
          });
        }
      }, 1500);
    } catch (err) {
      setConfirmOpen(false);
      setUpdating(false);
      setUpdateMsg({
        kind: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Gagal menjalankan pembaruan otomatis. Gunakan perintah manual di bawah.",
      });
    }
  };

  const releasesUrl = updateInfo?.url ?? `https://github.com/${repo}/releases`;

  return (
    <>
      <Modal
        open={open}
        title="Status Pembaruan PaneRust"
        titleId="update-modal-title"
        onClose={updating ? () => {} : onClose}
      >
        <div className="space-y-4">
          {updateInfo === null ? (
            <AlertBanner tone="error">
              Tidak dapat menghubungi GitHub Releases saat ini. Pastikan browser memiliki akses
              internet atau cek halaman Releases secara manual.
            </AlertBanner>
          ) : updateInfo.hasUpdate ? (
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[4px] space-y-2">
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
            <div className="p-3.5 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[4px] flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-semibold text-[var(--sage-ink)] inline-flex items-center gap-2">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>PaneRust sudah menggunakan versi terbaru</span>
              </span>
              <StatusBadge tone="sage">v{currentVersion}</StatusBadge>
            </div>
          )}

          {updateMsg && <AlertBanner tone={updateMsg.kind}>{updateMsg.text}</AlertBanner>}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[var(--ink-secondary)]">
              Perintah pembaruan manual via terminal SSH:
            </p>
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num text-xs">
              <code>sudo /opt/panerust/update.sh</code>
              <button
                type="button"
                onClick={() => void copyUpdateCmd()}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] text-xs font-medium shrink-0 cursor-pointer border transition-all active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7CC494] ${
                  copiedCmd
                    ? "bg-[#3D6348] border-[#6EA47E] text-white"
                    : "bg-[#243B2B] border-[#3D6348] text-[#EEF1EB] hover:bg-[#31513B]"
                }`}
              >
                {copiedCmd ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Copy size={12} aria-hidden="true" />
                )}
                <span>{copiedCmd ? "Disalin!" : "Salin"}</span>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-end gap-2">
            <a
              href={releasesUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <span>Lihat Releases</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            {updateInfo?.hasUpdate && (
              <Button
                variant="primary"
                size="sm"
                disabled={updating}
                onClick={() => setConfirmOpen(true)}
              >
                {updating ? (
                  <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUpCircle size={14} aria-hidden="true" />
                )}
                <span>{updating ? "Memperbarui..." : "Perbarui Sekarang"}</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={updating} onClick={onClose}>
              Tutup
            </Button>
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
