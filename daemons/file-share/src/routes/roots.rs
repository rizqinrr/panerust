use std::{fs, path::PathBuf};

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{delete, get},
};
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::{
    db::now_iso8601,
    error::AppError,
    main_state::AppState,
};

#[derive(Debug, Clone, Serialize)]
pub struct RootEntry {
    pub id: String,
    pub label: String,
    pub host_path: String,
    pub read_only: bool,
    pub created_at: String,
}

#[derive(Deserialize)]
pub struct CreateRootRequest {
    pub id: String,
    pub label: String,
    pub host_path: String,
    #[serde(default)]
    pub read_only: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_roots).post(create_root))
        .route("/{id}", delete(delete_root))
}

pub fn fetch_root(state: &AppState, root_id: &str) -> Result<RootEntry, AppError> {
    state.db.with_conn(|conn| {
        conn.query_row(
            "SELECT id, label, host_path, read_only, created_at FROM roots WHERE id = ?1",
            params![root_id],
            |row| {
                Ok(RootEntry {
                    id: row.get(0)?,
                    label: row.get(1)?,
                    host_path: row.get(2)?,
                    read_only: row.get::<_, i64>(3)? != 0,
                    created_at: row.get(4)?,
                })
            },
        )
        .map_err(|_| AppError::NotFound(format!("Root '{root_id}' not found.")))
    })
}

async fn list_roots(State(state): State<AppState>) -> Result<Json<Vec<RootEntry>>, AppError> {
    let items = state.db.with_conn(|conn| {
        let mut stmt = conn
            .prepare("SELECT id, label, host_path, read_only, created_at FROM roots ORDER BY created_at ASC")
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(RootEntry {
                    id: row.get(0)?,
                    label: row.get(1)?,
                    host_path: row.get(2)?,
                    read_only: row.get::<_, i64>(3)? != 0,
                    created_at: row.get(4)?,
                })
            })
            .map_err(|e| AppError::Internal(format!("Query failed: {e}")))?;
        Ok(rows.filter_map(Result::ok).collect())
    })?;
    Ok(Json(items))
}

async fn create_root(
    State(state): State<AppState>,
    Json(payload): Json<CreateRootRequest>,
) -> Result<Json<RootEntry>, AppError> {
    let id = payload.id.trim().to_ascii_lowercase();
    if id.is_empty()
        || id.len() > 32
        || !id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        return Err(AppError::BadRequest(
            "Root ID must be 1-32 characters (a-z, 0-9, '-', '_').".to_string(),
        ));
    }
    let label = payload.label.trim();
    if label.is_empty() {
        return Err(AppError::BadRequest("Label is required.".to_string()));
    }
    let host_raw = payload.host_path.trim();
    if !host_raw.starts_with('/') {
        return Err(AppError::BadRequest(
            "Host path must be an absolute directory path.".to_string(),
        ));
    }
    let path_buf = PathBuf::from(host_raw);
    if !path_buf.exists() {
        fs::create_dir_all(&path_buf).map_err(|e| {
            AppError::BadRequest(format!("Failed to create directory '{host_raw}': {e}"))
        })?;
    }
    let canon = fs::canonicalize(&path_buf).map_err(|e| {
        AppError::BadRequest(format!("Cannot access directory '{host_raw}': {e}"))
    })?;
    if !canon.is_dir() {
        return Err(AppError::BadRequest("Host path is not a directory.".to_string()));
    }

    let entry = RootEntry {
        id: id.clone(),
        label: label.to_string(),
        host_path: canon.to_string_lossy().to_string(),
        read_only: payload.read_only,
        created_at: now_iso8601(),
    };

    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO roots (id, label, host_path, read_only, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                entry.id,
                entry.label,
                entry.host_path,
                if entry.read_only { 1 } else { 0 },
                entry.created_at
            ],
        )
        .map_err(|e| AppError::Conflict(format!("Root ID or path already exists: {e}")))?;
        Ok(())
    })?;

    Ok(Json(entry))
}

async fn delete_root(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let deleted = state.db.with_conn(|conn| {
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM roots", [], |row| row.get(0))
            .unwrap_or(0);
        if count <= 1 {
            return Err(AppError::BadRequest(
                "At least one root directory must remain configured.".to_string(),
            ));
        }
        conn.execute("DELETE FROM roots WHERE id = ?1", params![id])
            .map_err(|e| AppError::Internal(format!("Failed to delete root: {e}")))
    })?;
    if deleted == 0 {
        return Err(AppError::NotFound("Root not found.".to_string()));
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}
