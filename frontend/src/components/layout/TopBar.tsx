import { ArrowLeft, Battery, LogOut } from "lucide-react";
import { Button, StatusBadge } from "../ui";
import { NavbarClock } from "./NavbarClock";

export interface TopBarPluginMeta {
  version: string;
  reachable: boolean;
  onBack: () => void;
}

interface TopBarProps {
  title: string;
  timezone: string;
  batteryPercent: number | null;
  pluginMeta?: TopBarPluginMeta | null;
  onChangeTimezone: (tz: string) => void;
  onRequestLogout: () => void;
}

export function TopBar({
  title,
  timezone,
  batteryPercent,
  pluginMeta,
  onChangeTimezone,
  onRequestLogout,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 min-h-14 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
        <span
          aria-hidden="true"
          className="md:hidden w-7 h-7 rounded-[2px] bg-[var(--sage-primary)] border border-[#243F2C] text-white font-mono-num text-xs font-semibold flex items-center justify-center shrink-0"
        >
          PR
        </span>
        {pluginMeta && (
          <Button variant="secondary" size="sm" onClick={pluginMeta.onBack}>
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>All Plugins</span>
          </Button>
        )}
        <h1 className="text-base font-semibold text-[var(--ink-primary)] truncate">{title}</h1>
        {pluginMeta && (
          <div className="flex items-center gap-1.5">
            <StatusBadge tone="neutral">v{pluginMeta.version}</StatusBadge>
            <StatusBadge tone={pluginMeta.reachable ? "sage" : "amber"}>
              {pluginMeta.reachable ? "Connected" : "Daemon Offline"}
            </StatusBadge>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <NavbarClock timezone={timezone} onChangeTimezone={onChangeTimezone} />
        {batteryPercent !== null && (
          <StatusBadge tone="sage">
            <Battery size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono-num">{batteryPercent}%</span>
          </StatusBadge>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={onRequestLogout}
          className="md:hidden !px-2"
          aria-label="Sign out"
        >
          <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
