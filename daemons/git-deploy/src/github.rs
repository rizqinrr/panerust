use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::{Output, Stdio},
};

use serde::Serialize;
use tokio::process::Command;

use crate::{
    crypto::{base64url_encode, generate_secret_hex, now_epoch},
    models::GitProvider,
};

#[derive(Debug, Clone, Serialize)]
pub struct RepoSummary {
    pub full_name: String,
    pub clone_url: String,
    pub html_url: String,
    pub default_branch: String,
    pub private: bool,
}

pub struct ManifestConversion {
    pub app_id: u64,
    pub slug: String,
    pub name: String,
    pub pem: String,
    pub owner_login: String,
}

async fn github_request_json(
    method: &str,
    url: &str,
    token: Option<&str>,
) -> Result<serde_json::Value, String> {
    let mut cmd = Command::new("curl");
    cmd.args([
        "-fsSL",
        "--max-time",
        "15",
        "-X",
        method,
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "User-Agent: PaneRust-GitDeploy",
    ]);
    if let Some(t) = token {
        cmd.args(["-H", &format!("Authorization: Bearer {t}")]);
    }
    cmd.arg(url).stdin(Stdio::null());

    let out = cmd
        .output()
        .await
        .map_err(|e| format!("Gagal memanggil curl: {e}"))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("GitHub API error: {}", err.trim()));
    }
    serde_json::from_slice(&out.stdout).map_err(|e| format!("Respon GitHub tidak valid: {e}"))
}

pub async fn exchange_manifest_code(code: &str) -> Result<ManifestConversion, String> {
    let clean: String = code
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if clean.is_empty() {
        return Err("Kode manifest GitHub tidak valid.".to_string());
    }
    let url = format!("https://api.github.com/app-manifests/{clean}/conversions");
    let json = github_request_json("POST", &url, None).await?;

    let app_id = json
        .get("id")
        .and_then(|v| v.as_u64())
        .ok_or("app_id tidak ditemukan pada respon GitHub.")?;
    let slug = json
        .get("slug")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let name = json
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("PaneRust GitHub App")
        .to_string();
    let pem = json
        .get("pem")
        .and_then(|v| v.as_str())
        .ok_or("Private key PEM tidak ditemukan pada respon GitHub.")?
        .to_string();
    let owner_login = json
        .get("owner")
        .and_then(|o| o.get("login"))
        .and_then(|v| v.as_str())
        .unwrap_or(&name)
        .to_string();

    Ok(ManifestConversion {
        app_id,
        slug,
        name,
        pem,
        owner_login,
    })
}

async fn generate_app_jwt(app_id: u64, pem: &str) -> Result<String, String> {
    let now = now_epoch();
    let header = base64url_encode(br#"{"alg":"RS256","typ":"JWT"}"#);
    let payload_json = format!(
        r#"{{"iat":{},"exp":{},"iss":{}}}"#,
        now.saturating_sub(30),
        now + 540,
        app_id
    );
    let payload = base64url_encode(payload_json.as_bytes());
    let signing_input = format!("{header}.{payload}");

    let pem_path = std::env::temp_dir().join(format!("panerust-pem-{}", generate_secret_hex()));
    let in_path = std::env::temp_dir().join(format!("panerust-jwt-{}", generate_secret_hex()));
    fs::write(&pem_path, pem).map_err(|e| format!("Gagal menulis PEM sementara: {e}"))?;
    fs::write(&in_path, signing_input.as_bytes())
        .map_err(|e| format!("Gagal menulis JWT input: {e}"))?;
    let _ = fs::set_permissions(&pem_path, fs::Permissions::from_mode(0o600));
    let _guard1 = TempFileGuard(pem_path.clone());
    let _guard2 = TempFileGuard(in_path.clone());

    let out = Command::new("openssl")
        .args([
            "dgst",
            "-sha256",
            "-sign",
            pem_path.to_str().unwrap_or_default(),
            in_path.to_str().unwrap_or_default(),
        ])
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| format!("OpenSSL gagal menandatangani JWT: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "OpenSSL sign error: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }

    let sig = base64url_encode(&out.stdout);
    Ok(format!("{signing_input}.{sig}"))
}

pub async fn resolve_provider_token(provider: &GitProvider) -> Result<String, String> {
    if provider.kind != "github-app" {
        return Ok(provider.token.clone());
    }
    if provider.installation_id == 0 {
        return Err(
            "GitHub App belum di-install ke repository. Klik tombol Install di daftar Git Providers."
                .to_string(),
        );
    }
    let jwt = generate_app_jwt(provider.app_id, &provider.pem).await?;
    let url = format!(
        "https://api.github.com/app/installations/{}/access_tokens",
        provider.installation_id
    );
    let json = github_request_json("POST", &url, Some(&jwt)).await?;
    json.get("token")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Gagal mendapatkan installation access token dari GitHub.".to_string())
}

pub async fn fetch_user_login(token: &str) -> Result<String, String> {
    let json = github_request_json("GET", "https://api.github.com/user", Some(token)).await?;
    json.get("login")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Token tidak mengembalikan username GitHub.".to_string())
}

pub async fn list_repos_for_provider(provider: &GitProvider) -> Result<Vec<RepoSummary>, String> {
    let token = resolve_provider_token(provider).await?;
    let arr = if provider.kind == "github-app" {
        let json = github_request_json(
            "GET",
            "https://api.github.com/installation/repositories?per_page=100",
            Some(&token),
        )
        .await?;
        json.get("repositories")
            .and_then(|v| v.as_array())
            .cloned()
            .ok_or("Format daftar repo GitHub App tidak valid.")?
    } else {
        let json = github_request_json(
            "GET",
            "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
            Some(&token),
        )
        .await?;
        json.as_array()
            .cloned()
            .ok_or("Format daftar repo tidak valid.")?
    };

    let mut repos = Vec::with_capacity(arr.len());
    for item in arr {
        let Some(full_name) = item.get("full_name").and_then(|v| v.as_str()) else {
            continue;
        };
        repos.push(RepoSummary {
            full_name: full_name.to_string(),
            clone_url: item
                .get("clone_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            html_url: item
                .get("html_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            default_branch: item
                .get("default_branch")
                .and_then(|v| v.as_str())
                .unwrap_or("main")
                .to_string(),
            private: item.get("private").and_then(|v| v.as_bool()).unwrap_or(false),
        });
    }
    Ok(repos)
}

pub async fn list_branches_for_provider(
    provider: &GitProvider,
    full_name: &str,
) -> Result<Vec<String>, String> {
    if !is_valid_repo_slug(full_name) {
        return Err("Format nama repo tidak valid (harus owner/repo).".to_string());
    }
    let token = resolve_provider_token(provider).await?;
    let url = format!("https://api.github.com/repos/{full_name}/branches?per_page=100");
    let json = github_request_json("GET", &url, Some(&token)).await?;
    let arr = json.as_array().ok_or("Format daftar branch tidak valid.")?;
    Ok(arr
        .iter()
        .filter_map(|b| b.get("name").and_then(|v| v.as_str()).map(str::to_string))
        .collect())
}

struct TempFileGuard(PathBuf);
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Run `git` using an ephemeral `GIT_ASKPASS` script when a token is supplied.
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
        Some(TempFileGuard(path))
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
