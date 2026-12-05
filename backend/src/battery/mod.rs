mod mock;
mod sysfs;

use std::sync::Arc;

use serde::Serialize;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize)]
pub struct BatteryStatus {
    pub present: bool,
    pub percent: Option<u8>,
    pub status: String,
    pub conservation_mode: Option<bool>,
    pub conservation_supported: bool,
    pub mock: bool,
    pub source: String,
}

/// Seam between hardware Lenovo `ideapad_acpi` sysfs, generic battery, no-battery host, and dev mock.
pub trait BatteryBackend: Send + Sync {
    fn status(&self) -> BatteryStatus;
    fn set_conservation(&self, enabled: bool) -> Result<BatteryStatus, AppError>;
}

struct NoBattery;

impl BatteryBackend for NoBattery {
    fn status(&self) -> BatteryStatus {
        BatteryStatus {
            present: false,
            percent: None,
            status: "No battery".to_string(),
            conservation_mode: None,
            conservation_supported: false,
            mock: false,
            source: "none".to_string(),
        }
    }

    fn set_conservation(&self, _enabled: bool) -> Result<BatteryStatus, AppError> {
        Err(AppError::BadRequest(
            "Perangkat ini tidak memiliki baterai.".to_string(),
        ))
    }
}

/// Auto-detect real Lenovo `ideapad_acpi` sysfs or generic `BAT*`; enable mock only if `PANERUST_BATTERY_MOCK=true`.
pub fn create_battery_backend() -> Arc<dyn BatteryBackend> {
    let mock_enabled = std::env::var("PANERUST_BATTERY_MOCK")
        .map(|v| matches!(v.to_lowercase().as_str(), "1" | "true" | "yes"))
        .unwrap_or(false);

    if mock_enabled {
        tracing::info!("Battery backend: Dev mock (PANERUST_BATTERY_MOCK=true)");
        return Arc::new(mock::MockBattery::new());
    }

    if let Some(real) = sysfs::SysfsBattery::detect() {
        tracing::info!("Battery backend: Lenovo ideapad_acpi sysfs");
        Arc::new(real)
    } else if let Some(generic) = sysfs::GenericBattery::detect() {
        tracing::info!("Battery backend: Generic power_supply sysfs (read-only)");
        Arc::new(generic)
    } else {
        tracing::info!("Battery backend: None detected (VPS/desktop host)");
        Arc::new(NoBattery)
    }
}
