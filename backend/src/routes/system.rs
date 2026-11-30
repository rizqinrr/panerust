use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde::Deserialize;

use crate::{
    auth::RequireAuth,
    config::{AppsConfig, load_apps_config, save_apps_config},
    docker::AppsUsageResponse,
    error::AppError,
    power::PowerResult,
    state::AppState,
    system::{ListeningPort, SystemStats, list_listening_ports},
};

#[derive(Deserialize)]
struct PowerRequest {
    action: String,
    password: String,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/stats", get(stats))
        .route("/ports", get(ports))
        .route("/apps", get(apps).put(update_apps))
        .route("/apps/usage", get(apps_usage))
        .route("/power", post(power_action))
}

async fn stats(_auth: RequireAuth, State(state): State<AppState>) -> Json<SystemStats> {
    Json(state.system.snapshot())
}

async fn ports(_auth: RequireAuth) -> Json<Vec<ListeningPort>> {
    Json(list_listening_ports().await)
}

async fn apps(_auth: RequireAuth, State(state): State<AppState>) -> Json<AppsConfig> {
    Json(load_apps_config(&state.config.apps_config_path))
}

async fn update_apps(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<AppsConfig>,
) -> Result<Json<AppsConfig>, AppError> {
    save_apps_config(&state.config.apps_config_path, &payload)?;
    Ok(Json(payload))
}

async fn apps_usage(_auth: RequireAuth, State(state): State<AppState>) -> Json<AppsUsageResponse> {
    let apps_cfg = load_apps_config(&state.config.apps_config_path);
    let host_mem = state.system.snapshot().memory_total_bytes;
    Json(state.docker.apps_usage(&apps_cfg.apps, host_mem).await)
}

async fn power_action(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<PowerRequest>,
) -> Result<Json<PowerResult>, AppError> {
    let current_hash = state.settings.admin_password_hash();
    let result = state
        .power
        .execute(&payload.action, &payload.password, &current_hash)
        .await?;
    Ok(Json(result))
}
