use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use axum::{
    body::Body,
    extract::Multipart,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::Response,
};
use serde::Serialize;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio_util::io::ReaderStream;

use crate::{
    error::AppError,
    path_guard::{join_rel, resolve_existing_in_root, resolve_new_in_root, sanitize_rel_path},
};

#[derive(Debug, Clone, Serialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_epoch: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct UploadedItem {
    pub name: String,
    pub size: u64,
}

pub fn list_directory(root_dir: &Path, rel_dir: &str) -> Result<(String, Vec<FileEntry>), AppError> {
    let clean_rel = sanitize_rel_path(rel_dir)?;
    let target = resolve_existing_in_root(root_dir, rel_dir)?;
    if !target.is_dir() {
        return Err(AppError::BadRequest("Path is not a directory.".to_string()));
    }
    let clean_str = clean_rel.to_string_lossy().replace('\\', "/");

    let mut entries = Vec::new();
    let rd = fs::read_dir(&target)
        .map_err(|e| AppError::Internal(format!("Failed to read directory: {e}")))?;

    for item in rd.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') && name == ".DS_Store" {
            continue;
        }
        let Ok(meta) = item.metadata() else {
            continue;
        };
        let modified_epoch = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        entries.push(FileEntry {
            path: join_rel(&clean_str, &name),
            name,
            is_dir: meta.is_dir(),
            size_bytes: if meta.is_dir() { 0 } else { meta.len() },
            modified_epoch,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok((clean_str, entries))
}

fn pick_unique_dest(dir: &Path, original_name: &str) -> PathBuf {
    let candidate = dir.join(original_name);
    if !candidate.exists() {
        return candidate;
    }
    let path = Path::new(original_name);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(original_name);
    let ext = path.extension().and_then(|s| s.to_str());

    for n in 1..1000 {
        let next_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({n}).{e}"),
            _ => format!("{stem} ({n})"),
        };
        let next_path = dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
    }
    dir.join(format!("{}.{}", uuid::Uuid::new_v4(), ext.unwrap_or("bin")))
}

pub async fn stream_multipart_upload(
    root_dir: &Path,
    rel_dir: &str,
    mut multipart: Multipart,
    auto_rename_on_conflict: bool,
    max_file_bytes: Option<u64>,
) -> Result<Vec<UploadedItem>, AppError> {
    let dest_dir = resolve_existing_in_root(root_dir, rel_dir)?;
    if !dest_dir.is_dir() {
        return Err(AppError::BadRequest("Upload target is not a directory.".to_string()));
    }

    let mut uploaded = Vec::new();
    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("Invalid multipart payload: {e}")))?
    {
        let raw_name = field
            .file_name()
            .map(ToString::to_string)
            .unwrap_or_else(|| "upload.bin".to_string());
        let base_name = Path::new(&raw_name)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("upload.bin")
            .to_string();

        let target = if auto_rename_on_conflict {
            let safe = resolve_new_in_root(root_dir, rel_dir, &base_name)?;
            if safe.exists() {
                pick_unique_dest(&dest_dir, &base_name)
            } else {
                safe
            }
        } else {
            resolve_new_in_root(root_dir, rel_dir, &base_name)?
        };

        let tmp_path = dest_dir.join(format!(".panerust-upload-{}.part", uuid::Uuid::new_v4()));
        let mut file = tokio::fs::File::create(&tmp_path)
            .await
            .map_err(|e| AppError::Internal(format!("Failed to create temp file: {e}")))?;

        let mut written: u64 = 0;
        let result: Result<(), AppError> = async {
            while let Some(chunk) = field
                .chunk()
                .await
                .map_err(|e| AppError::BadRequest(format!("Upload stream interrupted: {e}")))?
            {
                written = written.saturating_add(chunk.len() as u64);
                if let Some(limit) = max_file_bytes {
                    if written > limit {
                        return Err(AppError::PayloadTooLarge(format!(
                            "File exceeds maximum allowed size ({limit} bytes)."
                        )));
                    }
                }
                file.write_all(&chunk)
                    .await
                    .map_err(|e| AppError::Internal(format!("Failed writing upload chunk: {e}")))?;
            }
            file.flush()
                .await
                .map_err(|e| AppError::Internal(format!("Failed flushing upload file: {e}")))?;
            Ok(())
        }
        .await;

        if let Err(err) = result {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(err);
        }

        tokio::fs::rename(&tmp_path, &target)
            .await
            .map_err(|e| AppError::Internal(format!("Failed to finalize uploaded file: {e}")))?;

        let final_name = target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&base_name)
            .to_string();
        uploaded.push(UploadedItem {
            name: final_name,
            size: written,
        });
    }

    if uploaded.is_empty() {
        return Err(AppError::BadRequest("No file field found in upload request.".to_string()));
    }

    Ok(uploaded)
}

pub async fn stream_file_download(
    target: &Path,
    req_headers: &HeaderMap,
) -> Result<Response, AppError> {
    if !target.is_file() {
        return Err(AppError::BadRequest("Download target is not a file.".to_string()));
    }
    let meta = tokio::fs::metadata(target)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to read file metadata: {e}")))?;
    let total_len = meta.len();

    let file_name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("download.bin");
    let mime = mime_guess::from_path(target).first_or_octet_stream();

    let range_header = req_headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| parse_byte_range(s, total_len));

    let mut file = tokio::fs::File::open(target)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to open file: {e}")))?;

    let (status, start, len) = if let Some((s, e)) = range_header {
        file.seek(std::io::SeekFrom::Start(s))
            .await
            .map_err(|err| AppError::Internal(format!("Failed to seek file: {err}")))?;
        (StatusCode::PARTIAL_CONTENT, s, e - s + 1)
    } else {
        (StatusCode::OK, 0, total_len)
    };

    let limited = file.take(len);
    let stream = ReaderStream::with_capacity(limited, 64 * 1024);

    let mut resp = Response::builder().status(status);
    if let Ok(ct) = HeaderValue::from_str(mime.as_ref()) {
        resp = resp.header(header::CONTENT_TYPE, ct);
    }
    resp = resp
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, len.to_string());
    if let Ok(disp) = HeaderValue::from_str(&format!(
        "attachment; filename=\"{}\"",
        file_name.replace('"', "_")
    )) {
        resp = resp.header(header::CONTENT_DISPOSITION, disp);
    }
    if status == StatusCode::PARTIAL_CONTENT {
        let end = start + len - 1;
        resp = resp.header(
            header::CONTENT_RANGE,
            format!("bytes {start}-{end}/{total_len}"),
        );
    }

    resp.body(Body::from_stream(stream))
        .map_err(|_| AppError::Internal("Failed to build download response.".to_string()))
}

fn parse_byte_range(raw: &str, total: u64) -> Option<(u64, u64)> {
    if total == 0 {
        return None;
    }
    let spec = raw.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (s_str, e_str) = first.split_once('-')?;
    if s_str.is_empty() {
        let suffix = e_str.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }
    let start = s_str.parse::<u64>().ok()?;
    let end = if e_str.is_empty() {
        total - 1
    } else {
        e_str.parse::<u64>().ok()?.min(total - 1)
    };
    if start <= end && start < total {
        Some((start, end))
    } else {
        None
    }
}
