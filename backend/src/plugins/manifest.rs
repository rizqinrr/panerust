use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PluginTransport {
    Unix { socket: String },
    Tcp { port: u16 },
    None,
}

impl Default for PluginTransport {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub sidebar_label: Option<String>,
    #[serde(default)]
    pub transport: PluginTransport,
    #[serde(default)]
    pub ui_entry: Option<String>,
    #[serde(default)]
    pub daemon_bin: Option<String>,
    #[serde(default)]
    pub daemon_args: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PluginInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub author: String,
    pub sidebar_label: String,
    pub transport_summary: String,
    pub enabled: bool,
    pub reachable: bool,
    pub has_ui: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct PluginsListResponse {
    pub plugins_dir: String,
    pub plugins: Vec<PluginInfo>,
}

/// Validate plugin identifier (`^[a-z0-9][a-z0-9_-]{0,31}$`).
pub fn validate_plugin_id(id: &str) -> Result<(), AppError> {
    let bytes = id.as_bytes();
    if bytes.is_empty() || bytes.len() > 32 {
        return Err(AppError::BadRequest("ID plugin harus 1-32 karakter.".to_string()));
    }
    if !bytes[0].is_ascii_lowercase() && !bytes[0].is_ascii_digit() {
        return Err(AppError::BadRequest(
            "ID plugin harus diawali huruf kecil atau angka.".to_string(),
        ));
    }
    if !bytes
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-' || *b == b'_')
    {
        return Err(AppError::BadRequest(
            "ID plugin hanya boleh berisi a-z, 0-9, '-', atau '_'.".to_string(),
        ));
    }
    Ok(())
}

impl PluginTransport {
    pub fn summary(&self) -> String {
        match self {
            Self::Unix { socket } => format!("unix://{socket}"),
            Self::Tcp { port } => format!("127.0.0.1:{port}"),
            Self::None => "ui-only".to_string(),
        }
    }
}
