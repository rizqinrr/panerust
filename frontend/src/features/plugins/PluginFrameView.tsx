import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { PluginInfo } from "../../lib/types";
import { Button, StateView, StatusBadge } from "../../components/ui";

interface PluginFrameViewProps {
  plugin: PluginInfo | null;
  onBack: () => void;
}

export function PluginFrameView({ plugin, onBack }: PluginFrameViewProps) {
  const [frameHeight, setFrameHeight] = useState<number>(780);

  useEffect(() => {
    setFrameHeight(780);
  }, [plugin?.id]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; height?: unknown } | null;
      if (data?.type === "panerust:resize" && typeof data.height === "number" && Number.isFinite(data.height)) {
        const clamped = Math.max(520, Math.min(4000, Math.ceil(data.height) + 24));
        setFrameHeight(clamped);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!plugin) {
    return (
      <StateView
        kind="error"
        title="Plugin not found"
        description="The plugin package may have been uninstalled or is not present in the plugins/ directory."
        actionLabel="Back to Plugins"
        onAction={onBack}
      />
    );
  }

  if (!plugin.enabled) {
    return (
      <StateView
        kind="empty"
        title={`Plugin "${plugin.name}" is disabled`}
        description="Re-enable this plugin on the Plugins page to open its interface."
        actionLabel="Open Plugins"
        onAction={onBack}
      />
    );
  }

  if (!plugin.has_ui) {
    return (
      <StateView
        kind="empty"
        title={`Plugin "${plugin.name}" has no UI page`}
        description={`This plugin only provides API endpoints at /api/plugins/${plugin.id}/proxy/*.`}
        actionLabel="Back to Plugins"
        onAction={onBack}
      />
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>All Plugins</span>
          </Button>
          <span className="text-sm font-semibold text-[var(--ink-primary)]">{plugin.name}</span>
          <StatusBadge tone="neutral">v{plugin.version}</StatusBadge>
          <StatusBadge tone={plugin.reachable ? "sage" : "amber"}>
            {plugin.reachable ? "Connected" : "Daemon Offline"}
          </StatusBadge>
        </div>
      </div>

      <div className="bg-[var(--bg-canvas)] rounded-[4px] overflow-hidden -mx-1">
        <iframe
          title={`${plugin.name} plugin interface`}
          src={`/api/plugins/${encodeURIComponent(plugin.id)}/ui`}
          sandbox="allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation allow-popups allow-modals"
          width="100%"
          height={frameHeight}
          style={{ height: `${frameHeight}px` }}
          className="w-full min-h-[78dvh] border-0 block bg-[var(--bg-canvas)]"
        />
      </div>
    </div>
  );
}
