use std::process::Stdio;

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    routing::{get, patch, post},
};
use axum_extra::extract::cookie::SignedCookieJar;
use serde::Deserialize;
use tokio::process::Command;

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
    public_url: Option<String>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(get_settings))
        .route("/account", patch(update_account))
        .route("/preferences", patch(update_preferences))
        .route("/update", post(trigger_self_update))
        .route("/update/status", get(get_update_status))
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
    let updated = state.settings.update_preferences(
        payload.timezone.as_deref(),
        payload.check_updates,
        payload.public_url.as_deref(),
    )?;
    Ok(Json(updated))
}

async fn trigger_self_update(
    _auth: RequireAuth,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    const UPDATER_PATH: &str = "/opt/panerust/update.sh";
    if !std::path::Path::new(UPDATER_PATH).is_file() {
        return Err(AppError::BadRequest(
            "Script /opt/panerust/update.sh tidak ditemukan. Jalankan pembaruan manual dari terminal."
                .to_string(),
        ));
    }

    let check = Command::new("sudo")
        .args(["-n", "-l", UPDATER_PATH])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await
        .map_err(|e| AppError::Internal(format!("Gagal memeriksa izin sudo updater: {e}")))?;

    if !check.success() {
        return Err(AppError::Forbidden(
            "Izin update 1-klik (sudoers) belum aktif di server ini. Jalankan `sudo /opt/panerust/update.sh` via SSH."
                .to_string(),
        ));
    }

    Command::new("sudo")
        .args(["-n", UPDATER_PATH])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| AppError::Internal(format!("Gagal menjalankan updater: {e}")))?;

    Ok((
        StatusCode::ACCEPTED,
        Json(serde_json::json!({
            "ok": true,
            "message": "Pembaruan dimulai. PaneRust akan restart dalam beberapa detik."
        })),
    ))
}

async fn get_update_status(_auth: RequireAuth) -> Json<serde_json::Value> {
    let version = env!("CARGO_PKG_VERSION");
    for status_path in [
        "/opt/panerust/.update-status.json",
        "/tmp/panerust-update-status.json",
    ] {
        if let Ok(raw) = std::fs::read_to_string(status_path) {
            if let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(obj) = parsed.as_object_mut() {
                    obj.insert("version".to_string(), serde_json::json!(version));
                }
                return Json(parsed);
            }
        }
    }
    Json(serde_json::json!({
        "version": version,
        "stage": "idle",
        "downloaded_bytes": 0,
        "total_bytes": 0,
        "message": ""
    }))
}
