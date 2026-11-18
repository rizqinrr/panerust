use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitProvider {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub account_login: String,
    #[serde(default)]
    pub token: String,
    #[serde(default)]
    pub app_id: u64,
    #[serde(default)]
    pub app_slug: String,
    #[serde(default)]
    pub pem: String,
    #[serde(default)]
    pub installation_id: u64,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicGitProvider {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub account_login: String,
    pub token_preview: String,
    pub installation_id: u64,
    pub app_slug: String,
    pub created_at: u64,
}

impl From<&GitProvider> for PublicGitProvider {
    fn from(p: &GitProvider) -> Self {
        let preview = if p.kind == "github-app" {
            if p.installation_id > 0 {
                format!("App #{}", p.app_id)
            } else {
                "Pending Install".to_string()
            }
        } else if p.token.len() > 8 {
            format!("{}...{}", &p.token[..4], &p.token[p.token.len() - 4..])
        } else {
            "****".to_string()
        };
        Self {
            id: p.id.clone(),
            kind: p.kind.clone(),
            label: p.label.clone(),
            account_login: p.account_login.clone(),
            token_preview: preview,
            installation_id: p.installation_id,
            app_slug: p.app_slug.clone(),
            created_at: p.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeploymentRecord {
    pub id: String,
    pub trigger: String,
    pub action: String,
    pub status: String,
    pub started_at: u64,
    pub duration_secs: u64,
    pub log: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Service {
    pub id: String,
    pub name: String,
    #[serde(default = "default_source_type")]
    pub source_type: String,
    #[serde(default)]
    pub provider_id: String,
    #[serde(default)]
    pub repo_full_name: String,
    #[serde(default)]
    pub repo_url: String,
    #[serde(default = "default_branch")]
    pub branch: String,
    #[serde(default = "default_compose_path")]
    pub compose_path: String,
    #[serde(default)]
    pub raw_compose: String,
    #[serde(default)]
    pub env_content: String,
    #[serde(default = "default_true")]
    pub autodeploy: bool,
    #[serde(default = "default_trigger_type")]
    pub trigger_type: String,
    #[serde(default = "default_poll_secs")]
    pub poll_interval_secs: u64,
    pub secret_token: String,
    #[serde(default)]
    pub last_commit: String,
    #[serde(default = "default_idle")]
    pub status: String,
    pub created_at: u64,
    #[serde(default)]
    pub deployments: Vec<DeploymentRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub created_at: u64,
    #[serde(default)]
    pub services: Vec<Service>,
}

fn default_source_type() -> String {
    "github".to_string()
}
fn default_branch() -> String {
    "main".to_string()
}
fn default_compose_path() -> String {
    "./docker-compose.yml".to_string()
}
fn default_true() -> bool {
    true
}
fn default_trigger_type() -> String {
    "on-push".to_string()
}
fn default_poll_secs() -> u64 {
    120
}
fn default_idle() -> String {
    "idle".to_string()
}
