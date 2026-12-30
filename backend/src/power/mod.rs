use serde::Serialize;
use tokio::process::Command;

use crate::{auth::verify_password, error::AppError};

#[derive(Debug, Clone, Serialize)]
pub struct PowerResult {
    pub ok: bool,
    pub action: String,
    pub dry_run: bool,
    pub message: String,
}

/// Deep module handling password-verified reboot and poweroff actions.
#[derive(Debug, Clone)]
pub struct PowerController {
    dry_run: bool,
}

impl PowerController {
    pub fn new(dry_run: bool) -> Self {
        Self { dry_run }
    }

    pub async fn execute(
        &self,
        action: &str,
        password: &str,
        admin_hash: &str,
    ) -> Result<PowerResult, AppError> {
        let normalized = match action {
            "reboot" => "reboot",
            "poweroff" => "poweroff",
            _ => {
                return Err(AppError::BadRequest(
                    "Aksi daya tidak valid. Gunakan 'reboot' atau 'poweroff'.".to_string(),
                ));
            }
        };

        if !verify_password(password, admin_hash) {
            return Err(AppError::Unauthorized(
                "Password admin salah. Aksi daya dibatalkan.".to_string(),
            ));
        }

        if self.dry_run {
            tracing::info!(action = normalized, "Power action simulated (dry-run mode)");
            return Ok(PowerResult {
                ok: true,
                action: normalized.to_string(),
                dry_run: true,
                message: format!(
                    "Mode dry-run aktif: perintah '{normalized}' diverifikasi tetapi tidak dieksekusi."
                ),
            });
        }

        let output = Command::new("sudo")
            .args(["-n", "/usr/bin/systemctl", normalized])
            .output()
            .await
            .map_err(|e| AppError::Internal(format!("Gagal menjalankan sudo systemctl: {e}")))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(AppError::Forbidden(format!(
                "Gagal menjalankan systemctl {normalized}: {stderr}. Pastikan aturan sudoers aktif."
            )));
        }

        Ok(PowerResult {
            ok: true,
            action: normalized.to_string(),
            dry_run: false,
            message: format!("Perintah {normalized} berhasil dikirim ke sistem."),
        })
    }
}
