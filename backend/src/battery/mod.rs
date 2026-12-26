mod mock;
mod sysfs;

use std::sync::Arc;

use serde::Serialize;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize)]
pub struct BatteryStatus {
    pub percent: Option<u8>,
    pub status: String,
    pub conservation_mode: Option<bool>,
    pub conservation_supported: bool,
    pub mock: bool,
    pub source: String,
}

/// Seam between hardware Lenovo `ideapad_acpi` sysfs and local dev fallback.
pub trait BatteryBackend: Send + Sync {
    fn status(&self) -> BatteryStatus;
    fn set_conservation(&self, enabled: bool) -> Result<BatteryStatus, AppError>;
}

/// Auto-detect real Lenovo `ideapad_acpi` sysfs; fall back to dev mock otherwise.
pub fn create_battery_backend() -> Arc<dyn BatteryBackend> {
    if let Some(real) = sysfs::SysfsBattery::detect() {
        tracing::info!("Battery backend: Lenovo ideapad_acpi sysfs");
        Arc::new(real)
    } else {
        tracing::info!("Battery backend: Dev fallback (ideapad_acpi not found)");
        Arc::new(mock::MockBattery::new())
    }
}
