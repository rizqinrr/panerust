mod config;
mod db;
mod error;
mod io_util;
mod main_state;
mod path_guard;
mod routes;

use axum::{Json, Router, extract::DefaultBodyLimit, routing::get};
use serde_json::json;
use tokio::net::TcpListener;

use crate::{config::Config, db::Db, main_state::AppState};

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "panerust_file_share=info".into()),
        )
        .init();

    let cfg = Config::from_env();
    let db = Db::open_and_migrate(&cfg.data_dir, &cfg.default_root)
        .expect("failed to initialize file-share SQLite database");

    let share_secret = uuid::Uuid::new_v4().to_string();
    let state = AppState { db, share_secret };

    let app = Router::new()
        .route("/health", get(|| async { Json(json!({ "ok": true })) }))
        .nest("/roots", routes::roots::router())
        .nest("/files", routes::files::router())
        .nest("/shares", routes::shares::router())
        .nest("/public", routes::public::router())
        .layer(DefaultBodyLimit::disable())
        .with_state(state);

    let addr = format!("127.0.0.1:{}", cfg.port);
    let listener = TcpListener::bind(&addr)
        .await
        .expect("failed to bind file-share listener");
    tracing::info!(%addr, "panerust-file-share daemon listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("file-share server error");
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
