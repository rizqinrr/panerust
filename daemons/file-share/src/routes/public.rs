use std::{
    fs,
    path::{Path, PathBuf},
};

use argon2::{
    Argon2,
    password_hash::{PasswordVerifier, phc::PasswordHash},
};
use axum::{
    Json, Router,
    extract::{Multipart, Path as AxumPath, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::{delete, get, post},
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

use crate::{
    db::now_iso8601,
    error::AppError,
    io_util::{FileEntry, list_directory, stream_file_download, stream_multipart_upload},
    main_state::AppState,
    path_guard::resolve_existing_in_root,
};

#[derive(Clone)]
struct ShareContext {
    token: String,
    host_root: PathBuf,
    rel_path: String,
    is_dir: bool,
    kind: String,
    allow_delete: bool,
    read_only_root: bool,
    password_hash: Option<String>,
    max_file_bytes: Option<u64>,
    expires_at: Option<String>,
}

#[derive(Deserialize)]
pub struct PublicPathQuery {
    pub path: Option<String>,
}

#[derive(Deserialize)]
pub struct VerifyRequest {
    pub password: String,
}

#[derive(Serialize)]
pub struct PublicShareResponse {
    pub token: String,
    pub name: String,
    pub kind: String,
    pub is_dir: bool,
    pub allow_delete: bool,
    pub has_password: bool,
    pub unlocked: bool,
    pub max_file_bytes: Option<u64>,
    pub expires_at: Option<String>,
    pub path: String,
    pub entries: Vec<FileEntry>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/shares/{token}", get(get_share_info))
        .route("/shares/{token}/verify", post(verify_share_password))
        .route("/shares/{token}/download", get(download_public_file))
        .route("/shares/{token}/upload", post(upload_public_file))
        .route("/shares/{token}/files", delete(delete_public_file))
        .route("/view/{token}", get(serve_public_view))
}

fn load_active_share(state: &AppState, token: &str) -> Result<ShareContext, AppError> {
    let ctx = state.db.with_conn(|conn| {
        conn.query_row(
            "SELECT s.token, r.host_path, s.rel_path, s.is_dir, s.kind, s.allow_delete, r.read_only, s.password_hash, s.max_file_bytes, s.expires_at
             FROM shares s
             JOIN roots r ON r.id = s.root_id
             WHERE s.token = ?1",
            params![token],
            |row| {
                Ok(ShareContext {
                    token: row.get(0)?,
                    host_root: PathBuf::from(row.get::<_, String>(1)?),
                    rel_path: row.get(2)?,
                    is_dir: row.get::<_, i64>(3)? != 0,
                    kind: row.get(4)?,
                    allow_delete: row.get::<_, i64>(5)? != 0,
                    read_only_root: row.get::<_, i64>(6)? != 0,
                    password_hash: row.get(7)?,
                    max_file_bytes: row.get::<_, Option<i64>>(8)?.map(|v| v.max(0) as u64),
                    expires_at: row.get(9)?,
                })
            },
        )
        .map_err(|_| AppError::NotFound("Share link not found or revoked.".to_string()))
    })?;

    if let Some(ref exp_str) = ctx.expires_at {
        if let Ok(exp) = OffsetDateTime::parse(exp_str, &Rfc3339) {
            if OffsetDateTime::now_utc() > exp {
                return Err(AppError::NotFound("Share link has expired.".to_string()));
            }
        }
    }

    Ok(ctx)
}

fn parse_device_summary(ua: &str) -> String {
    let l = ua.to_ascii_lowercase();
    if l.is_empty() {
        return "Unknown".to_string();
    }
    if l.contains("curl/") {
        return "cURL CLI".to_string();
    }
    if l.contains("wget/") {
        return "Wget CLI".to_string();
    }
    let os = if l.contains("iphone") {
        "iPhone"
    } else if l.contains("ipad") {
        "iPad"
    } else if l.contains("android") {
        "Android"
    } else if l.contains("windows") {
        "Windows"
    } else if l.contains("macintosh") || l.contains("mac os x") {
        "macOS"
    } else if l.contains("linux") {
        "Linux"
    } else {
        "Other OS"
    };
    let browser = if l.contains("edg/") {
        "Edge"
    } else if l.contains("opr/") || l.contains("opera") {
        "Opera"
    } else if l.contains("firefox/") {
        "Firefox"
    } else if l.contains("chrome/") || l.contains("crios/") {
        "Chrome"
    } else if l.contains("safari/") {
        "Safari"
    } else {
        "Browser"
    };
    format!("{browser} · {os}")
}

fn record_share_event(
    state: &AppState,
    token: &str,
    action: &str,
    file_path: &str,
    headers: &HeaderMap,
) {
    let client_ip = headers
        .get("x-panerust-client-ip")
        .or_else(|| headers.get("x-real-ip"))
        .or_else(|| headers.get("x-forwarded-for"))
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    let user_agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .chars()
        .take(300)
        .collect::<String>();
    let device_summary = parse_device_summary(&user_agent);
    let accept_language = headers
        .get(header::ACCEPT_LANGUAGE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .split(',')
        .next()
        .unwrap_or("")
        .trim()
        .chars()
        .take(40)
        .collect::<String>();
    let referer = headers
        .get(header::REFERER)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .chars()
        .take(300)
        .collect::<String>();

    let now = now_iso8601();
    let _ = state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO share_events (token, action, file_path, client_ip, device_summary, user_agent, accept_language, referer, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                token,
                action,
                file_path,
                client_ip,
                device_summary,
                user_agent,
                accept_language,
                referer,
                now
            ],
        )
        .map_err(|e| AppError::Internal(format!("Event log failed: {e}")))
    });
}

fn share_cookie_name(token: &str) -> String {
    let prefix: String = token.chars().take(10).collect();
    format!("share_auth_{prefix}")
}

fn share_cookie_token(secret: &str, token: &str, pw_hash: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(secret.as_bytes());
    hasher.update(b":");
    hasher.update(token.as_bytes());
    hasher.update(b":");
    hasher.update(pw_hash.as_bytes());
    let digest = hasher.finalize();
    digest.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

fn is_share_unlocked(state: &AppState, ctx: &ShareContext, headers: &HeaderMap) -> bool {
    let Some(ref pw_hash) = ctx.password_hash else {
        return true;
    };
    let cookie_name = share_cookie_name(&ctx.token);
    let expected = share_cookie_token(&state.share_secret, &ctx.token, pw_hash);
    let Some(raw) = headers.get(header::COOKIE).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    raw.split(';').map(str::trim).any(|kv| {
        kv.strip_prefix(&format!("{cookie_name}="))
            .map(|val| val == expected)
            .unwrap_or(false)
    })
}

fn share_scope_root(ctx: &ShareContext) -> Result<PathBuf, AppError> {
    resolve_existing_in_root(&ctx.host_root, &ctx.rel_path)
}

fn share_display_name(ctx: &ShareContext) -> String {
    let trimmed = ctx.rel_path.trim_matches('/');
    if trimmed.is_empty() {
        "Shared Folder".to_string()
    } else {
        Path::new(trimmed)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(trimmed)
            .to_string()
    }
}

async fn get_share_info(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    Query(q): Query<PublicPathQuery>,
    headers: HeaderMap,
) -> Result<Json<PublicShareResponse>, AppError> {
    let ctx = load_active_share(&state, &token)?;
    let unlocked = is_share_unlocked(&state, &ctx, &headers);
    let name = share_display_name(&ctx);
    let req_path = q.path.as_deref().unwrap_or("");

    if req_path.is_empty() {
        record_share_event(&state, &ctx.token, "view", "", &headers);
        let _ = state.db.with_conn(|conn| {
            conn.execute(
                "UPDATE shares SET view_count = view_count + 1 WHERE token = ?1",
                params![ctx.token],
            )
            .map_err(|e| AppError::Internal(format!("Counter update failed: {e}")))
        });
    }

    let (clean_path, entries) = if unlocked && ctx.is_dir && ctx.kind != "drop" {
        let scope_root = share_scope_root(&ctx)?;
        list_directory(&scope_root, req_path)?
    } else {
        (String::new(), Vec::new())
    };

    Ok(Json(PublicShareResponse {
        token: ctx.token,
        name,
        kind: ctx.kind,
        is_dir: ctx.is_dir,
        allow_delete: ctx.allow_delete && !ctx.read_only_root,
        has_password: ctx.password_hash.is_some(),
        unlocked,
        max_file_bytes: ctx.max_file_bytes,
        expires_at: ctx.expires_at,
        path: clean_path,
        entries,
    }))
}

async fn verify_share_password(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    headers: HeaderMap,
    Json(payload): Json<VerifyRequest>,
) -> Result<Response, AppError> {
    let ctx = load_active_share(&state, &token)?;
    let Some(ref pw_hash) = ctx.password_hash else {
        return Ok(Json(serde_json::json!({ "ok": true })).into_response());
    };
    let parsed = PasswordHash::new(pw_hash)
        .map_err(|_| AppError::Internal("Stored share password hash is invalid.".to_string()))?;
    if Argon2::default()
        .verify_password(payload.password.as_bytes(), &parsed)
        .is_err()
    {
        record_share_event(&state, &ctx.token, "unlock_failed", "", &headers);
        return Err(AppError::Unauthorized("Incorrect share password.".to_string()));
    }

    record_share_event(&state, &ctx.token, "unlock", "", &headers);
    let cookie_name = share_cookie_name(&ctx.token);
    let cookie_val = share_cookie_token(&state.share_secret, &ctx.token, pw_hash);
    let cookie = format!("{cookie_name}={cookie_val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200");

    let mut resp = Json(serde_json::json!({ "ok": true })).into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().insert(header::SET_COOKIE, hv);
    }
    Ok(resp)
}

async fn download_public_file(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    Query(q): Query<PublicPathQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let ctx = load_active_share(&state, &token)?;
    if ctx.kind == "drop" {
        return Err(AppError::Forbidden(
            "Blind drop links do not allow downloading files.".to_string(),
        ));
    }
    if !is_share_unlocked(&state, &ctx, &headers) {
        return Err(AppError::Unauthorized("Share password required.".to_string()));
    }

    let req_path = q.path.as_deref().unwrap_or("");
    let target = if ctx.is_dir {
        let scope_root = share_scope_root(&ctx)?;
        resolve_existing_in_root(&scope_root, req_path)?
    } else {
        share_scope_root(&ctx)?
    };

    let resp = stream_file_download(&target, &headers).await?;
    let logged_name = if req_path.is_empty() {
        share_display_name(&ctx)
    } else {
        req_path.to_string()
    };
    record_share_event(&state, &ctx.token, "download", &logged_name, &headers);
    let _ = state.db.with_conn(|conn| {
        conn.execute(
            "UPDATE shares SET download_count = download_count + 1 WHERE token = ?1",
            params![ctx.token],
        )
        .map_err(|e| AppError::Internal(format!("Counter update failed: {e}")))
    });
    Ok(resp)
}

async fn upload_public_file(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    Query(q): Query<PublicPathQuery>,
    headers: HeaderMap,
    multipart: Multipart,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let ctx = load_active_share(&state, &token)?;
    if ctx.kind == "download" || !ctx.is_dir || ctx.read_only_root {
        return Err(AppError::Forbidden(
            "This share link is read-only (download only).".to_string(),
        ));
    }
    if !is_share_unlocked(&state, &ctx, &headers) {
        return Err(AppError::Unauthorized("Share password required.".to_string()));
    }

    let scope_root = share_scope_root(&ctx)?;
    let rel_sub = if ctx.kind == "drop" {
        ""
    } else {
        q.path.as_deref().unwrap_or("")
    };

    let uploaded = stream_multipart_upload(
        &scope_root,
        rel_sub,
        multipart,
        true,
        ctx.max_file_bytes,
    )
    .await?;

    let names = uploaded
        .iter()
        .map(|u| u.name.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    record_share_event(&state, &ctx.token, "upload", &names, &headers);

    let added = uploaded.len() as i64;
    let _ = state.db.with_conn(|conn| {
        conn.execute(
            "UPDATE shares SET upload_count = upload_count + ?2 WHERE token = ?1",
            params![ctx.token, added],
        )
        .map_err(|e| AppError::Internal(format!("Counter update failed: {e}")))
    });

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "uploaded": uploaded })),
    ))
}

async fn delete_public_file(
    State(state): State<AppState>,
    AxumPath(token): AxumPath<String>,
    Query(q): Query<PublicPathQuery>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let ctx = load_active_share(&state, &token)?;
    if !ctx.allow_delete || ctx.kind == "download" || !ctx.is_dir || ctx.read_only_root {
        return Err(AppError::Forbidden(
            "Deleting files is not allowed on this share link.".to_string(),
        ));
    }
    if !is_share_unlocked(&state, &ctx, &headers) {
        return Err(AppError::Unauthorized("Share password required.".to_string()));
    }
    let rel = q.path.as_deref().unwrap_or("").trim();
    if rel.is_empty() {
        return Err(AppError::BadRequest("File path is required.".to_string()));
    }
    let scope_root = share_scope_root(&ctx)?;
    let target = resolve_existing_in_root(&scope_root, rel)?;
    if target == scope_root {
        return Err(AppError::BadRequest("Cannot delete the shared root folder.".to_string()));
    }
    if target.is_dir() {
        fs::remove_dir_all(&target)
            .map_err(|e| AppError::Internal(format!("Failed to delete folder: {e}")))?;
    } else {
        fs::remove_file(&target)
            .map_err(|e| AppError::Internal(format!("Failed to delete file: {e}")))?;
    }
    record_share_event(&state, &ctx.token, "delete", rel, &headers);
    Ok(Json(serde_json::json!({ "ok": true })))
}

async fn serve_public_view(AxumPath(token): AxumPath<String>) -> Html<String> {
    let safe_token = token
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>();
    let html = PUBLIC_VIEW_HTML.replace("__TOKEN__", &safe_token);
    Html(html)
}

const PUBLIC_VIEW_HTML: &str = r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PaneRust File Share</title>
  <style>
    :root { --bg:#F6F7F4; --surface:#FFFFFF; --subtle:#EEF1EB; --border:#C8D0C4; --ink:#182019; --muted:#4B574C; --sage:#3D6348; --sage-soft:#E4EDE6; --rust:#A8431E; --rust-soft:#FBECE6; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); font-size: 14px; }
    .wrap { max-width: 780px; margin: 32px auto; padding: 0 16px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 4px; padding: 20px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    h1 { font-size: 18px; margin: 0; }
    .badge { font-family: ui-monospace, monospace; font-size: 11px; padding: 2px 8px; border-radius: 2px; border: 1px solid #B7CEBC; background: var(--sage-soft); color: #254830; }
    .muted { color: var(--muted); font-size: 12px; }
    .btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 2px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid #243F2C; background: var(--sage); color: #fff; text-decoration: none; }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-sec { background: var(--surface); color: var(--ink); border-color: var(--border); }
    .btn-del { background: var(--rust-soft); color: var(--rust); border-color: #E6B8A8; }
    input[type=password] { width: 100%; padding: 9px 12px; border: 1px solid #6F7F6B; border-radius: 2px; font-size: 14px; }
    .dropzone { border: 2px dashed var(--border); border-radius: 4px; padding: 24px; text-align: center; background: var(--bg); margin-top: 14px; cursor: pointer; }
    .dropzone.drag { border-color: var(--sage); background: var(--sage-soft); }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 13px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--border); }
    th { background: var(--subtle); font-size: 12px; color: var(--muted); }
    .actions { display: flex; justify-content: flex-end; gap: 6px; }
    .err { background: var(--rust-soft); color: var(--rust); border: 1px solid #E6B8A8; padding: 10px 12px; border-radius: 2px; font-size: 13px; margin-top: 12px; }
    .ok { background: var(--sage-soft); color: #254830; border: 1px solid #B7CEBC; padding: 10px 12px; border-radius: 2px; font-size: 13px; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card" id="app">Loading shared link...</div>
  </div>
  <script>
    const TOKEN = "__TOKEN__";
    const API = "/api/plugins/file-share/public/shares/" + encodeURIComponent(TOKEN);
    let currentPath = "";
    let statusMsg = null;

    function fmtBytes(b) {
      if (!b) return "0 B";
      const u = ["B","KiB","MiB","GiB"];
      const i = Math.min(Math.floor(Math.log(b)/Math.log(1024)), u.length-1);
      return (i === 0 ? b : (b / 1024**i).toFixed(1)) + " " + u[i];
    }

    async function load(path = currentPath) {
      currentPath = path;
      const res = await fetch(API + "?path=" + encodeURIComponent(path), { credentials: "same-origin" });
      const data = await res.json();
      const el = document.getElementById("app");
      if (!res.ok) {
        el.innerHTML = `<h1>Link Unavailable</h1><p class="err">${data.error || "Invalid or expired link."}</p>`;
        return;
      }

      const header = `<div class="row"><div><h1>${data.name}</h1><p class="muted" style="margin:4px 0 0">Shared via PaneRust File Share</p></div><span class="badge">${data.kind.toUpperCase()}</span></div>`;

      if (data.has_password && !data.unlocked) {
        el.innerHTML = `${header}
          <form id="pw-form" style="margin-top:16px">
            <label class="muted" style="display:block;margin-bottom:6px">Password required to access this link:</label>
            <div class="row"><input id="pw-input" type="password" placeholder="Enter password" required style="flex:1" /><button class="btn" type="submit">Unlock</button></div>
            ${statusMsg ? `<p class="err">${statusMsg}</p>` : ""}
          </form>`;
        document.getElementById("pw-form").onsubmit = async (e) => {
          e.preventDefault();
          statusMsg = null;
          const pw = document.getElementById("pw-input").value;
          const vr = await fetch(API + "/verify", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ password: pw }), credentials:"same-origin" });
          if (!vr.ok) {
            const d = await vr.json().catch(() => ({}));
            statusMsg = d.error || "Incorrect password.";
          }
          load(currentPath);
        };
        return;
      }

      let body = "";
      if (data.kind === "drop" || data.kind === "collab") {
        body += `<div class="dropzone" id="dz">
          <p style="margin:0;font-weight:600">Drop files here or click to upload</p>
          <p class="muted" style="margin:4px 0 0">${data.kind === "drop" ? "Blind drop: existing files in this folder stay private." : "Upload files into this shared folder."}</p>
          <input id="fi" type="file" multiple style="display:none" />
        </div>`;
      }

      if (data.kind === "download" && !data.is_dir) {
        body += `<div style="margin-top:18px"><a class="btn" href="${API}/download" target="_blank" rel="noopener">Download File</a></div>`;
      }

      if (data.is_dir && data.kind !== "drop") {
        const upBtn = currentPath ? `<button class="btn btn-sec" id="up-btn" style="padding:5px 10px;font-size:12px">.. Parent Folder</button>` : "";
        const rows = (data.entries || []).map((f) => {
          const dlAct = f.is_dir
            ? `<button class="btn btn-sec dir-btn" data-p="${f.path}" style="padding:4px 10px;font-size:12px">Open</button>`
            : `<a class="btn" href="${API}/download?path=${encodeURIComponent(f.path)}" target="_blank" rel="noopener" style="padding:4px 10px;font-size:12px">Download</a>`;
          const delAct = data.allow_delete
            ? `<button class="btn btn-del del-btn" data-p="${f.path}" data-n="${f.name}" style="padding:4px 10px;font-size:12px">Delete</button>`
            : "";
          return `<tr><td>${f.is_dir ? "[DIR] " : ""}${f.name}</td><td>${f.is_dir ? "-" : fmtBytes(f.size_bytes)}</td><td><div class="actions">${dlAct}${delAct}</div></td></tr>`;
        }).join("");
        body += `<div class="row" style="margin-top:16px"><span class="muted">/${currentPath}</span>${upBtn}</div>
          <table><thead><tr><th>Name</th><th>Size</th><th style="text-align:right">Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3" class="muted">Folder is empty.</td></tr>'}</tbody></table>`;
      }

      el.innerHTML = `${header}${statusMsg ? `<p class="${statusMsg.startsWith("ERR:") ? "err" : "ok"}">${statusMsg.replace("ERR:", "")}</p>` : ""}${body}`;

      const dz = document.getElementById("dz");
      const fi = document.getElementById("fi");
      if (dz && fi) {
        dz.onclick = () => fi.click();
        dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("drag"); };
        dz.ondragleave = () => dz.classList.remove("drag");
        dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("drag"); uploadFiles(e.dataTransfer.files); };
        fi.onchange = () => uploadFiles(fi.files);
      }
      const up = document.getElementById("up-btn");
      if (up) {
        up.onclick = () => {
          const parts = currentPath.split("/").filter(Boolean);
          parts.pop();
          load(parts.join("/"));
        };
      }
      document.querySelectorAll(".dir-btn").forEach((b) => {
        b.onclick = () => load(b.getAttribute("data-p") || "");
      });
      document.querySelectorAll(".del-btn").forEach((b) => {
        b.onclick = async () => {
          const p = b.getAttribute("data-p") || "";
          const n = b.getAttribute("data-n") || p;
          if (!confirm(`Delete "${n}"?`)) return;
          const dr = await fetch(API + "/files?path=" + encodeURIComponent(p), { method: "DELETE", credentials: "same-origin" });
          const dj = await dr.json().catch(() => ({}));
          statusMsg = dr.ok ? `Deleted "${n}".` : "ERR:" + (dj.error || "Delete failed.");
          load(currentPath);
        };
      });
    }

    async function uploadFiles(fileList) {
      if (!fileList || !fileList.length) return;
      const form = new FormData();
      for (const f of fileList) form.append("file", f, f.name);
      statusMsg = "Uploading...";
      load(currentPath);
      const res = await fetch(API + "/upload?path=" + encodeURIComponent(currentPath), {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const d = await res.json().catch(() => ({}));
      statusMsg = res.ok
        ? `Uploaded ${(d.uploaded || []).length} file(s).`
        : "ERR:" + (d.error || "Upload failed.");
      load(currentPath);
    }

    load("");
  </script>
</body>
</html>"#;
