export interface GitProvider {
  id: string;
  label: string;
  kind: string;
  account_login: string;
  token_preview: string;
  app_slug: string;
  installation_id: number;
  created_at: number;
}

export interface RepoItem {
  full_name: string;
  clone_url: string;
  default_branch: string;
  private: boolean;
}

export interface DeploymentRecord {
  id: string;
  action: string;
  trigger: string;
  status: string;
  started_at: number;
  duration_secs: number;
  log: string;
}

export interface ComposeService {
  id: string;
  name: string;
  source_type: "github" | "git" | "raw";
  provider_id: string;
  repo_full_name: string;
  repo_url: string;
  branch: string;
  compose_path: string;
  raw_compose: string;
  env_content: string;
  trigger_type: "on-push" | "poll" | "manual";
  poll_interval_secs: number;
  autodeploy: boolean;
  secret_token: string;
  status: string;
  created_at: number;
  deployments: DeploymentRecord[];
}

export interface Project {
  id: string;
  name: string;
  created_at: number;
  services: ComposeService[];
}

export type ActiveView = "projects" | "providers" | "project" | "service";
export type ServiceTab = "general" | "env" | "deployments" | "webhooks";
