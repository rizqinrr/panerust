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
  has_password: boolean;
  max_file_bytes: number | null;
  expires_at: string | null;
  download_count: number;
  upload_count: number;
  created_at: string;
}
