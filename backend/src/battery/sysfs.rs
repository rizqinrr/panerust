use std::{fs, path::PathBuf};

use crate::error::AppError;

use super::{BatteryBackend, BatteryStatus};

const IDEAPAD_DRIVER_DIR: &str = "/sys/bus/platform/drivers/ideapad_acpi";
const POWER_SUPPLY_DIR: &str = "/sys/class/power_supply";

pub struct SysfsBattery {
    conservation_path: PathBuf,
    battery_dir: Option<PathBuf>,
}

impl SysfsBattery {
    pub fn detect() -> Option<Self> {
        let conservation_path = find_conservation_file()?;
        let battery_dir = find_battery_dir();
        Some(Self {
            conservation_path,
            battery_dir,
        })
    }
}

impl BatteryBackend for SysfsBattery {
    fn status(&self) -> BatteryStatus {
        let (percent, status) = read_power_supply(self.battery_dir.as_ref());
        let conservation_mode = fs::read_to_string(&self.conservation_path)
            .ok()
            .and_then(|raw| match raw.trim() {
                "1" => Some(true),
                "0" => Some(false),
                _ => None,
            });

        BatteryStatus {
            present: self.battery_dir.is_some(),
            percent,
            status,
            conservation_mode,
            conservation_supported: true,
            mock: false,
            source: "ideapad_acpi".to_string(),
        }
    }

    fn set_conservation(&self, enabled: bool) -> Result<BatteryStatus, AppError> {
        let val = if enabled { "1" } else { "0" };
        fs::write(&self.conservation_path, val).map_err(|e| {
            AppError::Forbidden(format!(
                "Gagal menulis conservation_mode ({}): {e}. Pastikan udev rule aktif.",
                self.conservation_path.display()
            ))
        })?;
        Ok(self.status())
    }
}

pub struct GenericBattery {
    battery_dir: PathBuf,
}

impl GenericBattery {
    pub fn detect() -> Option<Self> {
        let battery_dir = find_battery_dir()?;
        Some(Self { battery_dir })
    }
}

impl BatteryBackend for GenericBattery {
    fn status(&self) -> BatteryStatus {
        let (percent, status) = read_power_supply(Some(&self.battery_dir));
        BatteryStatus {
            present: true,
            percent,
            status,
            conservation_mode: None,
            conservation_supported: false,
            mock: false,
            source: "power_supply".to_string(),
        }
    }

    fn set_conservation(&self, _enabled: bool) -> Result<BatteryStatus, AppError> {
        Err(AppError::BadRequest(
            "Limit 60% hanya tersedia pada driver Lenovo ideapad_acpi.".to_string(),
        ))
    }
}

pub fn find_battery_dir() -> Option<PathBuf> {
    let entries = fs::read_dir(POWER_SUPPLY_DIR).ok()?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with("BAT") {
            return Some(entry.path());
        }
    }
    None
}

pub fn read_power_supply(battery_dir: Option<&PathBuf>) -> (Option<u8>, String) {
    let Some(dir) = battery_dir else {
        return (None, "Unknown".to_string());
    };
    let percent = fs::read_to_string(dir.join("capacity"))
        .ok()
        .and_then(|s| s.trim().parse::<u8>().ok());
    let status = fs::read_to_string(dir.join("status"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown".to_string());
    (percent, status)
}

fn find_conservation_file() -> Option<PathBuf> {
    let entries = fs::read_dir(IDEAPAD_DRIVER_DIR).ok()?;
    for entry in entries.flatten() {
        let candidate = entry.path().join("conservation_mode");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}
