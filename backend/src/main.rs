mod config;
mod error;

use axum::{Router, routing::get};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("panerust=info")),
        )
        .init();

    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("hash-password") {
        println!("hash-password subcommand will be wired in Phase 1 (T1.1).");
        return;
    }

    match config::AppConfig::from_env() {
        Ok(cfg) => {
            let addr = format!("{}:{}", cfg.host, cfg.port);
            let app = Router::new().route("/api/health", get(|| async { "ok" }));
            let listener = tokio::net::TcpListener::bind(&addr)
                .await
                .expect("failed to bind TCP listener");
            tracing::info!("PaneRust listening on http://{addr}");
            axum::serve(listener, app).await.expect("server error");
        }
        Err(err) => {
            eprintln!("Configuration error: {err}");
            std::process::exit(1);
        }
    }
}
