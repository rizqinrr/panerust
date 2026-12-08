use std::net::SocketAddr;

use axum::{
    Json, Router,
    extract::{ConnectInfo, State},
    routing::{get, post},
};
use axum_extra::extract::cookie::SignedCookieJar;
use serde::{Deserialize, Serialize};

use crate::{
    auth::{RequireAuth, build_logout_cookie, build_session_cookie},
    error::AppError,
    settings::{APP_VERSION, GITHUB_REPO},
    state::AppState,
};

#[derive(Deserialize)]
struct LoginRequest {
    username: String,
    password: String,
}

#[derive(Serialize)]
struct AuthUserResponse {
    authenticated: bool,
    username: String,
    email: String,
    timezone: String,
    check_updates: bool,
    default_password_active: bool,
    version: &'static str,
    repo: &'static str,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
}

async fn login(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    jar: SignedCookieJar,
    Json(payload): Json<LoginRequest>,
) -> Result<(SignedCookieJar, Json<AuthUserResponse>), AppError> {
    let client_ip = addr.ip();

    if let Err(retry_after_secs) = state.rate_limiter.check(client_ip) {
        return Err(AppError::TooManyRequests {
            message: format!(
                "Terlalu banyak percobaan login gagal. Coba lagi dalam {retry_after_secs} detik."
            ),
            retry_after_secs,
        });
    }

    let Some(user) = state
        .settings
        .verify_login(&payload.username, &payload.password)
    else {
        state.rate_limiter.record_failure(client_ip);
        return Err(AppError::Unauthorized(
            "Username/email atau password salah.".to_string(),
        ));
    };

    state.rate_limiter.clear(client_ip);
    let updated_jar = jar.add(build_session_cookie(user.admin_username.clone()));

    Ok((
        updated_jar,
        Json(AuthUserResponse {
            authenticated: true,
            username: user.admin_username,
            email: user.admin_email,
            timezone: user.timezone,
            check_updates: user.check_updates,
            default_password_active: user.default_password_active,
            version: APP_VERSION,
            repo: GITHUB_REPO,
        }),
    ))
}

async fn logout(jar: SignedCookieJar) -> (SignedCookieJar, Json<serde_json::Value>) {
    let updated_jar = jar.remove(build_logout_cookie());
    (updated_jar, Json(serde_json::json!({ "ok": true })))
}

async fn me(_auth: RequireAuth, State(state): State<AppState>) -> Json<AuthUserResponse> {
    let s = state.settings.snapshot();
    Json(AuthUserResponse {
        authenticated: true,
        username: s.admin_username,
        email: s.admin_email,
        timezone: s.timezone,
        check_updates: s.check_updates,
        default_password_active: s.default_password_active,
        version: APP_VERSION,
        repo: GITHUB_REPO,
    })
}
