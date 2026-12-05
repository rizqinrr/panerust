import { useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import { checkGithubUpdate, type UpdateReleaseInfo } from "../../lib/updates";
import type { PublicSettings } from "../../lib/types";
import { Button, Panel, SelectField, StatusBadge } from "../../components/ui";
import { TIMEZONE_OPTIONS } from "../../components/layout/NavbarClock";
import { UpdateModal } from "./UpdateModal";

interface PreferencesSectionProps {
  settings: PublicSettings;
  updateInfo: UpdateReleaseInfo | null;
  onUpdated: (next: PublicSettings) => void;
  onUpdateChecked: (info: UpdateReleaseInfo | null) => void;
}

export function PreferencesSection({
  settings,
  updateInfo,
  onUpdated,
  onUpdateChecked,
}: PreferencesSectionProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handlePreferenceChange = async (patch: { timezone?: string; check_updates?: boolean }) => {
    setBusy(true);
    setMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onUpdated(updated);
      setMsg("Preferensi berhasil disimpan.");
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Gagal menyimpan preferensi.");
    } finally {
      setBusy(false);
    }
  };

  const handleManualUpdateCheck = async () => {
    setCheckingUpdate(true);
    const info = await checkGithubUpdate(settings.repo, settings.version, true);
    onUpdateChecked(info);
    setCheckingUpdate(false);
    setUpdateModalOpen(true);
  };

  const copyUpdateCmd = async () => {
    const ok = await copyToClipboard("sudo /opt/panerust/update.sh");
    if (ok) {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <Panel
        title="Zona Waktu & Preferensi"
        subtitle="Sinkron untuk tampilan jam di navbar desktop maupun HP"
      >
        <div className="space-y-4">
          <SelectField
            id="set-timezone"
            label="Zona Waktu Default"
            value={settings.timezone}
            disabled={busy}
            onChange={(e) => void handlePreferenceChange({ timezone: e.target.value })}
          >
            {TIMEZONE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </SelectField>

          <label
            htmlFor="set-check-updates"
            className="flex items-start gap-3 p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px]"
          >
            <input
              id="set-check-updates"
              type="checkbox"
              checked={settings.check_updates}
              disabled={busy}
              onChange={(e) => void handlePreferenceChange({ check_updates: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[var(--sage-primary)]"
            />
            <span className="text-xs text-[var(--ink-primary)] leading-relaxed">
              <strong>Cek rilis baru otomatis (via browser)</strong>
              <span className="block text-[var(--ink-secondary)] mt-0.5">
                Cek GitHub Releases tiap 12 jam di browser tanpa membebani RAM server. Matikan jika
                ingin mode offline penuh.
              </span>
            </span>
          </label>

          {msg && (
            <p role="status" className="text-xs font-medium text-[var(--sage-ink)]">
              {msg}
            </p>
          )}
        </div>
      </Panel>

      <Panel
        title="Versi & Pembaruan PaneRust"
        subtitle={`Repositori: ${settings.repo}`}
        actions={<StatusBadge tone="sage">v{settings.version}</StatusBadge>}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--ink-secondary)]">
              {updateInfo?.hasUpdate ? (
                <span className="text-[var(--sage-ink)] font-semibold">
                  Versi baru v{updateInfo.latestVersion} tersedia!
                </span>
              ) : updateInfo ? (
                <span>Kamu sudah memakai versi terbaru (v{settings.version}).</span>
              ) : (
                <span>Belum ada rilis publik terdeteksi atau jaringan offline.</span>
              )}
            </p>
            <Button
              variant="secondary"
              size="sm"
              disabled={checkingUpdate}
              onClick={() => void handleManualUpdateCheck()}
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                className={checkingUpdate ? "animate-spin" : ""}
                aria-hidden="true"
              />
              <span>{checkingUpdate ? "Mengecek..." : "Cek Update"}</span>
            </Button>
          </div>

          {updateInfo?.hasUpdate && (
            <div className="p-3 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[2px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sage-ink)]">
                  Update aman tanpa menimpa .env, settings.json, &amp; apps.json:
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setUpdateModalOpen(true)}
                  >
                    Perbarui Sekarang
                  </Button>
                  <a
                    href={updateInfo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sage-ink)] underline"
                  >
                    <span>Releases</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num text-xs">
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
          )}
        </div>
      </Panel>

      <UpdateModal
        open={updateModalOpen}
        repo={settings.repo}
        currentVersion={settings.version}
        updateInfo={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
      />
    </div>
  );
}
