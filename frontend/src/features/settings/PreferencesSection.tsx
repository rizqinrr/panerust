import { useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { checkGithubUpdate, type UpdateReleaseInfo } from "../../lib/updates";
import type { PublicSettings } from "../../lib/types";
import {
  Button,
  CopyButton,
  GithubIcon,
  Panel,
  pushToast,
  SelectField,
  StatusBadge,
  TextInput,
} from "../../components/ui";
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
  const [publicUrl, setPublicUrl] = useState(settings.public_url ?? "");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  useEffect(() => {
    setPublicUrl(settings.public_url ?? "");
  }, [settings.public_url]);

  const handlePreferenceChange = async (patch: {
    timezone?: string;
    check_updates?: boolean;
    public_url?: string;
  }) => {
    setBusy(true);
    setMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onUpdated(updated);
      setMsg("Preferences saved.");
      pushToast("success", "Preferences saved.");
    } catch (err) {
      const text = err instanceof ApiError ? err.message : "Failed to save preferences.";
      setMsg(text);
      pushToast("error", text);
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <Panel
        title="Timezone & Preferences"
        subtitle="Synced with the navbar clock on both desktop and mobile"
      >
        <div className="space-y-4">
          <SelectField
            id="set-timezone"
            label="Default Timezone"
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

          <div className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextInput
                  id="set-public-url"
                  type="url"
                  mono
                  label="Public URL (optional)"
                  placeholder="https://panel.example.com or http://43.157.243.48:1111"
                  value={publicUrl}
                  disabled={busy}
                  onChange={(e) => setPublicUrl(e.target.value)}
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || publicUrl.trim() === (settings.public_url ?? "")}
                onClick={() => void handlePreferenceChange({ public_url: publicUrl.trim() })}
              >
                <Save size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Save</span>
              </Button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Used by Auto-Detect Docker and service links instead of the private VPC IP.
            </p>
          </div>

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
              <strong>Auto-check for new releases (browser-side)</strong>
              <span className="block text-[var(--ink-secondary)] mt-0.5">
                Checks GitHub Releases every 12 hours in your browser with zero server RAM impact.
                Disable for fully offline mode.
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
        title="PaneRust Version & Updates"
        subtitle={`Repository: ${settings.repo}`}
        actions={<StatusBadge tone="sage">v{settings.version}</StatusBadge>}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--ink-secondary)]">
              {updateInfo?.hasUpdate ? (
                <span className="text-[var(--sage-ink)] font-semibold">
                  New version v{updateInfo.latestVersion} is available!
                </span>
              ) : updateInfo ? (
                <span>You are running the latest version (v{settings.version}).</span>
              ) : (
                <span>No public release detected yet or offline.</span>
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
              <span>{checkingUpdate ? "Checking..." : "Check Updates"}</span>
            </Button>
          </div>

          {updateInfo?.hasUpdate && (
            <div className="p-3 bg-[var(--sage-soft)] border border-[var(--sage-border)] rounded-[2px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sage-ink)]">
                  Safe upgrade without overwriting .env, settings.json, or apps.json:
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setUpdateModalOpen(true)}
                  >
                    Update Now
                  </Button>
                  <a
                    href={updateInfo.url}
                    target="_blank"
                    rel="noreferrer"
                    title="View release on GitHub"
                    aria-label="View release on GitHub"
                    className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center border border-[var(--sage-border)] bg-[var(--bg-surface)] text-[var(--sage-ink)] hover:bg-[var(--bg-subtle)] active:scale-95 transition-all"
                  >
                    <GithubIcon size={15} />
                  </a>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs">
                <code>sudo /opt/panerust/update.sh</code>
                <CopyButton value="sudo /opt/panerust/update.sh" label="Copy update command" />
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
