use std::{
    collections::HashMap,
    fs,
    path::{Component, Path, PathBuf},
    process::Stdio,
    sync::Arc,
};

use tokio::{process::Command, sync::Mutex};

use crate::{
    crypto::{generate_secret_hex, now_epoch},
    github::{resolve_provider_token, run_git},
    models::{DeploymentRecord, GitProvider, Project, Service},
};

#[derive(Clone)]
pub struct AppState {
    pub data_dir: PathBuf,
    pub providers_file: PathBuf,
    pub projects_file: PathBuf,
    pub providers: Arc<Mutex<Vec<GitProvider>>>,
    pub projects: Arc<Mutex<Vec<Project>>>,
    pub locks: Arc<Mutex<HashMap<String, Arc<Mutex<()>>>>>,
}

impl AppState {
    pub fn load(data_dir: PathBuf) -> Self {
        let providers_file = data_dir.join("providers.json");
        let projects_file = data_dir.join("projects.json");
        let providers = fs::read_to_string(&providers_file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let projects = fs::read_to_string(&projects_file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        Self {
            data_dir,
            providers_file,
            projects_file,
            providers: Arc::new(Mutex::new(providers)),
            projects: Arc::new(Mutex::new(projects)),
            locks: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn save_providers(&self, list: &[GitProvider]) {
        save_json_atomic(&self.providers_file, list, true);
    }

    pub async fn save_projects(&self, list: &[Project]) {
        save_json_atomic(&self.projects_file, list, false);
    }

    pub async fn service_lock(&self, service_id: &str) -> Arc<Mutex<()>> {
        let mut guard = self.locks.lock().await;
        guard
            .entry(service_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }

    pub fn service_code_dir(&self, service_id: &str) -> PathBuf {
        self.data_dir.join("stacks").join(service_id).join("code")
    }
}

fn save_json_atomic<T: serde::Serialize + ?Sized>(path: &Path, data: &T, private: bool) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(raw) = serde_json::to_string_pretty(data) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, raw).is_ok() {
            if private {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
                }
            }
            let _ = fs::rename(&tmp, path);
        }
    }
}

pub fn resolve_compose_file(code_dir: &Path, compose_rel: &str) -> Result<PathBuf, String> {
    let clean = compose_rel.trim().trim_start_matches("./");
    let rel = if clean.is_empty() {
        "docker-compose.yml"
    } else {
        clean
    };
    let mut out = PathBuf::new();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(seg) => out.push(seg),
            Component::CurDir => {}
            _ => return Err("Compose path tidak boleh keluar dari folder service.".to_string()),
        }
    }
    Ok(code_dir.join(out))
}

pub async fn execute_service_action(
    state: &AppState,
    project_id: &str,
    service_id: &str,
    action: &str,
    trigger: &str,
) {
    let lock = state.service_lock(service_id).await;
    let _guard = lock.lock().await;

    let (svc, provider_opt) = {
        let mut projects = state.projects.lock().await;
        let Some(proj) = projects.iter_mut().find(|p| p.id == project_id) else {
            return;
        };
        let Some(svc) = proj.services.iter_mut().find(|s| s.id == service_id) else {
            return;
        };
        svc.status = "running".to_string();
        let snapshot = svc.clone();
        state.save_projects(&projects).await;

        let providers = state.providers.lock().await;
        let provider_opt = providers
            .iter()
            .find(|p| p.id == snapshot.provider_id)
            .cloned();
        (snapshot, provider_opt)
    };

    let pat = match provider_opt {
        Some(ref prov) => resolve_provider_token(prov).await.ok(),
        None => None,
    };

    let started = now_epoch();
    let code_dir = state.service_code_dir(&svc.id);
    let mut log_buf = format!("[{trigger}] Action: {action} | Service: {}\n", svc.name);
    let mut ok = true;

    if let Err(err) = fs::create_dir_all(&code_dir) {
        ok = false;
        log_buf.push_str(&format!("Gagal membuat folder kerja: {err}\n"));
    }

    if ok && (action == "deploy" || action == "rebuild") {
        if svc.source_type == "raw" {
            let target = code_dir.join("docker-compose.yml");
            if let Err(err) = fs::write(&target, &svc.raw_compose) {
                ok = false;
                log_buf.push_str(&format!("Gagal menulis docker-compose.yml: {err}\n"));
            } else {
                log_buf.push_str("Menulis Raw Compose ke docker-compose.yml\n");
            }
        } else if !svc.repo_url.trim().is_empty() {
            let git_dir = code_dir.join(".git");
            if !git_dir.is_dir() {
                log_buf.push_str(&format!("Cloning {} ({})...\n", svc.repo_url, svc.branch));
                let code_str = code_dir.to_string_lossy().to_string();
                match run_git(
                    &["clone", "--branch", &svc.branch, "--single-branch", &svc.repo_url, &code_str],
                    None,
                    pat.as_deref(),
                )
                .await
                {
                    Ok(out) => {
                        log_buf.push_str(&String::from_utf8_lossy(&out.stdout));
                        log_buf.push_str(&String::from_utf8_lossy(&out.stderr));
                        if !out.status.success() {
                            ok = false;
                        }
                    }
                    Err(e) => {
                        ok = false;
                        log_buf.push_str(&format!("Git clone error: {e}\n"));
                    }
                }
            } else {
                log_buf.push_str(&format!("Fetching origin/{}...\n", svc.branch));
                let fetch_out = run_git(&["fetch", "origin", &svc.branch], Some(&code_dir), pat.as_deref()).await;
                match fetch_out {
                    Ok(out) if out.status.success() => {
                        let remote_ref = format!("origin/{}", svc.branch);
                        let _ = run_git(&["checkout", &svc.branch], Some(&code_dir), None).await;
                        match run_git(&["reset", "--hard", &remote_ref], Some(&code_dir), None).await {
                            Ok(r) => {
                                log_buf.push_str(&String::from_utf8_lossy(&r.stdout));
                                log_buf.push_str(&String::from_utf8_lossy(&r.stderr));
                                if !r.status.success() {
                                    ok = false;
                                }
                            }
                            Err(e) => {
                                ok = false;
                                log_buf.push_str(&format!("Git reset error: {e}\n"));
                            }
                        }
                    }
                    Ok(out) => {
                        ok = false;
                        log_buf.push_str(&String::from_utf8_lossy(&out.stderr));
                    }
                    Err(e) => {
                        ok = false;
                        log_buf.push_str(&format!("Git fetch error: {e}\n"));
                    }
                }
            }
        }
    }

    if ok {
        let compose_file = if svc.source_type == "raw" {
            Ok(code_dir.join("docker-compose.yml"))
        } else {
            resolve_compose_file(&code_dir, &svc.compose_path)
        };

        match compose_file {
            Err(e) => {
                ok = false;
                log_buf.push_str(&format!("{e}\n"));
            }
            Ok(cf) => {
                if !svc.env_content.trim().is_empty() {
                    if let Some(parent) = cf.parent() {
                        let _ = fs::write(parent.join(".env"), &svc.env_content);
                    }
                }
                let proj_name = format!("panerust-{}", svc.id);
                let cf_str = cf.to_string_lossy().to_string();
                let mut args = vec!["compose", "-p", &proj_name, "-f", &cf_str];
                match action {
                    "deploy" => args.extend(["up", "-d", "--build", "--remove-orphans"]),
                    "rebuild" => args.extend(["up", "-d", "--build", "--force-recreate", "--remove-orphans"]),
                    "stop" => args.extend(["down"]),
                    _ => {}
                }
                log_buf.push_str(&format!("$ docker {}\n", args.join(" ")));
                match Command::new("docker")
                    .args(&args)
                    .current_dir(&code_dir)
                    .stdin(Stdio::null())
                    .output()
                    .await
                {
                    Ok(out) => {
                        log_buf.push_str(&String::from_utf8_lossy(&out.stdout));
                        log_buf.push_str(&String::from_utf8_lossy(&out.stderr));
                        if !out.status.success() {
                            ok = false;
                        }
                    }
                    Err(e) => {
                        ok = false;
                        log_buf.push_str(&format!("Docker compose error: {e}\n"));
                    }
                }
            }
        }
    }

    if log_buf.len() > 24_000 {
        log_buf = log_buf[log_buf.len() - 24_000..].to_string();
    }

    let duration_secs = now_epoch().saturating_sub(started);
    let final_status = if !ok {
        "failed"
    } else if action == "stop" {
        "stopped"
    } else {
        "active"
    };

    let record = DeploymentRecord {
        id: generate_secret_hex().chars().take(10).collect(),
        trigger: trigger.to_string(),
        action: action.to_string(),
        status: if ok { "success".to_string() } else { "failed".to_string() },
        started_at: started,
        duration_secs,
        log: log_buf,
    };

    let mut projects = state.projects.lock().await;
    if let Some(proj) = projects.iter_mut().find(|p| p.id == project_id) {
        if let Some(s) = proj.services.iter_mut().find(|s| s.id == service_id) {
            s.status = final_status.to_string();
            s.deployments.insert(0, record);
            if s.deployments.len() > 10 {
                s.deployments.truncate(10);
            }
        }
    }
    state.save_projects(&projects).await;
}

pub async fn run_git_poller(state: AppState) {
    let mut last_checked: HashMap<String, u64> = HashMap::new();
    let mut interval = tokio::time::interval(std::time::Duration::from_secs(30));
    loop {
        interval.tick().await;
        let now = now_epoch();

        let items: Vec<(String, Service, Option<GitProvider>)> = {
            let projects = state.projects.lock().await;
            let providers = state.providers.lock().await;
            let mut out = Vec::new();
            for p in projects.iter() {
                for s in &p.services {
                    if s.autodeploy && s.trigger_type == "poll" && !s.repo_url.is_empty() {
                        let prov = providers
                            .iter()
                            .find(|pr| pr.id == s.provider_id)
                            .cloned();
                        out.push((p.id.clone(), s.clone(), prov));
                    }
                }
            }
            out
        };

        for (proj_id, svc, prov) in items {
            let prev = last_checked.get(&svc.id).copied().unwrap_or(0);
            if now.saturating_sub(prev) < svc.poll_interval_secs.max(30) {
                continue;
            }
            last_checked.insert(svc.id.clone(), now);

            let pat = match prov {
                Some(ref pr) => resolve_provider_token(pr).await.ok(),
                None => None,
            };

            let ref_spec = format!("refs/heads/{}", svc.branch);
            let Ok(out) = run_git(&["ls-remote", &svc.repo_url, &ref_spec], None, pat.as_deref()).await else {
                continue;
            };
            if !out.status.success() {
                continue;
            }
            let sha = String::from_utf8_lossy(&out.stdout)
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_string();
            if sha.is_empty() {
                continue;
            }

            if svc.last_commit.is_empty() {
                let mut projects = state.projects.lock().await;
                if let Some(p) = projects.iter_mut().find(|p| p.id == proj_id) {
                    if let Some(s) = p.services.iter_mut().find(|s| s.id == svc.id) {
                        s.last_commit = sha;
                    }
                }
                state.save_projects(&projects).await;
            } else if svc.last_commit != sha {
                {
                    let mut projects = state.projects.lock().await;
                    if let Some(p) = projects.iter_mut().find(|p| p.id == proj_id) {
                        if let Some(s) = p.services.iter_mut().find(|s| s.id == svc.id) {
                            s.last_commit = sha;
                        }
                    }
                    state.save_projects(&projects).await;
                }
                execute_service_action(&state, &proj_id, &svc.id, "deploy", "git-poll").await;
            }
        }
    }
}
