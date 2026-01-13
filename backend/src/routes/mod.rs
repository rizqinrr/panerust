mod auth;
mod battery;
mod docker;
mod files;
mod plugins;
mod settings;
mod system;

pub use plugins::short_file_share_view;

use axum::{Router, routing::get};

use crate::state::AppState;

pub fn api_router() -> Router<AppState> {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .nest("/auth", auth::router())
        .nest("/system", system::router())
        .nest("/battery", battery::router())
        .nest("/docker", docker::router())
        .nest("/files", files::router())
        .nest("/plugins", plugins::router())
        .nest("/settings", settings::router())
}
