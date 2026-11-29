import { Activity, Blocks, Container, FolderArchive, Settings } from "lucide-react";

export type TabId = "dashboard" | "docker" | "files" | "plugins" | "settings" | "guide";

export interface NavItem {
  id: TabId;
  path: string;
  label: string;
  title: string;
  icon: typeof Activity;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", path: "/dashboard", label: "Dashboard", title: "Dashboard Server", icon: Activity },
  { id: "docker", path: "/docker", label: "Docker", title: "Container Docker", icon: Container },
  { id: "files", path: "/files", label: "Files", title: "Backup File Manager", icon: FolderArchive },
  { id: "plugins", path: "/plugins", label: "Plugins", title: "Paket & Plugin Opsional", icon: Blocks },
  { id: "settings", path: "/settings", label: "Settings", title: "Pengaturan & Sistem", icon: Settings },
];

export interface ParsedRoute {
  tab: TabId;
  pluginId: string | null;
}

export function parseRouteFromPath(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, "").toLowerCase();
  if (clean === "/docker") return { tab: "docker", pluginId: null };
  if (clean === "/files") return { tab: "files", pluginId: null };
  if (clean === "/settings") return { tab: "settings", pluginId: null };
  if (clean === "/guide") return { tab: "guide", pluginId: null };
  if (clean === "/plugins") return { tab: "plugins", pluginId: null };
  if (clean.startsWith("/plugins/")) {
    const rest = clean.slice("/plugins/".length).split("/")[0];
    if (rest && /^[a-z0-9][a-z0-9_-]{0,31}$/.test(rest)) {
      return { tab: "plugins", pluginId: rest };
    }
    return { tab: "plugins", pluginId: null };
  }
  return { tab: "dashboard", pluginId: null };
}
