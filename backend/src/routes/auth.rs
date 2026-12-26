use std::net::SocketAddr;

use axum::{
    Json, Router,
    extract::{ConnectInfo, State},
    routing::{get, post},
};
use axum_extra::extract::cookie::SignedCookieJar;
use serde::{Deserialize, Serialize};

use crate::{
    auth::{RequireAuth, build_logout_cookie, build_session_cookie, verify_password},
    error::AppError,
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

    let user_ok = payload.username.trim() == state.config.admin_user;
    let pass_ok = verify_password(&payload.password, &state.config.admin_password_hash);

    if !user_ok || !pass_ok {
        state.rate_limiter.record_failure(client_ip);
        return Err(AppError::Unauthorized(
            "Username atau password salah.".to_string(),
        ));
    }

    state.rate_limiter.clear(client_ip);
    let username = state.config.admin_user.clone();
    let updated_jar = jar.add(build_session_cookie(username.clone()));

    Ok((
        updated_jar,
        Json(AuthUserResponse {
            authenticated: true,
            username,
        }),
    ))
}

async fn logout(jar: SignedCookieJar) -> (SignedCookieJar, Json<serde_json::Value>) {
    let updated_jar = jar.remove(build_logout_cookie());
    (updated_jar, Json(serde_json::json!({ "ok": true })))
}

async fn me(auth: RequireAuth) -> Json<AuthUserResponse> {
    Json(AuthUserResponse {
        authenticated: true,
        username: auth.username,
    })
}
