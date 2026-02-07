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
    if args.get(1).map(String::as_str) == Some("reset-admin") {
        run_reset_admin_cli();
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

fn run_reset_admin_cli() {
    use std::io::{self, Write};
    let cfg = match config::AppConfig::from_env() {
        Ok(c) => c,
        Err(err) => {
            eprintln!("Failed to load configuration: {err}");
            std::process::exit(1);
        }
    };
    let store = settings::SettingsStore::load_or_init(&cfg);
    let current_user = store.admin_username();
    println!("Current admin username: {current_user}");
    print!("New username [press Enter to keep '{current_user}']: ");
    let _ = io::stdout().flush();

    let mut username_input = String::new();
    if io::stdin().read_line(&mut username_input).is_err() {
        eprintln!("Failed to read username input.");
        std::process::exit(1);
    }
    let next_username = {
        let trimmed = username_input.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    };

    let password = rpassword::prompt_password("New admin password (min 6 chars): ")
        .expect("failed to read password from terminal");
    if password.len() < 6 {
        eprintln!("Password must be at least 6 characters.");
        std::process::exit(1);
    }
    let confirm = rpassword::prompt_password("Confirm new password: ")
        .expect("failed to read password confirmation");
    if password != confirm {
        eprintln!("Password confirmation does not match.");
        std::process::exit(1);
    }

    match store.reset_admin_credentials(next_username.as_deref(), &password) {
        Ok(final_user) => {
            println!("\nUpdated admin credentials for '{final_user}'.");
            println!("Restart the service to apply immediately:");
            println!("  sudo systemctl restart panerust");
        }
        Err(err) => {
            eprintln!("Failed to update credentials: {err:?}");
            std::process::exit(1);
        }
    }
}
