import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "../lib/api";
import type { BatteryStatus, SystemStats } from "../lib/types";

export interface HostStatsState {
  stats: SystemStats | null;
  battery: BatteryStatus | null;
  loading: boolean;
  error: string | null;
  refresh: (isInitial?: boolean) => Promise<void>;
  setBattery: (next: BatteryStatus) => void;
}

/**
 * Single polling owner for `/api/system/stats` and `/api/battery` shared across
 * Sidebar, TopBar, and DashboardView to prevent duplicate host telemetry requests.
 */
export function useHostStats(enabled: boolean, fastInterval: boolean): HostStatsState {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const [sysData, batData] = await Promise.all([
        apiRequest<SystemStats>("/api/system/stats"),
        apiRequest<BatteryStatus>("/api/battery"),
      ]);
      setStats(sysData);
      setBattery(batData);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load server telemetry.");
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStats(null);
      setBattery(null);
      setLoading(false);
      setError(null);
      return;
    }
    void refresh(stats === null);
    const intervalMs = fastInterval ? 4000 : 10000;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh(false);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fastInterval, refresh]);

  return { stats, battery, loading, error, refresh, setBattery };
}
