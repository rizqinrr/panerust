use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde::Deserialize;

use crate::{auth::RequireAuth, battery::BatteryStatus, error::AppError, state::AppState};

#[derive(Deserialize)]
struct ConservationRequest {
    enabled: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(get_battery))
        .route("/conservation", post(toggle_conservation))
}

async fn get_battery(_auth: RequireAuth, State(state): State<AppState>) -> Json<BatteryStatus> {
    Json(state.battery.status())
}

async fn toggle_conservation(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<ConservationRequest>,
) -> Result<Json<BatteryStatus>, AppError> {
    let status = state.battery.set_conservation(payload.enabled)?;
    Ok(Json(status))
}
