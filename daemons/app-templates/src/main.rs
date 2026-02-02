mod catalog;
mod ports;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    net::SocketAddr,
    path::{Path as FsPath, PathBuf},
    process::Stdio,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::Mutex,
};

#[derive(Clone)]
struct AppState {
    data_dir: PathBuf,
    op_lock: Arc<Mutex<()>>,
    jobs: Arc<Mutex<HashMap<String, DeployJob>>>,
}

#[derive(Debug, Clone, Serialize)]
struct DeployJob {
    id: String,
    slug: String,
    status: String,
    lines: Vec<String>,
    error: Option<String>,
    instance: Option<InstanceView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct InstanceMeta {
    id: String,
    template_id: String,
    template_name: String,
    category: String,
    image: String,
    tag: String,
    host_port: u16,
    container_port: u16,
    workspace_dir: Option<String>,
    connection_hint: String,
    env: HashMap<String, String>,
    created_at: u64,
}

#[derive(Debug, Clone, Serialize)]
struct InstanceView {
    #[serde(flatten)]
    meta: InstanceMeta,
    status: String,
    stack_dir: String,
}

#[derive(Debug, Deserialize)]
struct PortCheckQuery {
    port: u16,
}

#[derive(Debug, Serialize)]
struct PortCheckResponse {
    requested: u16,
    available: bool,
    suggested: u16,
}

#[derive(Debug, Deserialize)]
struct PreviewRequest {
    template_id: String,
    name: String,
    tag: Option<String>,
    host_port: Option<u16>,
    env: Option<HashMap<String, String>>,
}

#[derive(Debug, Serialize)]
struct PreviewResponse {
    slug: String,
    yaml: String,
    host_port: u16,
}

#[derive(Debug, Deserialize)]
struct CreateInstanceRequest {
    template_id: String,
    name: String,
    tag: Option<String>,
    host_port: Option<u16>,
    env: Option<HashMap<String, String>>,
}

#[derive(Debug, Deserialize)]
struct DeleteQuery {
    #[serde(default)]
    remove_volumes: bool,
}

#[derive(Debug, Deserialize)]
struct LogsQuery {
    #[serde(default = "default_tail")]
    tail: u16,
    since: Option<String>,
}

fn default_tail() -> u16 {
    120
}

fn api_err(status: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<serde_json::Value>) {
    (status, Json(serde_json::json!({ "error": msg.into() })))
}

fn resolve_data_dir() -> PathBuf {
    for var in ["APP_TEMPLATES_DATA_DIR", "PANERUST_DATA_DIR", "PANERUST_PLUGIN_DIR"] {
        if let Ok(val) = std::env::var(var)
            && !val.trim().is_empty()
        {
            return PathBuf::from(val);
        }
    }
    PathBuf::from("./data")
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn sanitize_slug(raw: &str) -> Option<String> {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if (ch == '-' || ch == '_' || ch == ' ') && !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() || trimmed.len() > 48 {
        None
    } else {
        Some(trimmed)
    }
}

fn generate_secret(len: usize) -> String {
    const CHARSET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let mut buf = vec![0u8; len];
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        use std::io::Read;
        if f.read_exact(&mut buf).is_ok() {
            return buf
                .into_iter()
                .map(|b| CHARSET[(b as usize) % CHARSET.len()] as char)
                .collect();
        }
    }
    let seed = now_unix();
    (0..len)
        .map(|i| {
            let idx = ((seed.wrapping_mul(6364136223846793005).wrapping_add(i as u64)) >> 16)
                as usize
                % CHARSET.len();
            CHARSET[idx] as char
        })
        .collect()
}

fn stacks_root(data_dir: &FsPath) -> PathBuf {
    data_dir.join("stacks")
}

fn validate_instance_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 48
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn build_env_map(
    tpl: &catalog::AppTemplate,
    provided: Option<HashMap<String, String>>,
) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let incoming = provided.unwrap_or_default();
    for field in tpl.env_fields {
        let val = incoming
            .get(field.key)
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                if field.secret {
                    generate_secret(20)
                } else {
                    field.default_value.to_string()
                }
            });
        out.insert(field.key.to_string(), val);
    }
    out
}

fn format_env_file(env: &HashMap<String, String>) -> String {
    let mut keys: Vec<&String> = env.keys().collect();
    keys.sort();
    let mut content = String::new();
    for k in keys {
        let v = &env[k];
        let safe_v = v.replace('\n', "").replace('\r', "");
        content.push_str(&format!("{k}={safe_v}\n"));
    }
    content
}

async fn write_restricted_file(path: &FsPath, content: &str) -> Result<(), String> {
    tokio::fs::write(path, content)
        .await
        .map_err(|e| format!("Failed writing {}: {e}", path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = std::fs::Permissions::from_mode(0o600);
        let _ = tokio::fs::set_permissions(path, perms).await;
    }
    Ok(())
}

async fn run_compose(stack_dir: &FsPath, slug: &str, args: &[&str]) -> Result<String, String> {
    let project = format!("panerust-app-{slug}");
    let out = Command::new("docker")
        .arg("compose")
        .arg("-p")
        .arg(&project)
        .args(args)
        .current_dir(stack_dir)
        .output()
        .await
        .map_err(|e| format!("Failed to invoke docker compose: {e}"))?;

    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    let combined = format!("{stdout}{stderr}").trim().to_string();

    if out.status.success() {
        Ok(combined)
    } else {
        Err(if combined.is_empty() {
            format!("docker compose exited with {}", out.status)
        } else {
            combined
        })
    }
}

async fn detect_stack_status(slug: &str) -> String {
    let filter = format!("label=com.docker.compose.project=panerust-app-{slug}");
    if let Ok(out) = Command::new("docker")
        .args(["ps", "-a", "--filter", &filter, "--format", "{{.State}}"])
        .output()
        .await
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        let states: Vec<&str> = text.lines().map(str::trim).filter(|s| !s.is_empty()).collect();
        if states.is_empty() {
            return "stopped".to_string();
        }
        if states.iter().all(|s| *s == "running") {
            return "running".to_string();
        }
        if states.iter().any(|s| *s == "running") {
            return "partial".to_string();
        }
        return states[0].to_string();
    }
    "unknown".to_string()
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({ "ok": true, "service": "panerust-app-templates" }))
}

async fn list_templates() -> impl IntoResponse {
    let used = ports::collect_used_ports().await;
    let templates: Vec<serde_json::Value> = catalog::all_templates()
        .iter()
        .map(|t| {
            let suggested_port = ports::suggest_free_port(t.default_port, &used);
            serde_json::json!({
                "id": t.id,
                "name": t.name,
                "category": t.category,
                "summary": t.summary,
                "image": t.image,
                "default_tag": t.default_tag,
                "tag_options": t.tag_options,
                "default_port": t.default_port,
                "suggested_port": suggested_port,
                "default_port_available": !used.contains(&t.default_port),
                "container_port": t.container_port,
                "has_workspace": t.has_workspace,
                "workspace_mount_hint": t.workspace_mount_hint,
                "connection_hint": t.connection_hint,
                "repo_url": catalog::repo_url_for(t.id),
                "env_fields": t.env_fields,
            })
        })
        .collect();
    Json(templates)
}

async fn check_port(Query(q): Query<PortCheckQuery>) -> impl IntoResponse {
    let used = ports::collect_used_ports().await;
    let available = q.port >= 1 && !used.contains(&q.port);
    let suggested = ports::suggest_free_port(q.port, &used);
    Json(PortCheckResponse {
        requested: q.port,
        available,
        suggested,
    })
}

async fn preview_instance(
    Json(req): Json<PreviewRequest>,
) -> Result<Json<PreviewResponse>, (StatusCode, Json<serde_json::Value>)> {
    let Some(tpl) = catalog::find_template(&req.template_id) else {
        return Err(api_err(StatusCode::NOT_FOUND, "Unknown template_id"));
    };
    let slug = sanitize_slug(&req.name).unwrap_or_else(|| tpl.id.to_string());
    let tag = req
        .tag
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(tpl.default_tag);
    let host_port = req.host_port.unwrap_or(tpl.default_port);
    let env = build_env_map(tpl, req.env);
    let yaml = catalog::render_compose_yaml(tpl, &slug, tag, host_port, &env);
    Ok(Json(PreviewResponse {
        slug,
        yaml,
        host_port,
    }))
}

async fn list_instances(
    State(state): State<AppState>,
) -> Result<Json<Vec<InstanceView>>, (StatusCode, Json<serde_json::Value>)> {
    let root = stacks_root(&state.data_dir);
    if !root.exists() {
        return Ok(Json(Vec::new()));
    }
    let mut entries = tokio::fs::read_dir(&root)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let mut items = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let meta_path = dir.join("meta.json");
        let Ok(raw) = tokio::fs::read_to_string(&meta_path).await else {
            continue;
        };
        let Ok(meta) = serde_json::from_str::<InstanceMeta>(&raw) else {
            continue;
        };
        let status = detect_stack_status(&meta.id).await;
        items.push(InstanceView {
            stack_dir: dir.display().to_string(),
            meta,
            status,
        });
    }
    items.sort_by(|a, b| b.meta.created_at.cmp(&a.meta.created_at));
    Ok(Json(items))
}

async fn prepare_instance_stack(
    state: &AppState,
    req: CreateInstanceRequest,
) -> Result<(String, PathBuf, InstanceMeta), (StatusCode, Json<serde_json::Value>)> {
    let Some(tpl) = catalog::find_template(&req.template_id) else {
        return Err(api_err(StatusCode::NOT_FOUND, "Unknown template_id"));
    };
    let Some(slug) = sanitize_slug(&req.name) else {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Instance name must contain alphanumeric characters (max 48 chars).",
        ));
    };

    let stack_dir = stacks_root(&state.data_dir).join(&slug);
    if stack_dir.exists() {
        return Err(api_err(
            StatusCode::CONFLICT,
            format!("Instance '{slug}' already exists. Choose another name."),
        ));
    }

    let used = ports::collect_used_ports().await;
    let host_port = req
        .host_port
        .unwrap_or_else(|| ports::suggest_free_port(tpl.default_port, &used));
    if used.contains(&host_port) {
        let next = ports::suggest_free_port(host_port, &used);
        return Err(api_err(
            StatusCode::CONFLICT,
            format!("Port {host_port} is already in use on this host. Suggested free port: {next}."),
        ));
    }

    let tag = req
        .tag
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.contains(char::is_whitespace))
        .unwrap_or(tpl.default_tag)
        .to_string();

    let env = build_env_map(tpl, req.env);
    let compose_yaml = catalog::render_compose_yaml(tpl, &slug, &tag, host_port, &env);
    let env_content = format_env_file(&env);

    tokio::fs::create_dir_all(&stack_dir)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let mut workspace_dir_str = None;
    if tpl.has_workspace {
        let ws = stack_dir.join("workspace");
        tokio::fs::create_dir_all(&ws)
            .await
            .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        if let Some((filename, body)) = catalog::starter_file_for(tpl.id, &slug) {
            let target = ws.join(filename);
            if !target.exists() {
                let _ = tokio::fs::write(&target, body).await;
            }
        }
        workspace_dir_str = Some(ws.display().to_string());
    }

    if let Err(e) = write_restricted_file(&stack_dir.join(".env"), &env_content).await {
        let _ = tokio::fs::remove_dir_all(&stack_dir).await;
        return Err(api_err(StatusCode::INTERNAL_SERVER_ERROR, e));
    }
    if let Err(e) = tokio::fs::write(stack_dir.join("docker-compose.yml"), &compose_yaml).await {
        let _ = tokio::fs::remove_dir_all(&stack_dir).await;
        return Err(api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()));
    }

    let meta = InstanceMeta {
        id: slug.clone(),
        template_id: tpl.id.to_string(),
        template_name: tpl.name.to_string(),
        category: tpl.category.to_string(),
        image: tpl.image.to_string(),
        tag,
        host_port,
        container_port: tpl.container_port,
        workspace_dir: workspace_dir_str,
        connection_hint: tpl.connection_hint.to_string(),
        env,
        created_at: now_unix(),
    };
    let meta_json = serde_json::to_string_pretty(&meta)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    if let Err(e) = write_restricted_file(&stack_dir.join("meta.json"), &meta_json).await {
        let _ = tokio::fs::remove_dir_all(&stack_dir).await;
        return Err(api_err(StatusCode::INTERNAL_SERVER_ERROR, e));
    }

    Ok((slug, stack_dir, meta))
}

async fn create_instance(
    State(state): State<AppState>,
    Json(req): Json<CreateInstanceRequest>,
) -> Result<(StatusCode, Json<InstanceView>), (StatusCode, Json<serde_json::Value>)> {
    let _guard = state.op_lock.lock().await;
    let (slug, stack_dir, meta) = prepare_instance_stack(&state, req).await?;

    if let Err(err) = run_compose(&stack_dir, &slug, &["up", "-d", "--remove-orphans"]).await {
        let _ = run_compose(&stack_dir, &slug, &["down"]).await;
        let _ = tokio::fs::remove_dir_all(&stack_dir).await;
        return Err(api_err(StatusCode::BAD_GATEWAY, err));
    }

    let status = detect_stack_status(&slug).await;
    Ok((
        StatusCode::CREATED,
        Json(InstanceView {
            meta,
            status,
            stack_dir: stack_dir.display().to_string(),
        }),
    ))
}

async fn push_job_line(jobs: &Arc<Mutex<HashMap<String, DeployJob>>>, job_id: &str, line: String) {
    let mut map = jobs.lock().await;
    if let Some(job) = map.get_mut(job_id) {
        if job.lines.len() >= 600 {
            job.lines.remove(0);
        }
        job.lines.push(line);
    }
}

async fn stream_compose_into_job(
    stack_dir: &FsPath,
    slug: &str,
    args: &[&str],
    jobs: &Arc<Mutex<HashMap<String, DeployJob>>>,
    job_id: &str,
) -> Result<(), String> {
    let project = format!("panerust-app-{slug}");
    let mut child = Command::new("docker")
        .arg("compose")
        .arg("--progress")
        .arg("plain")
        .arg("-p")
        .arg(&project)
        .args(args)
        .current_dir(stack_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to invoke docker compose: {e}"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let jobs_out = jobs.clone();
    let id_out = job_id.to_string();
    let t_out = tokio::spawn(async move {
        if let Some(out) = stdout {
            let mut lines = BufReader::new(out).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if !line.trim().is_empty() {
                    push_job_line(&jobs_out, &id_out, line).await;
                }
            }
        }
    });

    let jobs_err = jobs.clone();
    let id_err = job_id.to_string();
    let t_err = tokio::spawn(async move {
        if let Some(err) = stderr {
            let mut lines = BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if !line.trim().is_empty() {
                    push_job_line(&jobs_err, &id_err, line).await;
                }
            }
        }
    });

    let status = child
        .wait()
        .await
        .map_err(|e| format!("Failed waiting for docker compose: {e}"))?;
    let _ = t_out.await;
    let _ = t_err.await;

    if status.success() {
        Ok(())
    } else {
        Err(format!("docker compose exited with {status}"))
    }
}

async fn deploy_instance(
    State(state): State<AppState>,
    Json(req): Json<CreateInstanceRequest>,
) -> Result<(StatusCode, Json<serde_json::Value>), (StatusCode, Json<serde_json::Value>)> {
    let (slug, stack_dir, meta) = {
        let _guard = state.op_lock.lock().await;
        prepare_instance_stack(&state, req).await?
    };

    let job_id = format!("{}-{}", slug, now_unix());
    {
        let mut map = state.jobs.lock().await;
        // Keep recent jobs bounded so memory stays small.
        if map.len() > 24 {
            let finished: Vec<String> = map
                .iter()
                .filter(|(_, j)| j.status != "running")
                .map(|(k, _)| k.clone())
                .collect();
            for k in finished {
                map.remove(&k);
            }
        }
        map.insert(
            job_id.clone(),
            DeployJob {
                id: job_id.clone(),
                slug: slug.clone(),
                status: "running".to_string(),
                lines: vec![format!("$ docker compose -p panerust-app-{slug} pull && up -d")],
                error: None,
                instance: None,
            },
        );
    }

    let state_bg = state.clone();
    let job_id_bg = job_id.clone();
    let slug_bg = slug.clone();
    tokio::spawn(async move {
        let _guard = state_bg.op_lock.lock().await;
        let pull_res =
            stream_compose_into_job(&stack_dir, &slug_bg, &["pull"], &state_bg.jobs, &job_id_bg)
                .await;
        if let Err(err) = pull_res {
            push_job_line(&state_bg.jobs, &job_id_bg, format!("ERROR: {err}")).await;
            let _ = run_compose(&stack_dir, &slug_bg, &["down"]).await;
            let _ = tokio::fs::remove_dir_all(&stack_dir).await;
            let mut map = state_bg.jobs.lock().await;
            if let Some(job) = map.get_mut(&job_id_bg) {
                job.status = "failed".to_string();
                job.error = Some(err);
            }
            return;
        }

        let up_res = stream_compose_into_job(
            &stack_dir,
            &slug_bg,
            &["up", "-d", "--remove-orphans"],
            &state_bg.jobs,
            &job_id_bg,
        )
        .await;
        if let Err(err) = up_res {
            push_job_line(&state_bg.jobs, &job_id_bg, format!("ERROR: {err}")).await;
            let _ = run_compose(&stack_dir, &slug_bg, &["down"]).await;
            let _ = tokio::fs::remove_dir_all(&stack_dir).await;
            let mut map = state_bg.jobs.lock().await;
            if let Some(job) = map.get_mut(&job_id_bg) {
                job.status = "failed".to_string();
                job.error = Some(err);
            }
            return;
        }

        let status = detect_stack_status(&slug_bg).await;
        push_job_line(&state_bg.jobs, &job_id_bg, format!("Done (status: {status}).")).await;
        let mut map = state_bg.jobs.lock().await;
        if let Some(job) = map.get_mut(&job_id_bg) {
            job.status = "succeeded".to_string();
            job.instance = Some(InstanceView {
                meta,
                status,
                stack_dir: stack_dir.display().to_string(),
            });
        }
    });

    Ok((
        StatusCode::ACCEPTED,
        Json(serde_json::json!({ "job_id": job_id, "slug": slug })),
    ))
}

async fn get_job(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<DeployJob>, (StatusCode, Json<serde_json::Value>)> {
    let map = state.jobs.lock().await;
    map.get(&id)
        .cloned()
        .map(Json)
        .ok_or_else(|| api_err(StatusCode::NOT_FOUND, "Deploy job not found"))
}

async fn instance_action(
    State(state): State<AppState>,
    Path((id, action)): Path<(String, String)>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if !validate_instance_id(&id) {
        return Err(api_err(StatusCode::BAD_REQUEST, "Invalid instance id"));
    }
    let stack_dir = stacks_root(&state.data_dir).join(&id);
    if !stack_dir.exists() {
        return Err(api_err(StatusCode::NOT_FOUND, "Instance not found"));
    }
    let _guard = state.op_lock.lock().await;
    let args: Vec<&str> = match action.as_str() {
        "start" => vec!["up", "-d"],
        "stop" => vec!["stop"],
        "restart" => vec!["restart"],
        _ => return Err(api_err(StatusCode::BAD_REQUEST, "Unsupported action")),
    };
    let output = run_compose(&stack_dir, &id, &args)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    let status = detect_stack_status(&id).await;
    Ok(Json(serde_json::json!({ "ok": true, "status": status, "output": output })))
}

async fn instance_logs(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<LogsQuery>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if !validate_instance_id(&id) {
        return Err(api_err(StatusCode::BAD_REQUEST, "Invalid instance id"));
    }
    let stack_dir = stacks_root(&state.data_dir).join(&id);
    if !stack_dir.exists() {
        return Err(api_err(StatusCode::NOT_FOUND, "Instance not found"));
    }
    let tail = q.tail.clamp(10, 500).to_string();
    let since_clean = q.since.as_deref().map(str::trim).filter(|s| {
        !s.is_empty()
            && s.len() <= 40
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | ':' | '.' | '+'))
    });
    let mut args = vec!["logs", "--no-color", "--tail", &tail];
    if let Some(since) = since_clean {
        args.push("--since");
        args.push(since);
    }
    let logs = run_compose(&stack_dir, &id, &args)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(serde_json::json!({ "id": id, "logs": logs })))
}

async fn delete_instance(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<DeleteQuery>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if !validate_instance_id(&id) {
        return Err(api_err(StatusCode::BAD_REQUEST, "Invalid instance id"));
    }
    let stack_dir = stacks_root(&state.data_dir).join(&id);
    if !stack_dir.exists() {
        return Err(api_err(StatusCode::NOT_FOUND, "Instance not found"));
    }
    let _guard = state.op_lock.lock().await;
    let args: Vec<&str> = if q.remove_volumes {
        vec!["down", "-v", "--remove-orphans"]
    } else {
        vec!["down", "--remove-orphans"]
    };
    let _ = run_compose(&stack_dir, &id, &args).await;
    tokio::fs::remove_dir_all(&stack_dir)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[tokio::main]
async fn main() {
    let data_dir = resolve_data_dir();
    let _ = tokio::fs::create_dir_all(stacks_root(&data_dir)).await;

    let state = AppState {
        data_dir,
        op_lock: Arc::new(Mutex::new(())),
        jobs: Arc::new(Mutex::new(HashMap::new())),
    };

    let app = Router::new()
        .route("/health", get(health))
        .route("/templates", get(list_templates))
        .route("/ports/check", get(check_port))
        .route("/instances", get(list_instances).post(create_instance))
        .route("/instances/deploy", post(deploy_instance))
        .route("/jobs/{id}", get(get_job))
        .route("/instances/preview", post(preview_instance))
        .route("/instances/{id}", axum::routing::delete(delete_instance))
        .route("/instances/{id}/logs", get(instance_logs))
        .route("/instances/{id}/{action}", post(instance_action))
        .with_state(state);

    let port: u16 = std::env::var("APP_TEMPLATES_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(9924);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    println!("panerust-app-templates listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind panerust-app-templates");
    axum::serve(listener, app)
        .await
        .expect("serve panerust-app-templates");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_instance_slugs() {
        assert_eq!(sanitize_slug("My Node App!"), Some("my-node-app".to_string()));
        assert_eq!(sanitize_slug("postgres_18"), Some("postgres-18".to_string()));
        assert_eq!(sanitize_slug("..."), None);
    }

    #[test]
    fn generates_secrets_of_requested_length() {
        let s = generate_secret(20);
        assert_eq!(s.len(), 20);
        assert!(s.chars().all(|c| c.is_ascii_alphanumeric()));
    }
}
