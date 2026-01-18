use std::path::Path;

use argon2::{Argon2, password_hash::PasswordHasher};
use axum::{
    Json, Router,
    extract::{Path as AxumPath, State},
    http::StatusCode,
    routing::{delete, get},
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};

use crate::{
    db::now_iso8601,
    error::AppError,
    main_state::AppState,
    path_guard::{resolve_existing_in_root, sanitize_rel_path},
    routes::roots::fetch_root,
};

#[derive(Debug, Clone, Serialize)]
pub struct ShareEntry {
    pub token: String,
    pub root_id: String,
    pub rel_path: String,
    pub name: String,
    pub is_dir: bool,
    pub kind: String,
    pub allow_delete: bool,
    pub has_password: bool,
    pub max_file_bytes: Option<u64>,
    pub expires_at: Option<String>,
    pub view_count: u64,
    pub download_count: u64,
    pub upload_count: u64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ShareEventEntry {
    pub id: i64,
    pub action: String,
    pub file_path: String,
    pub client_ip: String,
    pub device_summary: String,
    pub user_agent: String,
    pub accept_language: String,
    pub referer: String,
    pub created_at: String,
}

#[derive(Deserialize)]
pub struct CreateShareRequest {
    pub root_id: String,
    #[serde(default)]
    pub rel_path: String,
    pub kind: String,
    #[serde(default)]
    pub allow_delete: bool,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub max_file_mb: Option<u64>,
    #[serde(default)]
    pub expires_in_hours: Option<i64>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_shares).post(create_share))
        .route("/{token}", delete(revoke_share))
        .route("/{token}/events", get(list_share_events))
}

fn display_name(rel_path: &str, root_id: &str) -> String {
    let trimmed = rel_path.trim_matches('/');
    if trimmed.is_empty() {
        format!("{root_id} (root)")
    } else {
        Path::new(trimmed)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(trimmed)
            .to_string()
    }
}

async fn list_shares(State(state): State<AppState>) -> Result<Json<Vec<ShareEntry>>, AppError> {
    let items = state.db.with_conn(|conn| {
        let mut stmt = conn
            .prepare(
                "SELECT token, root_id, rel_path, is_dir, kind, allow_delete, password_hash, max_file_bytes, expires_at, view_count, download_count, upload_count, created_at
                 FROM shares ORDER BY created_at DESC",
            )
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                let root_id: String = row.get(1)?;
                let rel_path: String = row.get(2)?;
                let pw_hash: Option<String> = row.get(6)?;
                Ok(ShareEntry {
                    token: row.get(0)?,
                    name: display_name(&rel_path, &root_id),
                    root_id,
                    rel_path,
                    is_dir: row.get::<_, i64>(3)? != 0,
                    kind: row.get(4)?,
                    allow_delete: row.get::<_, i64>(5)? != 0,
                    has_password: pw_hash.is_some(),
                    max_file_bytes: row.get::<_, Option<i64>>(7)?.map(|v| v.max(0) as u64),
                    expires_at: row.get(8)?,
                    view_count: row.get::<_, i64>(9)?.max(0) as u64,
                    download_count: row.get::<_, i64>(10)?.max(0) as u64,
                    upload_count: row.get::<_, i64>(11)?.max(0) as u64,
                    created_at: row.get(12)?,
                })
            })
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        Ok(rows.filter_map(Result::ok).collect())
    })?;
    Ok(Json(items))
}

async fn create_share(
    State(state): State<AppState>,
    Json(payload): Json<CreateShareRequest>,
) -> Result<(StatusCode, Json<ShareEntry>), AppError> {
    let kind = payload.kind.trim().to_ascii_lowercase();
    if !matches!(kind.as_str(), "download" | "drop" | "collab") {
        return Err(AppError::BadRequest(
            "Share kind must be 'download', 'drop', or 'collab'.".to_string(),
        ));
    }

    let root = fetch_root(&state, &payload.root_id)?;
    if root.read_only && kind != "download" {
        return Err(AppError::Forbidden(
            "Read-only root only supports 'download' shares.".to_string(),
        ));
    }

    let clean_rel = sanitize_rel_path(&payload.rel_path)?
        .to_string_lossy()
        .replace('\\', "/");
    let target = resolve_existing_in_root(Path::new(&root.host_path), &clean_rel)?;
    let is_dir = target.is_dir();

    if !is_dir && kind != "download" {
        return Err(AppError::BadRequest(
            "Single-file shares only support 'download' mode.".to_string(),
        ));
    }

    let pw_hash = match payload.password.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(pw) => {
            let hash = Argon2::default()
                .hash_password(pw.as_bytes())
                .map_err(|e| AppError::Internal(format!("Password hashing failed: {e}")))?
                .to_string();
            Some(hash)
        }
        None => None,
    };

    let expires_at = payload
        .expires_in_hours
        .filter(|&h| h > 0)
        .and_then(|h| {
            OffsetDateTime::now_utc()
                .checked_add(Duration::hours(h))
                .and_then(|t| t.format(&Rfc3339).ok())
        });

    let max_file_bytes = payload
        .max_file_mb
        .filter(|&mb| mb > 0)
        .map(|mb| mb.saturating_mul(1024 * 1024));

    let token = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        &uuid::Uuid::new_v4().simple().to_string()[..8]
    );
    let created_at = now_iso8601();

    let allow_delete = is_dir && kind != "download" && payload.allow_delete;

    let entry = ShareEntry {
        token: token.clone(),
        root_id: root.id.clone(),
        rel_path: clean_rel.clone(),
        name: display_name(&clean_rel, &root.id),
        is_dir,
        kind: kind.clone(),
        allow_delete,
        has_password: pw_hash.is_some(),
        max_file_bytes,
        expires_at: expires_at.clone(),
        view_count: 0,
        download_count: 0,
        upload_count: 0,
        created_at: created_at.clone(),
    };

    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO shares (token, root_id, rel_path, is_dir, kind, allow_delete, password_hash, max_file_bytes, expires_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                entry.token,
                entry.root_id,
                entry.rel_path,
                if entry.is_dir { 1 } else { 0 },
                entry.kind,
                if entry.allow_delete { 1 } else { 0 },
                pw_hash,
                entry.max_file_bytes.map(|v| v as i64),
                entry.expires_at,
                entry.created_at
            ],
        )
        .map_err(|e| AppError::Internal(format!("Failed to save share: {e}")))?;
        Ok(())
    })?;

    Ok((StatusCode::CREATED, Json(entry)))
}

async fn list_share_events(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> Result<Json<Vec<ShareEventEntry>>, AppError> {
    let items = state.db.with_conn(|conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, action, file_path, client_ip, device_summary, user_agent, accept_language, referer, created_at
                 FROM share_events WHERE token = ?1 ORDER BY id DESC LIMIT 100",
            )
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        let rows = stmt
            .query_map(params![token], |row| {
                Ok(ShareEventEntry {
                    id: row.get(0)?,
                    action: row.get(1)?,
                    file_path: row.get(2)?,
                    client_ip: row.get(3)?,
                    device_summary: row.get(4)?,
                    user_agent: row.get(5)?,
                    accept_language: row.get(6)?,
                    referer: row.get(7)?,
                    created_at: row.get(8)?,
                })
            })
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        Ok(rows.filter_map(Result::ok).collect())
    })?;
    Ok(Json(items))
}

async fn revoke_share(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let deleted = state.db.with_conn(|conn| {
        conn.execute("DELETE FROM shares WHERE token = ?1", params![token])
            .map_err(|e| AppError::Internal(format!("Failed to revoke share: {e}")))
    })?;
    if deleted == 0 {
        return Err(AppError::NotFound("Share link not found.".to_string()));
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}
