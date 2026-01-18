use std::net::SocketAddr;

use axum::{
    Json, Router,
    body::Body,
    extract::{ConnectInfo, Path, Request, State},
    http::{HeaderMap, HeaderValue, header},
    response::{IntoResponse, Response},
    routing::{any, delete, get, post},
};
use serde::Deserialize;

use crate::{
    auth::RequireAuth,
    error::AppError,
    plugins::{PluginsListResponse, proxy::forward_to_plugin, validate_plugin_id},
    state::AppState,
};

#[derive(Deserialize)]
struct TogglePluginRequest {
    enabled: bool,
}

#[derive(Deserialize)]
struct InstallPluginRequest {
    id: String,
    download_url: String,
    sha256: String,
    #[serde(default)]
    upgrade: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_plugins))
        .route("/install", post(install_plugin))
        .route("/{id}/toggle", post(toggle_plugin))
        .route("/{id}", delete(uninstall_plugin))
        .route("/{id}/ui", get(serve_plugin_ui_index))
        .route("/{id}/ui/{*asset}", get(serve_plugin_ui_asset))
        .route("/{id}/proxy", any(proxy_plugin_root))
        .route("/{id}/proxy/{*rest}", any(proxy_plugin_path))
        .route("/{id}/public/{*rest}", any(public_plugin_path))
}

async fn list_plugins(
    _auth: RequireAuth,
    State(state): State<AppState>,
) -> Json<PluginsListResponse> {
    let disabled = state.settings.disabled_plugins();
    Json(state.plugins.list(&disabled).await)
}

async fn install_plugin(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<InstallPluginRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    if payload.upgrade {
        state.supervisor.stop(&payload.id).await;
    }
    state
        .plugins
        .install_from_catalog(
            &payload.id,
            &payload.download_url,
            &payload.sha256,
            payload.upgrade,
        )
        .await?;
    let _ = state.settings.set_plugin_enabled(&payload.id, true);
    if let (Ok(manifest), Ok(dir)) = (
        state.plugins.load_manifest(&payload.id),
        state.plugins.plugin_dir_path(&payload.id),
    ) {
        state
            .supervisor
            .ensure_started(&payload.id, &dir, &manifest)
            .await;
    }
    Ok(Json(serde_json::json!({
        "ok": true,
        "id": payload.id
    })))
}

async fn toggle_plugin(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(payload): Json<TogglePluginRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    validate_plugin_id(&id)?;
    let manifest = state.plugins.load_manifest(&id)?;
    state.settings.set_plugin_enabled(&id, payload.enabled)?;
    if payload.enabled {
        if let Ok(dir) = state.plugins.plugin_dir_path(&id) {
            state.supervisor.ensure_started(&id, &dir, &manifest).await;
        }
    } else {
        state.supervisor.stop(&id).await;
    }
    Ok(Json(serde_json::json!({
        "ok": true,
        "id": id,
        "enabled": payload.enabled
    })))
}

async fn uninstall_plugin(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    state.supervisor.stop(&id).await;
    state.plugins.uninstall(&id)?;
    let _ = state.settings.set_plugin_enabled(&id, true);
    Ok(Json(serde_json::json!({ "ok": true, "id": id })))
}

async fn serve_plugin_ui_index(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    if !state.settings.is_plugin_enabled(&id) {
        return Err(AppError::Forbidden("Plugin sedang dinonaktifkan.".to_string()));
    }
    let manifest = state.plugins.load_manifest(&id)?;
    let entry = manifest
        .ui_entry
        .as_deref()
        .ok_or_else(|| AppError::NotFound("Plugin ini tidak memiliki halaman UI.".to_string()))?;
    serve_file_response(state.plugins.resolve_ui_path(&manifest, entry)?)
}

async fn serve_plugin_ui_asset(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path((id, asset)): Path<(String, String)>,
) -> Result<Response, AppError> {
    if !state.settings.is_plugin_enabled(&id) {
        return Err(AppError::Forbidden("Plugin sedang dinonaktifkan.".to_string()));
    }
    let manifest = state.plugins.load_manifest(&id)?;
    let rel = format!("ui/{}", asset.trim_start_matches('/'));
    serve_file_response(state.plugins.resolve_ui_path(&manifest, &rel)?)
}

fn serve_file_response(path: std::path::PathBuf) -> Result<Response, AppError> {
    let bytes = std::fs::read(&path)
        .map_err(|e| AppError::Internal(format!("Gagal membaca aset UI plugin: {e}")))?;
    let mime = mime_guess::from_path(&path).first_or_octet_stream();
    let mut resp = Body::from(bytes).into_response();
    if let Ok(ct) = HeaderValue::from_str(mime.as_ref()) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    Ok(resp)
}

async fn proxy_plugin_root(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
    req: Request<Body>,
) -> Result<Response, AppError> {
    proxy_inner(state, id, "", req).await
}

async fn proxy_plugin_path(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path((id, rest)): Path<(String, String)>,
    req: Request<Body>,
) -> Result<Response, AppError> {
    proxy_inner(state, id, &rest, req).await
}

async fn proxy_inner(
    state: AppState,
    id: String,
    rest: &str,
    req: Request<Body>,
) -> Result<Response, AppError> {
    if !state.settings.is_plugin_enabled(&id) {
        return Err(AppError::Forbidden("Plugin is disabled.".to_string()));
    }
    let manifest = state.plugins.load_manifest(&id)?;
    let query = req
        .uri()
        .query()
        .map(|q| format!("?{q}"))
        .unwrap_or_default();
    let upstream_uri = format!("/{}{}", rest.trim_start_matches('/'), query);
    let admin_user = state.settings.admin_username();
    forward_to_plugin(&manifest.transport, &upstream_uri, req, Some(&admin_user), None).await
}

fn resolve_client_ip(headers: &HeaderMap, peer: SocketAddr) -> String {
    if let Some(cf) = headers.get("cf-connecting-ip").and_then(|v| v.to_str().ok()) {
        let s = cf.trim();
        if !s.is_empty() {
            return s.to_string();
        }
    }
    if let Some(real) = headers.get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let s = real.trim();
        if !s.is_empty() {
            return s.to_string();
        }
    }
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
            return first.to_string();
        }
    }
    peer.ip().to_string()
}

async fn public_plugin_path(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Path((id, rest)): Path<(String, String)>,
    req: Request<Body>,
) -> Result<Response, AppError> {
    if !state.settings.is_plugin_enabled(&id) {
        return Err(AppError::Forbidden("Plugin is disabled.".to_string()));
    }
    let manifest = state.plugins.load_manifest(&id)?;
    let rel_path = format!("/public/{}", rest.trim_start_matches('/'));
    if !manifest.is_public_path_allowed(&rel_path) {
        return Err(AppError::Forbidden(
            "This plugin endpoint is not exposed publicly.".to_string(),
        ));
    }
    let query = req
        .uri()
        .query()
        .map(|q| format!("?{q}"))
        .unwrap_or_default();
    let upstream_uri = format!("{rel_path}{query}");
    let client_ip = resolve_client_ip(req.headers(), peer);
    forward_to_plugin(&manifest.transport, &upstream_uri, req, None, Some(&client_ip)).await
}

/// Short public share alias (`/s/{token}`) forwarding to the `file-share` plugin's
/// `/public/view/{token}` when `file-share` is enabled and opts into `/public`.
pub async fn short_file_share_view(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Path(token): Path<String>,
    req: Request<Body>,
) -> Result<Response, AppError> {
    if !state.settings.is_plugin_enabled("file-share") {
        return Err(AppError::NotFound("Share link not found.".to_string()));
    }
    let manifest = state
        .plugins
        .load_manifest("file-share")
        .map_err(|_| AppError::NotFound("Share link not found.".to_string()))?;
    let rel_path = format!("/public/view/{}", token.trim_matches('/'));
    if !manifest.is_public_path_allowed(&rel_path) {
        return Err(AppError::Forbidden(
            "This plugin endpoint is not exposed publicly.".to_string(),
        ));
    }
    let client_ip = resolve_client_ip(req.headers(), peer);
    forward_to_plugin(&manifest.transport, &rel_path, req, None, Some(&client_ip)).await
}
