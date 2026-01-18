import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { PluginInfo } from "../../lib/types";
import { Button, Skeleton, StateView, StatusBadge } from "../../components/ui";

interface PluginFrameViewProps {
  plugin: PluginInfo | null;
  onBack: () => void;
}

export function PluginFrameView({ plugin, onBack }: PluginFrameViewProps) {
  const [frameLoaded, setFrameLoaded] = useState(false);

  useEffect(() => {
    setFrameLoaded(false);
  }, [plugin?.id]);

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
    <div className="space-y-2.5">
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

      <div className="relative bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden h-[calc(100dvh-8.75rem)] min-h-[540px]">
        {!frameLoaded && (
          <div
            role="status"
            aria-label={`Loading ${plugin.name}`}
            className="absolute inset-0 z-10 p-4 bg-[var(--bg-surface)] space-y-3"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-6 w-28" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Skeleton className="h-24 w-full rounded-[4px]" />
              <Skeleton className="h-24 w-full rounded-[4px]" />
              <Skeleton className="h-24 w-full rounded-[4px]" />
            </div>
            <Skeleton className="h-44 w-full rounded-[4px]" />
          </div>
        )}
        <iframe
          key={plugin.id}
          title={`${plugin.name} plugin interface`}
          src={`/api/plugins/${encodeURIComponent(plugin.id)}/ui`}
          sandbox="allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation allow-popups allow-modals allow-downloads"
          onLoad={() => setFrameLoaded(true)}
          className={`w-full h-full border-0 block bg-[var(--bg-surface)] transition-opacity duration-150 ${
            frameLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>
    </div>
  );
}
