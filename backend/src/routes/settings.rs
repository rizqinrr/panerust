use axum::{
    Json, Router,
    extract::State,
    routing::{get, patch},
};
use axum_extra::extract::cookie::SignedCookieJar;
use serde::Deserialize;

use crate::{
    auth::{RequireAuth, build_session_cookie},
    error::AppError,
    settings::PublicSettings,
    state::AppState,
};

#[derive(Deserialize)]
struct UpdateAccountRequest {
    current_password: String,
    username: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    new_password: Option<String>,
}

#[derive(Deserialize)]
struct UpdatePreferencesRequest {
    timezone: Option<String>,
    check_updates: Option<bool>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(get_settings))
        .route("/account", patch(update_account))
        .route("/preferences", patch(update_preferences))
}

async fn get_settings(
    _auth: RequireAuth,
    State(state): State<AppState>,
) -> Json<PublicSettings> {
    Json(state.settings.public_view())
}

async fn update_account(
    _auth: RequireAuth,
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Json(payload): Json<UpdateAccountRequest>,
) -> Result<(SignedCookieJar, Json<PublicSettings>), AppError> {
    let updated = state.settings.update_account(
        &payload.current_password,
        &payload.username,
        &payload.email,
        payload.new_password.as_deref(),
    )?;
    // Refresh session cookie with updated username so user stays signed in.
    let next_jar = jar.add(build_session_cookie(updated.username.clone()));
    Ok((next_jar, Json(updated)))
}

async fn update_preferences(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<UpdatePreferencesRequest>,
) -> Result<Json<PublicSettings>, AppError> {
    let updated = state
        .settings
        .update_preferences(payload.timezone.as_deref(), payload.check_updates)?;
    Ok(Json(updated))
}
