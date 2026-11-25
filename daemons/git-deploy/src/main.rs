use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    process::Stdio,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{delete, get, post},
};
use serde::{Deserialize, Serialize};
use tokio::{process::Command, sync::Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Project {
    id: String,
    name: String,
    repo_url: String,
    branch: String,
    work_dir: String,
    deploy_cmd: String,
    secret_token: String,
    #[serde(default)]
    poll_interval_secs: u64,
    #[serde(default)]
    last_commit: String,
    #[serde(default = "default_idle")]
    last_status: String,
    #[serde(default)]
    last_deployed_epoch: u64,
    #[serde(default)]
    last_log: String,
}

fn default_idle() -> String {
    "idle".to_string()
}

#[derive(Deserialize)]
struct CreateProjectReq {
    name: String,
    repo_url: String,
    #[serde(default = "default_branch")]
    branch: String,
    work_dir: String,
    #[serde(default = "default_deploy_cmd")]
    deploy_cmd: String,
    #[serde(default)]
    poll_interval_secs: u64,
}

fn default_branch() -> String {
    "main".to_string()
}

fn default_deploy_cmd() -> String {
    "git pull && docker compose up -d --build".to_string()
}

#[derive(Clone)]
struct AppState {
    data_file: PathBuf,
    projects: Arc<Mutex<Vec<Project>>>,
    locks: Arc<Mutex<HashMap<String, Arc<Mutex<()>>>>>,
}

impl AppState {
    fn load(data_file: PathBuf) -> Self {
        let list = fs::read_to_string(&data_file)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<Project>>(&s).ok())
            .unwrap_or_default();
        Self {
            data_file,
            projects: Arc::new(Mutex::new(list)),
            locks: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    async fn save(&self, list: &[Project]) {
        if let Some(parent) = self.data_file.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(raw) = serde_json::to_string_pretty(list) {
            let tmp = self.data_file.with_extension("json.tmp");
            if fs::write(&tmp, raw).is_ok() {
                let _ = fs::rename(&tmp, &self.data_file);
            }
        }
    }

    async fn project_lock(&self, id: &str) -> Arc<Mutex<()>> {
        let mut guard = self.locks.lock().await;
        guard
            .entry(id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("GIT_DEPLOY_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(9922);
    let data_dir = std::env::var("GIT_DEPLOY_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    let state = AppState::load(data_dir.join("projects.json"));

    let poller_state = state.clone();
    tokio::spawn(async move {
        run_git_poller(poller_state).await;
    });

    let app = Router::new()
        .route("/health", get(|| async { Json(serde_json::json!({ "ok": true })) }))
        .route("/projects", get(list_projects).post(create_project))
        .route("/projects/{id}", delete(delete_project))
        .route("/projects/{id}/deploy", post(manual_deploy))
        .route("/hook/{id}", post(webhook_deploy))
        .with_state(state);

    let addr = format!("127.0.0.1:{port}");
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("failed to bind git-deploy listener");
    eprintln!("panerust-git-deploy listening on http://{addr}");
    axum::serve(listener, app).await.expect("server error");
}

async fn list_projects(State(state): State<AppState>) -> Json<Vec<Project>> {
    Json(state.projects.lock().await.clone())
}

async fn create_project(
    State(state): State<AppState>,
    Json(req): Json<CreateProjectReq>,
) -> Result<(StatusCode, Json<Project>), (StatusCode, Json<serde_json::Value>)> {
    let name = req.name.trim().to_string();
    let work_dir = req.work_dir.trim().to_string();
    if name.is_empty() || work_dir.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "Nama dan Work Dir wajib diisi." })),
        ));
    }

    let id = slugify(&name);
    let secret_token = generate_secret_hex();
    let project = Project {
        id: id.clone(),
        name,
        repo_url: req.repo_url.trim().to_string(),
        branch: if req.branch.trim().is_empty() {
            "main".to_string()
        } else {
            req.branch.trim().to_string()
        },
        work_dir,
        deploy_cmd: if req.deploy_cmd.trim().is_empty() {
            default_deploy_cmd()
        } else {
            req.deploy_cmd.trim().to_string()
        },
        secret_token,
        poll_interval_secs: req.poll_interval_secs,
        last_commit: String::new(),
        last_status: "idle".to_string(),
        last_deployed_epoch: 0,
        last_log: String::new(),
    };

    let mut list = state.projects.lock().await;
    if list.iter().any(|p| p.id == id) {
        return Err((
            StatusCode::CONFLICT,
            Json(serde_json::json!({ "error": "Project dengan nama serupa sudah ada." })),
        ));
    }
    list.push(project.clone());
    state.save(&list).await;
    Ok((StatusCode::CREATED, Json(project)))
}

async fn delete_project(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Json<serde_json::Value> {
    let mut list = state.projects.lock().await;
    list.retain(|p| p.id != id);
    state.save(&list).await;
    Json(serde_json::json!({ "ok": true }))
}

async fn manual_deploy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let exists = state.projects.lock().await.iter().any(|p| p.id == id);
    if !exists {
        return Err((
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "Project tidak ditemukan." })),
        ));
    }
    let st = state.clone();
    let pid = id.clone();
    tokio::spawn(async move {
        execute_deploy(&st, &pid, "manual").await;
    });
    Ok(Json(serde_json::json!({ "ok": true, "id": id, "status": "running" })))
}

async fn webhook_deploy(
    State(state): State<AppState>,
    Path(id): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let secret = {
        let list = state.projects.lock().await;
        list.iter()
            .find(|p| p.id == id)
            .map(|p| p.secret_token.clone())
    };
    let Some(secret) = secret else {
        return Err((
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "Project tidak ditemukan." })),
        ));
    };

    let token_ok = headers
        .get("x-deploy-token")
        .and_then(|v| v.to_str().ok())
        .map(|t| ct_eq(t.trim().as_bytes(), secret.as_bytes()))
        .unwrap_or(false);

    let sig_ok = headers
        .get("x-hub-signature-256")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("sha256="))
        .map(|hex_sig| {
            let expected = hmac_sha256_hex(secret.as_bytes(), &body);
            ct_eq(hex_sig.to_lowercase().as_bytes(), expected.as_bytes())
        })
        .unwrap_or(false);

    if !token_ok && !sig_ok {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "Token atau signature webhook tidak valid." })),
        ));
    }

    let st = state.clone();
    let pid = id.clone();
    tokio::spawn(async move {
        execute_deploy(&st, &pid, "webhook").await;
    });
    Ok(Json(serde_json::json!({ "ok": true, "id": id, "status": "queued" })))
}

async fn execute_deploy(state: &AppState, id: &str, trigger: &str) {
    let lock = state.project_lock(id).await;
    let _guard = lock.lock().await;

    let (work_dir, deploy_cmd) = {
        let mut list = state.projects.lock().await;
        let Some(p) = list.iter_mut().find(|p| p.id == id) else {
            return;
        };
        p.last_status = "running".to_string();
        p.last_log = format!("[trigger: {trigger}] Menjalankan: {}\n", p.deploy_cmd);
        let wd = p.work_dir.clone();
        let cmd = p.deploy_cmd.clone();
        state.save(&list).await;
        (wd, cmd)
    };

    let output = Command::new("bash")
        .args(["-lc", &deploy_cmd])
        .current_dir(&work_dir)
        .stdin(Stdio::null())
        .output()
        .await;

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let (status, mut log_text) = match output {
        Ok(out) => {
            let mut text = format!("[trigger: {trigger}] $ {deploy_cmd}\n");
            text.push_str(&String::from_utf8_lossy(&out.stdout));
            if !out.stderr.is_empty() {
                text.push_str("\n--- stderr ---\n");
                text.push_str(&String::from_utf8_lossy(&out.stderr));
            }
            if out.status.success() {
                ("success".to_string(), text)
            } else {
                ("failed".to_string(), text)
            }
        }
        Err(err) => (
            "failed".to_string(),
            format!("[trigger: {trigger}] Gagal menjalankan perintah: {err}"),
        ),
    };

    if log_text.len() > 16_000 {
        log_text = log_text[log_text.len() - 16_000..].to_string();
    }

    let mut list = state.projects.lock().await;
    if let Some(p) = list.iter_mut().find(|p| p.id == id) {
        p.last_status = status;
        p.last_deployed_epoch = now;
        p.last_log = log_text;
    }
    state.save(&list).await;
}

async fn run_git_poller(state: AppState) {
    let mut last_checked: HashMap<String, u64> = HashMap::new();
    let mut interval = tokio::time::interval(Duration::from_secs(30));
    loop {
        interval.tick().await;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        let snapshot = state.projects.lock().await.clone();
        for proj in snapshot {
            if proj.poll_interval_secs == 0 || proj.repo_url.is_empty() {
                continue;
            }
            let prev_check = last_checked.get(&proj.id).copied().unwrap_or(0);
            if now.saturating_sub(prev_check) < proj.poll_interval_secs {
                continue;
            }
            last_checked.insert(proj.id.clone(), now);

            let ref_spec = format!("refs/heads/{}", proj.branch);
            let out = Command::new("git")
                .args(["ls-remote", &proj.repo_url, &ref_spec])
                .stdin(Stdio::null())
                .output()
                .await;
            let Ok(out) = out else {
                continue;
            };
            if !out.status.success() {
                continue;
            }
            let remote_sha = String::from_utf8_lossy(&out.stdout)
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_string();
            if remote_sha.is_empty() {
                continue;
            }
            if proj.last_commit.is_empty() {
                let mut list = state.projects.lock().await;
                if let Some(p) = list.iter_mut().find(|p| p.id == proj.id) {
                    p.last_commit = remote_sha;
                }
                state.save(&list).await;
            } else if proj.last_commit != remote_sha {
                {
                    let mut list = state.projects.lock().await;
                    if let Some(p) = list.iter_mut().find(|p| p.id == proj.id) {
                        p.last_commit = remote_sha;
                    }
                    state.save(&list).await;
                }
                execute_deploy(&state, &proj.id, "git-poll").await;
            }
        }
    }
}

fn slugify(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "project".to_string()
    } else {
        trimmed.chars().take(32).collect()
    }
}

fn generate_secret_hex() -> String {
    let mut buf = [0u8; 16];
    if let Ok(bytes) = fs::read("/dev/urandom") {
        for (i, b) in bytes.into_iter().take(16).enumerate() {
            buf[i] = b;
        }
    } else {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        buf.copy_from_slice(&nanos.to_le_bytes());
    }
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

// Pure-Rust SHA-256 + HMAC-SHA256 (zero external crypto crates)
fn sha256(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn hmac_sha256_hex(key: &[u8], msg: &[u8]) -> String {
    let mut k_block = [0u8; 64];
    if key.len() > 64 {
        let hashed = sha256(key);
        k_block[..32].copy_from_slice(&hashed);
    } else {
        k_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for i in 0..64 {
        ipad[i] ^= k_block[i];
        opad[i] ^= k_block[i];
    }
    let mut inner = Vec::with_capacity(64 + msg.len());
    inner.extend_from_slice(&ipad);
    inner.extend_from_slice(msg);
    let inner_hash = sha256(&inner);

    let mut outer = Vec::with_capacity(64 + 32);
    outer.extend_from_slice(&opad);
    outer.extend_from_slice(&inner_hash);
    sha256(&outer).iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_sha256_matches_rfc4231_vector() {
        let mac = hmac_sha256_hex(b"key", b"The quick brown fox jumps over the lazy dog");
        assert_eq!(
            mac,
            "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
        );
    }
}
