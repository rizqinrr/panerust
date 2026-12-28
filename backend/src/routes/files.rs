use std::{
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Multipart, Query, Request, State},
    http::{HeaderValue, header},
    response::Response,
    routing::{delete, get, patch, post},
};
use serde::Deserialize;
use tokio::io::AsyncWriteExt;
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::{
    auth::RequireAuth,
    error::AppError,
    files::{FileListResponse, TEMP_UPLOAD_PREFIX},
    state::AppState,
};

static UPLOAD_SEQ: AtomicU64 = AtomicU64::new(1);
const DISK_CHECK_INTERVAL_BYTES: u64 = 4 * 1024 * 1024; // Re-check free disk every 4 MiB

#[derive(Deserialize)]
struct PathQuery {
    #[serde(default)]
    path: String,
}

#[derive(Deserialize)]
struct UploadQuery {
    #[serde(default)]
    path: String,
    #[serde(default)]
    overwrite: bool,
}

#[derive(Deserialize)]
struct MkdirRequest {
    #[serde(default)]
    path: String,
    name: String,
}

#[derive(Deserialize)]
struct RenameRequest {
    path: String,
    new_name: String,
}

/// Automatically deletes partial temp upload file if dropped before `keep()` is called.
struct TempFileGuard {
    path: Option<PathBuf>,
}

impl TempFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    fn defuse(&mut self) {
        self.path = None;
    }
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        if let Some(p) = self.path.take() {
            let _ = std::fs::remove_file(p);
        }
    }
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/list", get(list_files))
        .route("/mkdir", post(create_dir))
        .route(
            "/upload",
            post(upload_file).layer(DefaultBodyLimit::disable()),
        )
        .route("/download", get(download_file))
        .route("/rename", patch(rename_entry))
        .route("/", delete(delete_entry))
}

async fn list_files(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
) -> Result<Json<FileListResponse>, AppError> {
    let list = state.files.list_dir(&query.path)?;
    Ok(Json(list))
}

async fn create_dir(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<MkdirRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let created = state.files.mkdir(&payload.path, &payload.name)?;
    Ok(Json(serde_json::json!({ "ok": true, "path": created })))
}

async fn upload_file(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Query(query): Query<UploadQuery>,
    mut multipart: Multipart,
) -> Result<Json<serde_json::Value>, AppError> {
    state.files.ensure_disk_space()?;

    let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("Multipart upload gagal dibaca: {e}")))?
    else {
        return Err(AppError::BadRequest("Tidak ada file dalam permintaan upload.".to_string()));
    };

    let raw_name = field
        .file_name()
        .ok_or_else(|| AppError::BadRequest("Nama file tidak ditemukan.".to_string()))?
        .to_string();

    let target_path = state.files.resolve_new_entry(&query.path, &raw_name)?;
    if target_path.exists() && !query.overwrite {
        return Err(AppError::Conflict(format!(
            "File '{raw_name}' sudah ada. Konfirmasi jika ingin menimpa file lama."
        )));
    }

    let parent_dir = target_path
        .parent()
        .ok_or_else(|| AppError::Internal("Parent upload tidak valid.".to_string()))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = UPLOAD_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_path = parent_dir.join(format!("{TEMP_UPLOAD_PREFIX}{stamp}-{seq}"));
    let mut guard = TempFileGuard::new(temp_path.clone());

    let mut file = tokio::fs::File::create(&temp_path)
        .await
        .map_err(|e| AppError::Internal(format!("Gagal membuat file sementara: {e}")))?;

    let mut total_written: u64 = 0;
    let mut since_disk_check: u64 = 0;

    while let Some(chunk) = field
        .chunk()
        .await
        .map_err(|e| AppError::BadRequest(format!("Koneksi upload terputus: {e}")))?
    {
        file.write_all(&chunk)
            .await
            .map_err(|e| AppError::Internal(format!("Gagal menulis chunk ke disk: {e}")))?;
        let n = chunk.len() as u64;
        total_written += n;
        since_disk_check += n;
        if since_disk_check >= DISK_CHECK_INTERVAL_BYTES {
            since_disk_check = 0;
            state.files.ensure_disk_space()?;
        }
    }

    file.flush()
        .await
        .map_err(|e| AppError::Internal(format!("Gagal flush file ke disk: {e}")))?;
    drop(file);

    tokio::fs::rename(&temp_path, &target_path)
        .await
        .map_err(|e| AppError::Internal(format!("Gagal menyimpan file akhir: {e}")))?;
    guard.defuse();

    Ok(Json(serde_json::json!({
        "ok": true,
        "name": raw_name,
        "size_bytes": total_written
    })))
}

async fn download_file(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
    req: Request<Body>,
) -> Result<Response, AppError> {
    let safe_path = state.files.resolve_existing(&query.path)?;
    if !safe_path.is_file() {
        return Err(AppError::BadRequest(
            "Target download harus berupa file.".to_string(),
        ));
    }

    let file_name = safe_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("download")
        .replace('"', "_");

    let mut response = ServeFile::new(&safe_path)
        .oneshot(req)
        .await
        .map_err(|e| AppError::Internal(format!("Gagal menyajikan file: {e}")))?
        .map(Body::new);

    if let Ok(val) = HeaderValue::from_str(&format!("attachment; filename=\"{file_name}\"")) {
        response
            .headers_mut()
            .insert(header::CONTENT_DISPOSITION, val);
    }

    Ok(response)
}

async fn rename_entry(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<RenameRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let new_path = state.files.rename(&payload.path, &payload.new_name)?;
    Ok(Json(serde_json::json!({ "ok": true, "path": new_path })))
}

async fn delete_entry(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
) -> Result<Json<serde_json::Value>, AppError> {
    state.files.delete(&query.path)?;
    Ok(Json(serde_json::json!({ "ok": true })))
}
