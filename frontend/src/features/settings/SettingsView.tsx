import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "../../lib/api";
import type { UpdateReleaseInfo } from "../../lib/updates";
import type { AppsConfig, DiscoveredDockerConfig, PublicSettings } from "../../lib/types";
import { StateView } from "../../components/ui";
import { AccountSection } from "./AccountSection";
import { AppsEditorSection } from "./AppsEditorSection";
import { PowerSection } from "./PowerSection";
import { PreferencesSection } from "./PreferencesSection";

interface SettingsViewProps {
  onSettingsSynced: (next: PublicSettings) => void;
  updateInfo: UpdateReleaseInfo | null;
  onUpdateChecked: (info: UpdateReleaseInfo | null) => void;
}

export function SettingsView({
  onSettingsSynced,
  updateInfo,
  onUpdateChecked,
}: SettingsViewProps) {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [appsCfg, setAppsCfg] = useState<AppsConfig | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredDockerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, a, disc] = await Promise.all([
        apiRequest<PublicSettings>("/api/settings"),
        apiRequest<AppsConfig>("/api/system/apps"),
        apiRequest<DiscoveredDockerConfig>("/api/docker/discover").catch(() => null),
      ]);
      setSettings(s);
      setAppsCfg(a);
      setDiscovered(disc);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpdated = (next: PublicSettings) => {
    setSettings(next);
    onSettingsSynced(next);
  };

  if (loading && !settings) {
    return (
      <StateView
        kind="loading"
        title="Loading system settings..."
        description="Reading account profile, timezone preferences, and app configuration."
      />
    );
  }

  if (loadError && !settings) {
    return (
      <StateView
        kind="error"
        title="Failed to load settings page"
        description={loadError}
        actionLabel="Try Again"
        onAction={() => void loadAll()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {settings && (
        <>
          <AccountSection
            initialUsername={settings.username}
            initialEmail={settings.email}
            onUpdated={handleUpdated}
          />
          <PreferencesSection
            settings={settings}
            updateInfo={updateInfo}
            onUpdated={handleUpdated}
            onUpdateChecked={onUpdateChecked}
          />
        </>
      )}

      {appsCfg && (
        <AppsEditorSection initialApps={appsCfg} initialDiscovered={discovered} />
      )}

      <PowerSection />
    </div>
  );
}
