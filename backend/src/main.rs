mod auth;
mod battery;
mod config;
mod docker;
mod error;
mod files;
mod plugins;
mod power;
mod routes;
mod settings;
mod state;
mod static_assets;
mod system;

use std::net::SocketAddr;

use axum::Router;
use tower_http::{compression::CompressionLayer, trace::TraceLayer};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("panerust=info,tower_http=info")),
        )
        .init();

    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("hash-password") {
        run_hash_password_cli();
        return;
    }

    let cfg = match config::AppConfig::from_env() {
        Ok(c) => c,
        Err(err) => {
            eprintln!("Configuration error: {err}");
            std::process::exit(1);
        }
    };

    let addr = format!("{}:{}", cfg.host, cfg.port);
    let app_state = state::AppState::new(cfg);

    let startup_state = app_state.clone();
    tokio::spawn(async move {
        let disabled = startup_state.settings.disabled_plugins();
        startup_state
            .supervisor
            .sync_all(&startup_state.plugins, &disabled)
            .await;
    });

    let app = Router::new()
        .nest("/api", routes::api_router())
        .route("/s/{token}", axum::routing::get(routes::short_file_share_view))
        .fallback(static_assets::serve_spa)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(app_state);

    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("failed to bind TCP listener");
    tracing::info!("PaneRust listening on http://{addr}");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .expect("server error");
}

fn run_hash_password_cli() {
    let password = rpassword::prompt_password("Masukkan password admin baru: ")
        .expect("gagal membaca password dari terminal");
    if password.len() < 6 {
        eprintln!("Password minimal 6 karakter.");
        std::process::exit(1);
    }
    let confirm = rpassword::prompt_password("Ulangi password admin: ")
        .expect("gagal membaca konfirmasi password");
    if password != confirm {
        eprintln!("Konfirmasi password tidak cocok.");
        std::process::exit(1);
    }
    match auth::hash_password(&password) {
        Ok(hash) => {
            println!("\nSalin baris berikut ke file .env:\n");
            println!("ADMIN_PASSWORD_HASH='{hash}'");
        }
        Err(err) => {
            eprintln!("Gagal membuat hash: {err}");
            std::process::exit(1);
        }
    }
}
