import { Activity, Container, FolderArchive, Settings } from "lucide-react";

export type TabId = "dashboard" | "docker" | "files" | "settings";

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
  { id: "settings", path: "/settings", label: "Settings", title: "Pengaturan & Sistem", icon: Settings },
];

export function parseTabFromPath(pathname: string): TabId {
  const clean = pathname.replace(/\/+$/, "").toLowerCase();
  if (clean === "/docker") return "docker";
  if (clean === "/files") return "files";
  if (clean === "/settings") return "settings";
  return "dashboard";
}
