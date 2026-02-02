export interface AuthUser {
  authenticated: boolean;
  username: string;
  email: string;
  timezone: string;
  check_updates: boolean;
  default_password_active: boolean;
  version: string;
  repo: string;
}

export interface PublicSettings {
  username: string;
  email: string;
  timezone: string;
  check_updates: boolean;
  public_url: string;
  default_password_active: boolean;
  version: string;
  repo: string;
  power_dry_run: boolean;
}

export interface DiskStat {
  name: string;
  mount_point: string;
  fs_type: string;
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  used_percent: number;
}

export interface SystemStats {
  hostname: string;
  lan_ip: string;
  os_name: string;
  kernel_version: string;
  arch: string;
  cpu_brand: string;
  uptime_secs: number;
  cpu_usage_percent: number;
  cpu_cores: number;
  load_avg: [number, number, number];
  cpu_temp_c: number | null;
  cpu_temp_max_c: number | null;
  memory_used_bytes: number;
  memory_available_bytes: number;
  memory_total_bytes: number;
  memory_used_percent: number;
  swap_used_bytes: number;
  swap_total_bytes: number;
  net_rx_bytes_per_sec: number;
  net_tx_bytes_per_sec: number;
  self_rss_bytes: number;
  self_cpu_percent: number;
  disks: DiskStat[];
}

export interface AppLink {
  name: string;
  description: string;
  url: string;
  tag: string;
  containers?: string[];
}

export interface AppResourceUsage {
  matched_containers: number;
  running_containers: number;
  cpu_percent: number;
  memory_used_bytes: number;
  memory_percent_of_host: number;
  disk_used_bytes: number;
}

export interface AppsUsageResponse {
  docker_available: boolean;
  usage: Record<string, AppResourceUsage>;
}

export interface AppsConfig {
  apps: AppLink[];
  protected_containers: string[];
}

export interface BatteryStatus {
  present: boolean;
  percent: number | null;
  status: string;
  conservation_mode: boolean | null;
  conservation_supported: boolean;
  mock: boolean;
  source: string;
}

export interface ContainerInfo {
  id: string;
  short_id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  health: string;
  size_bytes: number;
  ports: string[];
  public_ports?: number[];
  compose_project?: string | null;
  protected: boolean;
}

export interface DiscoveredDockerConfig {
  containers: ContainerInfo[];
  suggested_apps: AppLink[];
  suggested_protected: string[];
}

export interface ContainerStat {
  id: string;
  cpu_percent: number;
  memory_used_bytes: number;
  memory_limit_bytes: number;
  memory_percent: number;
  net_rx_bytes: number;
  net_tx_bytes: number;
  net_bytes_per_sec: number;
  updated_epoch: number;
}

export interface ContainerHistoryPoint {
  epoch: number;
  cpu_percent: number;
  memory_used_bytes: number;
  net_bytes_per_sec: number;
}

export interface DockerDiskCategory {
  total_count: number;
  active_count: number;
  total_bytes: number;
  reclaimable_bytes: number;
}

export interface DockerImageDiskItem {
  id: string;
  tag: string;
  size_bytes: number;
  in_use: boolean;
  dangling: boolean;
}

export interface DockerVolumeDiskItem {
  name: string;
  driver: string;
  size_bytes: number;
  in_use: boolean;
}

export interface DockerBuildCacheItem {
  id: string;
  description: string;
  cache_type: string;
  size_bytes: number;
  in_use: boolean;
}

export interface DockerContainerDiskItem {
  name: string;
  image: string;
  state: string;
  size_bytes: number;
}

export interface DockerDiskUsage {
  images: DockerDiskCategory;
  build_cache: DockerDiskCategory;
  containers: DockerDiskCategory;
  volumes: DockerDiskCategory;
  total_reclaimable_bytes: number;
  image_items: DockerImageDiskItem[];
  build_cache_items: DockerBuildCacheItem[];
  container_items: DockerContainerDiskItem[];
  volume_items: DockerVolumeDiskItem[];
}

export interface DockerPruneRequest {
  build_cache: boolean;
  images: "none" | "dangling" | "all";
  stopped_containers: boolean;
}

export interface DockerPruneResult {
  reclaimed_bytes: number;
  images_deleted: number;
  caches_deleted: number;
  containers_deleted: number;
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  modified_epoch: number;
}

export interface FileListResponse {
  path: string;
  free_bytes: number;
  total_bytes: number;
  entries: FileEntry[];
}

export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  sidebar_label: string;
  transport_summary: string;
  enabled: boolean;
  reachable: boolean;
  has_ui: boolean;
}

export interface PluginsListResponse {
  plugins_dir: string;
  plugins: PluginInfo[];
}

export interface PluginCatalogItem {
  id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  author: string;
  permissions: string[];
  risk_note: string;
  download_url: string;
  repo_url?: string;
  sha256: string;
  manual_install_cmd: string;
  manual_uninstall_cmd: string;
}

export interface PluginCatalogResponse {
  catalog_version: number;
  plugins: PluginCatalogItem[];
}

export interface ListeningPort {
  proto: string;
  address: string;
  port: number;
  process: string;
  is_public: boolean;
  is_internal: boolean;
}

export interface UpdateStatusResponse {
  version?: string;
  stage: "idle" | "downloading" | "verifying" | "installing" | "restarting" | "error";
  downloaded_bytes: number;
  total_bytes: number;
  message: string;
}
