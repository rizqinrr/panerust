use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    sync::RwLock,
};

use serde::{Deserialize, Serialize};

use crate::{
    auth::{hash_password, verify_password},
    config::AppConfig,
    error::AppError,
};

pub const DEFAULT_TIMEZONE: &str = "Asia/Jakarta";
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_REPO: &str = "rizqinrr/panerust";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSettings {
    pub admin_username: String,
    #[serde(default)]
    pub admin_email: String,
    pub admin_password_hash: String,
    #[serde(default = "default_timezone")]
    pub timezone: String,
    #[serde(default = "default_check_updates")]
    pub check_updates: bool,
    #[serde(default)]
    pub default_password_active: bool,
    #[serde(default)]
    pub disabled_plugins: Vec<String>,
}

fn default_timezone() -> String {
    DEFAULT_TIMEZONE.to_string()
}

fn default_check_updates() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicSettings {
    pub username: String,
    pub email: String,
    pub timezone: String,
    pub check_updates: bool,
    pub default_password_active: bool,
    pub version: &'static str,
    pub repo: &'static str,
    pub power_dry_run: bool,
}

/// Deep module owning persistent runtime settings (`settings.json`, mode 0600)
/// so user credentials & preferences survive binary upgrades untouched.
pub struct SettingsStore {
    path: PathBuf,
    power_dry_run: bool,
    inner: RwLock<UserSettings>,
}

impl SettingsStore {
    pub fn load_or_init(cfg: &AppConfig) -> Self {
        let path = cfg.settings_path.clone();
        let initial = match fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<UserSettings>(&raw).ok())
        {
            Some(existing) if !existing.admin_password_hash.trim().is_empty() => {
                tracing::info!(?path, "Loaded persistent user settings");
                existing
            }
            _ => {
                let using_default_pwd = cfg.admin_password_hash.trim().is_empty();
                let password_hash = if using_default_pwd {
                    tracing::warn!(
                        "ADMIN_PASSWORD_HASH not set; seeding default credentials (admin / admin)"
                    );
                    hash_password("admin").expect("default admin password hash")
                } else {
                    cfg.admin_password_hash.clone()
                };
                let seeded = UserSettings {
                    admin_username: cfg.admin_user.clone(),
                    admin_email: cfg.admin_email.clone(),
                    admin_password_hash: password_hash,
                    timezone: cfg.timezone.clone(),
                    check_updates: cfg.check_updates,
                    default_password_active: using_default_pwd,
                    disabled_plugins: Vec::new(),
                };
                if let Err(err) = write_secure_json(&path, &seeded) {
                    tracing::warn!(?path, ?err, "Failed to seed settings.json on startup");
                }
                seeded
            }
        };

        Self {
            path,
            power_dry_run: cfg.power_dry_run,
            inner: RwLock::new(initial),
        }
    }

    pub fn snapshot(&self) -> UserSettings {
        self.inner.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn public_view(&self) -> PublicSettings {
        let s = self.snapshot();
        PublicSettings {
            username: s.admin_username,
            email: s.admin_email,
            timezone: s.timezone,
            check_updates: s.check_updates,
            default_password_active: s.default_password_active,
            version: APP_VERSION,
            repo: GITHUB_REPO,
            power_dry_run: self.power_dry_run,
        }
    }

    pub fn admin_username(&self) -> String {
        self.inner
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .admin_username
            .clone()
    }

    pub fn admin_password_hash(&self) -> String {
        self.inner
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .admin_password_hash
            .clone()
    }

    /// Match either username (exact) or email (case-insensitive, if configured).
    pub fn verify_login(&self, identifier: &str, password: &str) -> Option<UserSettings> {
        let s = self.snapshot();
        let ident = identifier.trim();
        let user_match = ident == s.admin_username
            || (!s.admin_email.trim().is_empty()
                && ident.eq_ignore_ascii_case(s.admin_email.trim()));
        if user_match && verify_password(password, &s.admin_password_hash) {
            Some(s)
        } else {
            None
        }
    }

    pub fn update_account(
        &self,
        current_password: &str,
        new_username: &str,
        new_email: &str,
        new_password: Option<&str>,
    ) -> Result<PublicSettings, AppError> {
        let username = new_username.trim();
        if username.len() < 2 || username.len() > 64 {
            return Err(AppError::BadRequest(
                "Username harus terdiri dari 2 sampai 64 karakter.".to_string(),
            ));
        }
        let email = new_email.trim();
        if !email.is_empty() && (!email.contains('@') || email.len() > 120) {
            return Err(AppError::BadRequest(
                "Format email tidak valid.".to_string(),
            ));
        }

        let current_hash = self.admin_password_hash();
        if !verify_password(current_password, &current_hash) {
            return Err(AppError::Unauthorized(
                "Password saat ini salah. Perubahan akun dibatalkan.".to_string(),
            ));
        }

        let (updated_hash, cleared_default) =
            match new_password.map(str::trim).filter(|p| !p.is_empty()) {
                Some(pwd) => {
                    if pwd.len() < 6 {
                        return Err(AppError::BadRequest(
                            "Password baru minimal 6 karakter.".to_string(),
                        ));
                    }
                    (hash_password(pwd).map_err(AppError::Internal)?, true)
                }
                None => (current_hash, false),
            };

        let next = {
            let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
            let mut candidate = guard.clone();
            candidate.admin_username = username.to_string();
            candidate.admin_email = email.to_string();
            candidate.admin_password_hash = updated_hash;
            if cleared_default {
                candidate.default_password_active = false;
            }
            write_secure_json(&self.path, &candidate)?;
            *guard = candidate.clone();
            candidate
        };

        Ok(PublicSettings {
            username: next.admin_username,
            email: next.admin_email,
            timezone: next.timezone,
            check_updates: next.check_updates,
            default_password_active: next.default_password_active,
            version: APP_VERSION,
            repo: GITHUB_REPO,
            power_dry_run: self.power_dry_run,
        })
    }

    pub fn disabled_plugins(&self) -> Vec<String> {
        self.inner
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .disabled_plugins
            .clone()
    }

    pub fn is_plugin_enabled(&self, id: &str) -> bool {
        !self
            .inner
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .disabled_plugins
            .iter()
            .any(|d| d == id)
    }

    pub fn set_plugin_enabled(&self, id: &str, enabled: bool) -> Result<(), AppError> {
        let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
        let mut candidate = guard.clone();
        if enabled {
            candidate.disabled_plugins.retain(|d| d != id);
        } else if !candidate.disabled_plugins.iter().any(|d| d == id) {
            candidate.disabled_plugins.push(id.to_string());
        }
        write_secure_json(&self.path, &candidate)?;
        *guard = candidate;
        Ok(())
    }

    pub fn update_preferences(
        &self,
        timezone: Option<&str>,
        check_updates: Option<bool>,
    ) -> Result<PublicSettings, AppError> {
        let next = {
            let mut guard = self.inner.write().unwrap_or_else(|e| e.into_inner());
            let mut candidate = guard.clone();
            if let Some(tz) = timezone {
                let tz_clean = tz.trim();
                if tz_clean.is_empty() || tz_clean.len() > 64 {
                    return Err(AppError::BadRequest("Zona waktu tidak valid.".to_string()));
                }
                candidate.timezone = tz_clean.to_string();
            }
            if let Some(flag) = check_updates {
                candidate.check_updates = flag;
            }
            write_secure_json(&self.path, &candidate)?;
            *guard = candidate.clone();
            candidate
        };

        Ok(PublicSettings {
            username: next.admin_username,
            email: next.admin_email,
            timezone: next.timezone,
            check_updates: next.check_updates,
            default_password_active: next.default_password_active,
            version: APP_VERSION,
            repo: GITHUB_REPO,
            power_dry_run: self.power_dry_run,
        })
    }
}

fn write_secure_json(path: &Path, settings: &UserSettings) -> Result<(), AppError> {
    let serialized = serde_json::to_string_pretty(settings)
        .map_err(|e| AppError::Internal(format!("Gagal serialisasi settings.json: {e}")))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serialized)
        .map_err(|e| AppError::Internal(format!("Gagal menulis settings sementara: {e}")))?;
    let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    fs::rename(&tmp, path)
        .map_err(|e| AppError::Internal(format!("Gagal menyimpan settings.json: {e}")))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_config(path: PathBuf) -> AppConfig {
        let hash = hash_password("initial-pass").unwrap();
        AppConfig {
            host: "127.0.0.1".to_string(),
            port: 1111,
            session_secret: "a".repeat(64),
            admin_user: "merkury".to_string(),
            admin_email: "admin@local.lan".to_string(),
            admin_password_hash: hash,
            data_dir: std::env::temp_dir(),
            apps_config_path: std::env::temp_dir().join("apps_test.json"),
            settings_path: path,
            plugins_dir: std::env::temp_dir().join("plugins_test"),
            timezone: DEFAULT_TIMEZONE.to_string(),
            check_updates: true,
            power_dry_run: true,
        }
    }

    #[test]
    fn account_update_and_email_login_roundtrip() {
        let path = std::env::temp_dir().join(format!("panerust_settings_{}.json", std::process::id()));
        let _ = fs::remove_file(&path);
        let store = SettingsStore::load_or_init(&test_config(path.clone()));

        assert!(store.verify_login("merkury", "initial-pass").is_some());
        assert!(store.verify_login("ADMIN@LOCAL.LAN", "initial-pass").is_some());

        // Wrong current password rejected
        assert!(store
            .update_account("wrong", "rizqi", "rizqi@home.lan", Some("newpass123"))
            .is_err());

        // Valid update persists new username, email, and password
        let updated = store
            .update_account("initial-pass", "rizqi", "rizqi@home.lan", Some("newpass123"))
            .expect("update should succeed");
        assert_eq!(updated.username, "rizqi");
        assert_eq!(updated.email, "rizqi@home.lan");
        assert!(store.verify_login("rizqi@home.lan", "newpass123").is_some());
        assert!(store.verify_login("merkury", "initial-pass").is_none());

        let _ = fs::remove_file(&path);
    }
}
