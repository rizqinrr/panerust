export interface RootEntry {
  id: string;
  label: string;
  host_path: string;
  read_only: boolean;
  created_at: string;
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  modified_epoch: number;
}

export interface BrowseResponse {
  root_id: string;
  path: string;
  read_only: boolean;
  entries: FileEntry[];
}

export interface ShareEntry {
  token: string;
  root_id: string;
  rel_path: string;
  name: string;
  is_dir: boolean;
  kind: "download" | "drop" | "collab";
  allow_delete: boolean;
  has_password: boolean;
  max_file_bytes: number | null;
  expires_at: string | null;
  view_count: number;
  download_count: number;
  upload_count: number;
  created_at: string;
}

export interface ShareEventEntry {
  id: number;
  action: string;
  file_path: string;
  client_ip: string;
  device_summary: string;
  user_agent: string;
  accept_language: string;
  referer: string;
  created_at: string;
}
