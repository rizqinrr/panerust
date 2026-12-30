use std::{ops::Deref, sync::Arc};

use axum::extract::FromRef;
use axum_extra::extract::cookie::Key;

use crate::{
    auth::{AuthState, LoginRateLimiter, derive_cookie_key},
    battery::{BatteryBackend, create_battery_backend},
    config::AppConfig,
    docker::DockerService,
    files::FileVault,
    power::PowerController,
    system::SystemMonitor,
};

pub struct InnerState {
    pub config: AppConfig,
    pub cookie_key: Key,
    pub rate_limiter: LoginRateLimiter,
    pub system: SystemMonitor,
    pub battery: Arc<dyn BatteryBackend>,
    pub docker: DockerService,
    pub files: FileVault,
    pub power: PowerController,
}

#[derive(Clone)]
pub struct AppState(pub Arc<InnerState>);

impl AppState {
    pub fn new(config: AppConfig) -> Self {
        let cookie_key = derive_cookie_key(&config.session_secret);
        let files = FileVault::new(config.data_dir.clone());
        let power = PowerController::new(config.power_dry_run);
        let inner = InnerState {
            config,
            cookie_key,
            rate_limiter: LoginRateLimiter::new(),
            system: SystemMonitor::new(),
            battery: create_battery_backend(),
            docker: DockerService::new(),
            files,
            power,
        };
        Self(Arc::new(inner))
    }
}

impl Deref for AppState {
    type Target = InnerState;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl FromRef<AppState> for Key {
    fn from_ref(state: &AppState) -> Self {
        state.0.cookie_key.clone()
    }
}

impl AuthState for AppState {
    fn admin_user(&self) -> &str {
        &self.0.config.admin_user
    }
}
