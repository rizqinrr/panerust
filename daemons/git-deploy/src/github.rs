use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::{Output, Stdio},
};

use serde::Serialize;
use tokio::process::Command;

use crate::crypto::generate_secret_hex;

#[derive(Debug, Clone, Serialize)]
pub struct RepoSummary {
    pub full_name: String,
    pub clone_url: String,
    pub html_url: String,
    pub default_branch: String,
    pub private: bool,
}

async fn github_get_json(url: &str, token: &str) -> Result<serde_json::Value, String> {
    let auth = format!("Authorization: Bearer {token}");
    let out = Command::new("curl")
        .args([
            "-fsSL",
            "--max-time",
            "15",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            "User-Agent: PaneRust-GitDeploy",
            "-H",
            &auth,
            url,
        ])
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| format!("Gagal memanggil curl: {e}"))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("GitHub API error: {}", err.trim()));
    }
    serde_json::from_slice(&out.stdout).map_err(|e| format!("Respon GitHub tidak valid: {e}"))
}

pub async fn fetch_user_login(token: &str) -> Result<String, String> {
    let json = github_get_json("https://api.github.com/user", token).await?;
    json.get("login")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Token tidak mengembalikan username GitHub.".to_string())
}

pub async fn list_repos(token: &str) -> Result<Vec<RepoSummary>, String> {
    let json = github_get_json(
        "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
        token,
    )
    .await?;
    let arr = json.as_array().ok_or("Format daftar repo tidak valid.")?;
    let mut repos = Vec::with_capacity(arr.len());
    for item in arr {
        let Some(full_name) = item.get("full_name").and_then(|v| v.as_str()) else {
            continue;
        };
        let clone_url = item
            .get("clone_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let html_url = item
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let default_branch = item
            .get("default_branch")
            .and_then(|v| v.as_str())
            .unwrap_or("main")
            .to_string();
        let private = item.get("private").and_then(|v| v.as_bool()).unwrap_or(false);
        repos.push(RepoSummary {
            full_name: full_name.to_string(),
            clone_url,
            html_url,
            default_branch,
            private,
        });
    }
    Ok(repos)
}

pub async fn list_branches(token: &str, full_name: &str) -> Result<Vec<String>, String> {
    if !is_valid_repo_slug(full_name) {
        return Err("Format nama repo tidak valid (harus owner/repo).".to_string());
    }
    let url = format!("https://api.github.com/repos/{full_name}/branches?per_page=100");
    let json = github_get_json(&url, token).await?;
    let arr = json.as_array().ok_or("Format daftar branch tidak valid.")?;
    Ok(arr
        .iter()
        .filter_map(|b| b.get("name").and_then(|v| v.as_str()).map(str::to_string))
        .collect())
}

struct AskpassGuard(PathBuf);
impl Drop for AskpassGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Run `git` using an ephemeral `GIT_ASKPASS` script when a PAT is supplied,
/// keeping credentials out of `.git/config` and logs.
pub async fn run_git(
    args: &[&str],
    work_dir: Option<&Path>,
    pat: Option<&str>,
) -> std::io::Result<Output> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    if let Some(dir) = work_dir {
        cmd.current_dir(dir);
    }

    let _guard = if let Some(token) = pat.filter(|t| !t.is_empty()) {
        let path = std::env::temp_dir().join(format!("panerust-askpass-{}", generate_secret_hex()));
        let script = "#!/bin/sh\ncase \"$1\" in\n  *Username*) echo \"x-access-token\" ;;\n  *) printf '%s\\n' \"$PANERUST_GIT_TOKEN\" ;;\nesac\n";
        fs::write(&path, script)?;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o700));
        cmd.env("GIT_ASKPASS", &path)
            .env("PANERUST_GIT_TOKEN", token);
        Some(AskpassGuard(path))
    } else {
        None
    };

    cmd.output().await
}

fn is_valid_repo_slug(slug: &str) -> bool {
    let mut parts = slug.split('/');
    let Some(owner) = parts.next() else { return false; };
    let Some(repo) = parts.next() else { return false; };
    if parts.next().is_some() || owner.is_empty() || repo.is_empty() {
        return false;
    }
    [owner, repo].iter().all(|s| {
        s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    })
}
