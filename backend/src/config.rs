use std::{
    env, fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::error::AppError;

/// Startup configuration loaded from `.env` and environment variables.
#[derive(Debug, Clone)]
pub struct AppConfig {
    pub host: String,
    pub port: u16,
    pub session_secret: String,
    pub admin_user: String,
    pub admin_email: String,
    pub admin_password_hash: String,
    pub data_dir: PathBuf,
    pub apps_config_path: PathBuf,
    pub settings_path: PathBuf,
    pub plugins_dir: PathBuf,
    pub timezone: String,
    pub check_updates: bool,
    pub power_dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AppsConfig {
    #[serde(default)]
    pub apps: Vec<AppLink>,
    #[serde(default)]
    pub protected_containers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppLink {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub url: String,
    #[serde(default)]
    pub tag: String,
    /// Optional container names or prefixes belonging to this app (for live CPU/RAM metrics).
    #[serde(default)]
    pub containers: Vec<String>,
}

impl AppConfig {
    /// Load and validate configuration from environment variables (`.env` if present).
    pub fn from_env() -> Result<Self, String> {
        let _ = dotenvy::dotenv();

        let host = env::var("PANERUST_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
        let port = env::var("PANERUST_PORT")
            .unwrap_or_else(|_| "1111".to_string())
            .parse::<u16>()
            .map_err(|e| format!("Invalid PANERUST_PORT: {e}"))?;

        let session_secret = env::var("SESSION_SECRET")
            .map_err(|_| "SESSION_SECRET must be set in .env".to_string())?;
        if session_secret.len() < 32 {
            return Err("SESSION_SECRET must be at least 32 bytes".to_string());
        }

        let admin_user = env::var("ADMIN_USER").unwrap_or_else(|_| "merkury".to_string());
        let admin_email = env::var("ADMIN_EMAIL").unwrap_or_default();
        let admin_password_hash = env::var("ADMIN_PASSWORD_HASH")
            .map_err(|_| "ADMIN_PASSWORD_HASH must be set in .env".to_string())?;
        if admin_password_hash.trim().is_empty() {
            return Err(
                "ADMIN_PASSWORD_HASH is empty; run `./panerust hash-password` first".to_string(),
            );
        }

        let data_dir_raw =
            env::var("PANERUST_DATA_DIR").unwrap_or_else(|_| "./storage".to_string());
        let data_dir = PathBuf::from(&data_dir_raw);
        if !data_dir.exists() {
            fs::create_dir_all(&data_dir)
                .map_err(|e| format!("Cannot create PANERUST_DATA_DIR ({data_dir_raw}): {e}"))?;
        }
        let data_dir = fs::canonicalize(&data_dir)
            .map_err(|e| format!("Cannot canonicalize PANERUST_DATA_DIR: {e}"))?;

        let apps_config_path = PathBuf::from(
            env::var("PANERUST_APPS_CONFIG").unwrap_or_else(|_| "./apps.json".to_string()),
        );
        let settings_path = PathBuf::from(
            env::var("PANERUST_SETTINGS_PATH").unwrap_or_else(|_| "./settings.json".to_string()),
        );
        let plugins_dir = PathBuf::from(
            env::var("PANERUST_PLUGINS_DIR").unwrap_or_else(|_| "./plugins".to_string()),
        );
        let timezone =
            env::var("PANERUST_TIMEZONE").unwrap_or_else(|_| "Asia/Jakarta".to_string());
        let check_updates = env::var("PANERUST_CHECK_UPDATES")
            .map(|v| !matches!(v.to_lowercase().as_str(), "0" | "false" | "no"))
            .unwrap_or(true);

        let power_dry_run = env::var("PANERUST_POWER_DRY_RUN")
            .map(|v| matches!(v.to_lowercase().as_str(), "1" | "true" | "yes"))
            .unwrap_or(false);

        Ok(Self {
            host,
            port,
            session_secret,
            admin_user,
            admin_email,
            admin_password_hash,
            data_dir,
            apps_config_path,
            settings_path,
            plugins_dir,
            timezone,
            check_updates,
            power_dry_run,
        })
    }
}

/// Read `apps.json` dynamically so edits take effect without restarting the service.
pub fn load_apps_config(path: &Path) -> AppsConfig {
    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_else(|err| {
            tracing::warn!(?path, %err, "Failed to parse apps.json, using empty config");
            AppsConfig::default()
        }),
        Err(_) => AppsConfig::default(),
    }
}

/// Atomically persist `apps.json` from the Settings UI.
pub fn save_apps_config(path: &Path, cfg: &AppsConfig) -> Result<(), AppError> {
    for app in &cfg.apps {
        if app.name.trim().is_empty() {
            return Err(AppError::BadRequest(
                "Nama aplikasi tidak boleh kosong.".to_string(),
            ));
        }
        let u = app.url.trim();
        if !u.starts_with("http://") && !u.starts_with("https://") {
            return Err(AppError::BadRequest(format!(
                "URL aplikasi '{}' harus diawali http:// atau https://.",
                app.name
            )));
        }
    }
    let serialized = serde_json::to_string_pretty(cfg)
        .map_err(|e| AppError::Internal(format!("Gagal serialisasi apps.json: {e}")))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serialized)
        .map_err(|e| AppError::Internal(format!("Gagal menulis apps.json sementara: {e}")))?;
    fs::rename(&tmp, path)
        .map_err(|e| AppError::Internal(format!("Gagal menyimpan apps.json: {e}")))?;
    Ok(())
}
