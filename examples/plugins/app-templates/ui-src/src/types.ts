export interface EnvFieldSpec {
  key: string;
  label: string;
  default_value: string;
  secret: boolean;
  required: boolean;
  help: string;
}

export interface AppTemplate {
  id: string;
  name: string;
  category: string;
  summary: string;
  image: string;
  default_tag: string;
  tag_options: string[];
  default_port: number;
  suggested_port: number;
  default_port_available: boolean;
  container_port: number;
  has_workspace: boolean;
  workspace_mount_hint: string;
  connection_hint: string;
  repo_url?: string;
  env_fields: EnvFieldSpec[];
}

export interface PortCheckResult {
  requested: number;
  available: boolean;
  suggested: number;
}

export interface InstalledInstance {
  id: string;
  template_id: string;
  template_name: string;
  category: string;
  image: string;
  tag: string;
  host_port: number;
  container_port: number;
  workspace_dir: string | null;
  connection_hint: string;
  env: Record<string, string>;
  created_at: number;
  status: string;
  stack_dir: string;
}

export interface DeployJob {
  id: string;
  slug: string;
  status: "running" | "succeeded" | "failed";
  lines: string[];
  error: string | null;
  instance: InstalledInstance | null;
}
