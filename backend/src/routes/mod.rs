mod auth;
mod battery;
mod docker;
mod system;

use axum::{Router, routing::get};

use crate::state::AppState;

pub fn api_router() -> Router<AppState> {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .nest("/auth", auth::router())
        .nest("/system", system::router())
        .nest("/battery", battery::router())
        .nest("/docker", docker::router())
}
