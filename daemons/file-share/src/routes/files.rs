use std::{fs, path::Path};

use axum::{
    Json, Router,
    extract::{Multipart, Query, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use serde::{Deserialize, Serialize};

use crate::{
    error::AppError,
    io_util::{FileEntry, UploadedItem, list_directory, stream_file_download, stream_multipart_upload},
    main_state::AppState,
    path_guard::{resolve_existing_in_root, resolve_new_in_root},
    routes::roots::fetch_root,
};

#[derive(Deserialize)]
pub struct BrowseQuery {
    pub root: Option<String>,
    pub path: Option<String>,
}

#[derive(Serialize)]
pub struct BrowseResponse {
    pub root_id: String,
    pub path: String,
    pub read_only: bool,
    pub entries: Vec<FileEntry>,
}

#[derive(Deserialize)]
pub struct MkdirRequest {
    pub root: String,
    #[serde(default)]
    pub path: String,
    pub name: String,
}

#[derive(Deserialize)]
pub struct MoveRequest {
    pub root: String,
    pub from: String,
    pub to_name: String,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(browse_files).delete(delete_item))
        .route("/mkdir", post(create_dir))
        .route("/upload", post(upload_files))
        .route("/download", get(download_file))
        .route("/move", patch(rename_item))
}

async fn browse_files(
    State(state): State<AppState>,
    Query(q): Query<BrowseQuery>,
) -> Result<Json<BrowseResponse>, AppError> {
    let root_id = q.root.as_deref().unwrap_or("default");
    let root = fetch_root(&state, root_id)?;
    let (clean_path, entries) = list_directory(Path::new(&root.host_path), q.path.as_deref().unwrap_or(""))?;
    Ok(Json(BrowseResponse {
        root_id: root.id,
        path: clean_path,
        read_only: root.read_only,
        entries,
    }))
}

async fn create_dir(
    State(state): State<AppState>,
    Json(payload): Json<MkdirRequest>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let root = fetch_root(&state, &payload.root)?;
    if root.read_only {
        return Err(AppError::Forbidden("Root directory is read-only.".to_string()));
    }
    let target = resolve_new_in_root(Path::new(&root.host_path), &payload.path, &payload.name)?;
    if target.exists() {
        return Err(AppError::Conflict("A file or folder with that name already exists.".to_string()));
    }
    fs::create_dir(&target)
        .map_err(|e| AppError::Internal(format!("Failed to create folder: {e}")))?;
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "ok": true }))))
}

async fn upload_files(
    State(state): State<AppState>,
    Query(q): Query<BrowseQuery>,
    multipart: Multipart,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let root_id = q.root.as_deref().unwrap_or("default");
    let root = fetch_root(&state, root_id)?;
    if root.read_only {
        return Err(AppError::Forbidden("Root directory is read-only.".to_string()));
    }
    let uploaded: Vec<UploadedItem> = stream_multipart_upload(
        Path::new(&root.host_path),
        q.path.as_deref().unwrap_or(""),
        multipart,
        true,
        None,
    )
    .await?;
    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "uploaded": uploaded })),
    ))
}

async fn download_file(
    State(state): State<AppState>,
    Query(q): Query<BrowseQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let root_id = q.root.as_deref().unwrap_or("default");
    let root = fetch_root(&state, root_id)?;
    let target = resolve_existing_in_root(Path::new(&root.host_path), q.path.as_deref().unwrap_or(""))?;
    stream_file_download(&target, &headers).await
}

async fn rename_item(
    State(state): State<AppState>,
    Json(payload): Json<MoveRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let root = fetch_root(&state, &payload.root)?;
    if root.read_only {
        return Err(AppError::Forbidden("Root directory is read-only.".to_string()));
    }
    let root_path = Path::new(&root.host_path);
    let src = resolve_existing_in_root(root_path, &payload.from)?;
    let canon_root = fs::canonicalize(root_path)
        .map_err(|e| AppError::Internal(format!("Failed to inspect root: {e}")))?;
    if src == canon_root {
        return Err(AppError::BadRequest("Cannot rename root directory.".to_string()));
    }
    let parent_rel = Path::new(payload.from.trim())
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let dst = resolve_new_in_root(root_path, &parent_rel, &payload.to_name)?;
    if dst.exists() {
        return Err(AppError::Conflict("Destination name already exists.".to_string()));
    }
    fs::rename(&src, &dst)
        .map_err(|e| AppError::Internal(format!("Failed to rename item: {e}")))?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

async fn delete_item(
    State(state): State<AppState>,
    Query(q): Query<BrowseQuery>,
) -> Result<Json<serde_json::Value>, AppError> {
    let root_id = q.root.as_deref().unwrap_or("default");
    let root = fetch_root(&state, root_id)?;
    if root.read_only {
        return Err(AppError::Forbidden("Root directory is read-only.".to_string()));
    }
    let root_path = Path::new(&root.host_path);
    let target = resolve_existing_in_root(root_path, q.path.as_deref().unwrap_or(""))?;
    let canon_root = fs::canonicalize(root_path)
        .map_err(|e| AppError::Internal(format!("Failed to inspect root: {e}")))?;
    if target == canon_root {
        return Err(AppError::BadRequest("Cannot delete root directory itself.".to_string()));
    }
    if target.is_dir() {
        fs::remove_dir_all(&target)
            .map_err(|e| AppError::Internal(format!("Failed to delete folder: {e}")))?;
    } else {
        fs::remove_file(&target)
            .map_err(|e| AppError::Internal(format!("Failed to delete file: {e}")))?;
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}
