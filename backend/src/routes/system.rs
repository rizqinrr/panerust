use axum::{Json, Router, extract::State, routing::get};

use crate::{
    auth::RequireAuth,
    config::{AppsConfig, load_apps_config},
    state::AppState,
    system::SystemStats,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/stats", get(stats))
        .route("/apps", get(apps))
}

async fn stats(_auth: RequireAuth, State(state): State<AppState>) -> Json<SystemStats> {
    Json(state.system.snapshot())
}

async fn apps(_auth: RequireAuth, State(state): State<AppState>) -> Json<AppsConfig> {
    Json(load_apps_config(&state.config.apps_config_path))
}
