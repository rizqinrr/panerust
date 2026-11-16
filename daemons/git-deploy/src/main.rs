mod crypto;
mod github;
mod models;
mod runner;

use std::{fs, path::PathBuf};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::Redirect,
    routing::{delete, get, patch, post},
};
use serde::Deserialize;

use crypto::{ct_eq, generate_secret_hex, hmac_sha256_hex, now_epoch, slugify};
use github::{
    RepoSummary, exchange_manifest_code, fetch_user_login, list_branches_for_provider,
    list_repos_for_provider,
};
use models::{GitProvider, Project, PublicGitProvider, Service};
use runner::{AppState, execute_service_action, resolve_compose_file, run_git_poller};

type ApiErr = (StatusCode, Json<serde_json::Value>);

fn err_resp(status: StatusCode, msg: impl Into<String>) -> ApiErr {
    (status, Json(serde_json::json!({ "error": msg.into() })))
}

#[derive(Deserialize)]
struct CreateProviderReq {
    label: String,
    token: String,
}

#[derive(Deserialize)]
struct BranchesQuery {
    repo: String,
}

#[derive(Deserialize)]
struct GithubCallbackQuery {
    code: Option<String>,
    installation_id: Option<u64>,
    state: Option<String>,
}

#[derive(Deserialize)]
struct CreateProjectReq {
    name: String,
}

#[derive(Deserialize)]
struct CreateServiceReq {
    name: String,
    #[serde(default = "def_source")]
    source_type: String,
    #[serde(default)]
    provider_id: String,
    #[serde(default)]
    repo_full_name: String,
    #[serde(default)]
    repo_url: String,
    #[serde(default = "def_branch")]
    branch: String,
    #[serde(default = "def_compose")]
    compose_path: String,
}

#[derive(Deserialize)]
struct UpdateServiceReq {
    source_type: Option<String>,
    provider_id: Option<String>,
    repo_full_name: Option<String>,
    repo_url: Option<String>,
    branch: Option<String>,
    compose_path: Option<String>,
    raw_compose: Option<String>,
    env_content: Option<String>,
    autodeploy: Option<bool>,
    trigger_type: Option<String>,
    poll_interval_secs: Option<u64>,
}

#[derive(Deserialize)]
struct ActionReq {
    action: String,
}

fn def_source() -> String {
    "github".to_string()
}
fn def_branch() -> String {
    "main".to_string()
}
fn def_compose() -> String {
    "./docker-compose.yml".to_string()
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
    let state = AppState::load(data_dir);

    let poller_state = state.clone();
    tokio::spawn(async move {
        run_git_poller(poller_state).await;
    });

    let app = Router::new()
        .route("/health", get(|| async { Json(serde_json::json!({ "ok": true })) }))
        .route("/providers", get(get_providers).post(create_provider))
        .route("/providers/{id}", delete(delete_provider))
        .route("/providers/{id}/repos", get(get_provider_repos))
        .route("/providers/{id}/branches", get(get_provider_branches))
        .route("/github/callback", get(github_callback))
        .route("/projects", get(get_projects).post(create_project))
        .route("/projects/{id}", delete(delete_project))
        .route("/projects/{pid}/services", post(create_service))
        .route(
            "/projects/{pid}/services/{sid}",
            patch(update_service).delete(delete_service),
        )
        .route("/projects/{pid}/services/{sid}/action", post(service_action))
        .route(
            "/projects/{pid}/services/{sid}/regenerate-token",
            post(regenerate_token),
        )
        .route(
            "/projects/{pid}/services/{sid}/compose-preview",
            get(compose_preview),
        )
        .route("/hook/{sid}", post(webhook_trigger))
        .with_state(state);

    let addr = format!("127.0.0.1:{port}");
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("failed to bind git-deploy listener");
    eprintln!("panerust-git-deploy listening on http://{addr}");
    axum::serve(listener, app).await.expect("server error");
}

async fn get_providers(State(state): State<AppState>) -> Json<Vec<PublicGitProvider>> {
    let list = state.providers.lock().await;
    Json(list.iter().map(PublicGitProvider::from).collect())
}

async fn create_provider(
    State(state): State<AppState>,
    Json(req): Json<CreateProviderReq>,
) -> Result<(StatusCode, Json<PublicGitProvider>), ApiErr> {
    let label = req.label.trim().to_string();
    let token = req.token.trim().to_string();
    if label.is_empty() || token.is_empty() {
        return Err(err_resp(StatusCode::BAD_REQUEST, "Label dan Token wajib diisi."));
    }
    let login = fetch_user_login(&token)
        .await
        .map_err(|e| err_resp(StatusCode::BAD_REQUEST, e))?;

    let provider = GitProvider {
        id: format!("{}-{}", slugify(&label), &generate_secret_hex()[..6]),
        kind: "github".to_string(),
        label,
        account_login: login,
        token,
        app_id: 0,
        app_slug: String::new(),
        pem: String::new(),
        installation_id: 0,
        created_at: now_epoch(),
    };
    let pub_view = PublicGitProvider::from(&provider);
    let mut list = state.providers.lock().await;
    list.push(provider);
    state.save_providers(&list).await;
    Ok((StatusCode::CREATED, Json(pub_view)))
}

async fn delete_provider(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Json<serde_json::Value> {
    let mut list = state.providers.lock().await;
    list.retain(|p| p.id != id);
    state.save_providers(&list).await;
    Json(serde_json::json!({ "ok": true }))
}

async fn get_provider_repos(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Vec<RepoSummary>>, ApiErr> {
    let provider = {
        let list = state.providers.lock().await;
        list.iter()
            .find(|p| p.id == id)
            .cloned()
            .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Provider tidak ditemukan."))?
    };
    let repos = list_repos_for_provider(&provider)
        .await
        .map_err(|e| err_resp(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(repos))
}

async fn get_provider_branches(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<BranchesQuery>,
) -> Result<Json<Vec<String>>, ApiErr> {
    let provider = {
        let list = state.providers.lock().await;
        list.iter()
            .find(|p| p.id == id)
            .cloned()
            .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Provider tidak ditemukan."))?
    };
    let branches = list_branches_for_provider(&provider, &q.repo)
        .await
        .map_err(|e| err_resp(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(branches))
}

async fn github_callback(
    State(state): State<AppState>,
    Query(q): Query<GithubCallbackQuery>,
) -> Result<Redirect, ApiErr> {
    if let Some(inst_id) = q.installation_id {
        let mut list = state.providers.lock().await;
        let idx = q
            .state
            .as_deref()
            .and_then(|sid| list.iter().position(|p| p.id == sid))
            .or_else(|| list.iter().rposition(|p| p.kind == "github-app" && p.installation_id == 0));
        if let Some(i) = idx {
            list[i].installation_id = inst_id;
        }
        state.save_providers(&list).await;
        return Ok(Redirect::temporary("/plugins/git-deploy"));
    }

    if let Some(code) = q.code.as_deref().filter(|s| !s.is_empty()) {
        let conv = exchange_manifest_code(code)
            .await
            .map_err(|e| err_resp(StatusCode::BAD_GATEWAY, e))?;
        let provider_id = format!("ghapp-{}", &generate_secret_hex()[..6]);
        let slug = conv.slug.clone();
        let provider = GitProvider {
            id: provider_id.clone(),
            kind: "github-app".to_string(),
            label: conv.name,
            account_login: conv.owner_login,
            token: String::new(),
            app_id: conv.app_id,
            app_slug: slug.clone(),
            pem: conv.pem,
            installation_id: 0,
            created_at: now_epoch(),
        };
        let mut list = state.providers.lock().await;
        list.push(provider);
        state.save_providers(&list).await;
        let install_url = format!(
            "https://github.com/apps/{slug}/installations/new?state={provider_id}"
        );
        return Ok(Redirect::temporary(&install_url));
    }

    Ok(Redirect::temporary("/plugins/git-deploy"))
}

async fn get_projects(State(state): State<AppState>) -> Json<Vec<Project>> {
    Json(state.projects.lock().await.clone())
}

async fn create_project(
    State(state): State<AppState>,
    Json(req): Json<CreateProjectReq>,
) -> Result<(StatusCode, Json<Project>), ApiErr> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(err_resp(StatusCode::BAD_REQUEST, "Nama project wajib diisi."));
    }
    let proj = Project {
        id: format!("{}-{}", slugify(&name), &generate_secret_hex()[..5]),
        name,
        created_at: now_epoch(),
        services: Vec::new(),
    };
    let mut list = state.projects.lock().await;
    list.push(proj.clone());
    state.save_projects(&list).await;
    Ok((StatusCode::CREATED, Json(proj)))
}

async fn delete_project(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Json<serde_json::Value> {
    let mut list = state.projects.lock().await;
    list.retain(|p| p.id != id);
    state.save_projects(&list).await;
    Json(serde_json::json!({ "ok": true }))
}

async fn create_service(
    State(state): State<AppState>,
    Path(pid): Path<String>,
    Json(req): Json<CreateServiceReq>,
) -> Result<(StatusCode, Json<Service>), ApiErr> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(err_resp(StatusCode::BAD_REQUEST, "Nama service wajib diisi."));
    }
    let svc = Service {
        id: format!("{}-{}", slugify(&name), &generate_secret_hex()[..5]),
        name,
        source_type: req.source_type,
        provider_id: req.provider_id,
        repo_full_name: req.repo_full_name,
        repo_url: req.repo_url,
        branch: req.branch,
        compose_path: req.compose_path,
        raw_compose: String::new(),
        env_content: String::new(),
        autodeploy: true,
        trigger_type: "on-push".to_string(),
        poll_interval_secs: 120,
        secret_token: generate_secret_hex(),
        last_commit: String::new(),
        status: "idle".to_string(),
        created_at: now_epoch(),
        deployments: Vec::new(),
    };

    let mut list = state.projects.lock().await;
    let Some(proj) = list.iter_mut().find(|p| p.id == pid) else {
        return Err(err_resp(StatusCode::NOT_FOUND, "Project tidak ditemukan."));
    };
    proj.services.push(svc.clone());
    state.save_projects(&list).await;
    Ok((StatusCode::CREATED, Json(svc)))
}

async fn update_service(
    State(state): State<AppState>,
    Path((pid, sid)): Path<(String, String)>,
    Json(req): Json<UpdateServiceReq>,
) -> Result<Json<Service>, ApiErr> {
    let mut list = state.projects.lock().await;
    let proj = list
        .iter_mut()
        .find(|p| p.id == pid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Project tidak ditemukan."))?;
    let svc = proj
        .services
        .iter_mut()
        .find(|s| s.id == sid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Service tidak ditemukan."))?;

    if let Some(v) = req.source_type { svc.source_type = v; }
    if let Some(v) = req.provider_id { svc.provider_id = v; }
    if let Some(v) = req.repo_full_name { svc.repo_full_name = v; }
    if let Some(v) = req.repo_url { svc.repo_url = v; }
    if let Some(v) = req.branch { svc.branch = v; }
    if let Some(v) = req.compose_path { svc.compose_path = v; }
    if let Some(v) = req.raw_compose { svc.raw_compose = v; }
    if let Some(v) = req.env_content { svc.env_content = v; }
    if let Some(v) = req.autodeploy { svc.autodeploy = v; }
    if let Some(v) = req.trigger_type { svc.trigger_type = v; }
    if let Some(v) = req.poll_interval_secs { svc.poll_interval_secs = v; }

    let updated = svc.clone();
    state.save_projects(&list).await;
    Ok(Json(updated))
}

async fn delete_service(
    State(state): State<AppState>,
    Path((pid, sid)): Path<(String, String)>,
) -> Json<serde_json::Value> {
    let mut list = state.projects.lock().await;
    if let Some(proj) = list.iter_mut().find(|p| p.id == pid) {
        proj.services.retain(|s| s.id != sid);
    }
    state.save_projects(&list).await;
    Json(serde_json::json!({ "ok": true }))
}

async fn service_action(
    State(state): State<AppState>,
    Path((pid, sid)): Path<(String, String)>,
    Json(req): Json<ActionReq>,
) -> Result<Json<serde_json::Value>, ApiErr> {
    if !matches!(req.action.as_str(), "deploy" | "rebuild" | "stop") {
        return Err(err_resp(StatusCode::BAD_REQUEST, "Aksi tidak valid."));
    }
    let st = state.clone();
    let action = req.action;
    tokio::spawn(async move {
        execute_service_action(&st, &pid, &sid, &action, "manual").await;
    });
    Ok(Json(serde_json::json!({ "ok": true })))
}

async fn regenerate_token(
    State(state): State<AppState>,
    Path((pid, sid)): Path<(String, String)>,
) -> Result<Json<Service>, ApiErr> {
    let mut list = state.projects.lock().await;
    let proj = list
        .iter_mut()
        .find(|p| p.id == pid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Project tidak ditemukan."))?;
    let svc = proj
        .services
        .iter_mut()
        .find(|s| s.id == sid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Service tidak ditemukan."))?;
    svc.secret_token = generate_secret_hex();
    let updated = svc.clone();
    state.save_projects(&list).await;
    Ok(Json(updated))
}

async fn compose_preview(
    State(state): State<AppState>,
    Path((pid, sid)): Path<(String, String)>,
) -> Result<Json<serde_json::Value>, ApiErr> {
    let list = state.projects.lock().await;
    let proj = list
        .iter()
        .find(|p| p.id == pid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Project tidak ditemukan."))?;
    let svc = proj
        .services
        .iter()
        .find(|s| s.id == sid)
        .ok_or_else(|| err_resp(StatusCode::NOT_FOUND, "Service tidak ditemukan."))?;

    if svc.source_type == "raw" {
        return Ok(Json(serde_json::json!({ "content": svc.raw_compose })));
    }
    let code_dir = state.service_code_dir(&svc.id);
    let path = resolve_compose_file(&code_dir, &svc.compose_path)
        .map_err(|e| err_resp(StatusCode::BAD_REQUEST, e))?;
    let content = fs::read_to_string(&path).unwrap_or_else(|_| {
        "# File compose belum ada di disk. Klik Deploy terlebih dahulu untuk clone repository."
            .to_string()
    });
    Ok(Json(serde_json::json!({ "content": content })))
}

async fn webhook_trigger(
    State(state): State<AppState>,
    Path(sid): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<serde_json::Value>, ApiErr> {
    let found = {
        let list = state.projects.lock().await;
        list.iter().find_map(|p| {
            p.services
                .iter()
                .find(|s| s.id == sid)
                .map(|s| (p.id.clone(), s.secret_token.clone(), s.autodeploy))
        })
    };
    let Some((pid, secret, autodeploy)) = found else {
        return Err(err_resp(StatusCode::NOT_FOUND, "Service tidak ditemukan."));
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
        return Err(err_resp(StatusCode::UNAUTHORIZED, "Token atau signature webhook tidak valid."));
    }
    if !autodeploy {
        return Ok(Json(serde_json::json!({ "ok": true, "skipped": "autodeploy disabled" })));
    }

    let st = state.clone();
    tokio::spawn(async move {
        execute_service_action(&st, &pid, &sid, "deploy", "webhook").await;
    });
    Ok(Json(serde_json::json!({ "ok": true, "status": "queued" })))
}
