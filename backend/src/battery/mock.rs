use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::AppError;

use super::{
    BatteryBackend, BatteryStatus,
    sysfs::{find_battery_dir, read_power_supply},
};

pub struct MockBattery {
    conservation_on: AtomicBool,
}

impl MockBattery {
    pub fn new() -> Self {
        Self {
            conservation_on: AtomicBool::new(true),
        }
    }
}

impl BatteryBackend for MockBattery {
    fn status(&self) -> BatteryStatus {
        let battery_dir = find_battery_dir();
        let (real_pct, real_status) = read_power_supply(battery_dir.as_ref());
        let conservation = self.conservation_on.load(Ordering::Relaxed);

        BatteryStatus {
            present: true,
            percent: real_pct.or(Some(60)),
            status: if real_pct.is_some() {
                real_status
            } else {
                "Not charging (Mock)".to_string()
            },
            conservation_mode: Some(conservation),
            conservation_supported: true,
            mock: true,
            source: "dev-mock".to_string(),
        }
    }

    fn set_conservation(&self, enabled: bool) -> Result<BatteryStatus, AppError> {
        self.conservation_on.store(enabled, Ordering::Relaxed);
        Ok(self.status())
    }
}
