use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde::Deserialize;

use crate::{
    auth::RequireAuth,
    config::{AppsConfig, load_apps_config},
    error::AppError,
    power::PowerResult,
    state::AppState,
    system::SystemStats,
};

#[derive(Deserialize)]
struct PowerRequest {
    action: String,
    password: String,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/stats", get(stats))
        .route("/apps", get(apps))
        .route("/power", post(power_action))
}

async fn stats(_auth: RequireAuth, State(state): State<AppState>) -> Json<SystemStats> {
    Json(state.system.snapshot())
}

async fn apps(_auth: RequireAuth, State(state): State<AppState>) -> Json<AppsConfig> {
    Json(load_apps_config(&state.config.apps_config_path))
}

async fn power_action(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<PowerRequest>,
) -> Result<Json<PowerResult>, AppError> {
    let result = state
        .power
        .execute(
            &payload.action,
            &payload.password,
            &state.config.admin_password_hash,
        )
        .await?;
    Ok(Json(result))
}
