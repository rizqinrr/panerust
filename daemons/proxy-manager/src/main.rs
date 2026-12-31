use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post, put},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    path::{Path as FsPath, PathBuf},
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{process::Command, sync::Mutex};

#[derive(Clone)]
struct AppState {
    data_dir: PathBuf,
    op_lock: Arc<Mutex<()>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ProxyRoute {
    id: String,
    domain: String,
    target: String,
    label: String,
    https: bool,
    websocket: bool,
    enabled: bool,
    #[serde(default)]
    redirect_www: bool,
    created_at: u64,
}

#[derive(Debug, Deserialize)]
struct RouteInput {
    domain: String,
    target: String,
    #[serde(default)]
    label: String,
    #[serde(default = "default_true")]
    https: bool,
    #[serde(default = "default_true")]
    websocket: bool,
    #[serde(default = "default_true")]
    enabled: bool,
    #[serde(default)]
    redirect_www: bool,
}

#[derive(Debug, Deserialize)]
struct DnsCheckQuery {
    domain: String,
}

#[derive(Debug, Deserialize)]
struct LogsQuery {
    #[serde(default = "default_tail")]
    tail: u16,
    since: Option<String>,
}

#[derive(Debug, Serialize)]
struct DiscoveredTarget {
    label: String,
    target: String,
    source: String,
}

fn default_true() -> bool {
    true
}

fn default_tail() -> u16 {
    150
}

fn api_err(status: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<serde_json::Value>) {
    (status, Json(serde_json::json!({ "error": msg.into() })))
}

fn resolve_data_dir() -> PathBuf {
    for var in ["PROXY_MANAGER_DATA_DIR", "PANERUST_DATA_DIR", "PANERUST_PLUGIN_DIR"] {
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

fn validate_domain(raw: &str) -> Result<String, String> {
    let d = raw
        .trim()
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_end_matches('/')
        .to_lowercase();
    if d.is_empty() || d.len() > 253 {
        return Err("Domain must be between 1 and 253 characters.".to_string());
    }
    if !d.contains('.') || d.starts_with('.') || d.ends_with('.') || d.contains("..") {
        return Err("Enter a valid domain name (e.g. app.example.com).".to_string());
    }
    let valid = d.split('.').all(|part| {
        !part.is_empty()
            && part.len() <= 63
            && !part.starts_with('-')
            && !part.ends_with('-')
            && part.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    });
    if !valid {
        return Err("Domain contains invalid characters.".to_string());
    }
    Ok(d)
}

fn validate_target(raw: &str) -> Result<String, String> {
    let t = raw
        .trim()
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .trim_end_matches('/')
        .to_string();
    let Some((host, port_str)) = t.rsplit_once(':') else {
        return Err("Target must include host and port (e.g. 127.0.0.1:8086).".to_string());
    };
    let port: u16 = port_str
        .parse()
        .map_err(|_| "Target port must be between 1 and 65535.".to_string())?;
    if port == 0 || host.is_empty() {
        return Err("Target host and port cannot be empty.".to_string());
    }
    let host_ok = host
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'));
    if !host_ok {
        return Err("Target host contains invalid characters.".to_string());
    }
    Ok(format!("{host}:{port}"))
}

fn slug_from_domain(domain: &str) -> String {
    domain
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string()
}

fn render_caddyfile(routes: &[ProxyRoute]) -> String {
    let mut out = String::from(
        "# Managed by PaneRust Proxy Manager. Edits here are overwritten on route changes.\n{\n  admin localhost:2019\n}\n\n",
    );
    let enabled: Vec<&ProxyRoute> = routes.iter().filter(|r| r.enabled).collect();
    if enabled.is_empty() {
        out.push_str(":80 {\n  respond \"PaneRust Proxy Manager is running. Add a domain route in the panel.\" 200\n}\n");
        return out;
    }
    for r in &enabled {
        let site = if r.https {
            r.domain.clone()
        } else {
            format!("http://{}", r.domain)
        };
        out.push_str(&format!("{site} {{\n  encode zstd gzip\n"));
        if r.websocket {
            out.push_str(&format!(
                "  reverse_proxy {} {{\n    header_up X-Real-IP {{remote_host}}\n  }}\n",
                r.target
            ));
        } else {
            out.push_str(&format!(
                "  reverse_proxy {} {{\n    header_up -Upgrade\n    header_up -Connection\n  }}\n",
                r.target
            ));
        }
        out.push_str("}\n\n");
        if r.redirect_www && !r.domain.starts_with("www.") {
            let www_domain = format!("www.{}", r.domain);
            let has_explicit_www = enabled.iter().any(|other| other.domain == www_domain);
            if !has_explicit_www {
                let www_site = if r.https {
                    www_domain
                } else {
                    format!("http://{www_domain}")
                };
                let scheme = if r.https { "https" } else { "http" };
                out.push_str(&format!(
                    "{www_site} {{\n  redir {scheme}://{}{{uri}} permanent\n}}\n\n",
                    r.domain
                ));
            }
        }
    }
    out
}

fn render_compose_yaml() -> &'static str {
    "services:\n  caddy:\n    image: caddy:2-alpine\n    container_name: panerust-proxy-caddy\n    restart: unless-stopped\n    network_mode: host\n    logging:\n      driver: json-file\n      options:\n        max-size: \"10m\"\n        max-file: \"3\"\n    volumes:\n      - ./Caddyfile:/etc/caddy/Caddyfile:ro\n      - caddy_data:/data\n      - caddy_config:/config\nvolumes:\n  caddy_data:\n  caddy_config:\n"
}

async fn load_routes(data_dir: &FsPath) -> Vec<ProxyRoute> {
    let path = data_dir.join("routes.json");
    let Ok(raw) = tokio::fs::read_to_string(path).await else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

async fn persist_and_sync(data_dir: &FsPath, routes: &[ProxyRoute]) -> Result<(), String> {
    tokio::fs::create_dir_all(data_dir)
        .await
        .map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(routes).map_err(|e| e.to_string())?;
    tokio::fs::write(data_dir.join("routes.json"), json)
        .await
        .map_err(|e| e.to_string())?;
    tokio::fs::write(data_dir.join("Caddyfile"), render_caddyfile(routes))
        .await
        .map_err(|e| e.to_string())?;
    tokio::fs::write(data_dir.join("docker-compose.yml"), render_compose_yaml())
        .await
        .map_err(|e| e.to_string())?;

    if detect_caddy_status().await == "running" {
        let out = Command::new("docker")
            .args([
                "exec",
                "panerust-proxy-caddy",
                "caddy",
                "reload",
                "--config",
                "/etc/caddy/Caddyfile",
            ])
            .output()
            .await
            .map_err(|e| format!("Failed to reload Caddy: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                "Caddy reload failed".to_string()
            } else {
                err
            });
        }
    }
    Ok(())
}

async fn run_compose(data_dir: &FsPath, args: &[&str]) -> Result<String, String> {
    let out = Command::new("docker")
        .arg("compose")
        .arg("-p")
        .arg("panerust-proxy")
        .args(args)
        .current_dir(data_dir)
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

async fn detect_caddy_status() -> String {
    if let Ok(out) = Command::new("docker")
        .args([
            "ps",
            "-a",
            "--filter",
            "name=^/panerust-proxy-caddy$",
            "--format",
            "{{.State}}",
        ])
        .output()
        .await
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if text.is_empty() {
            return "not_created".to_string();
        }
        return text;
    }
    "unknown".to_string()
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({ "ok": true, "service": "panerust-proxy-manager" }))
}

async fn status(State(state): State<AppState>) -> impl IntoResponse {
    let routes = load_routes(&state.data_dir).await;
    let enabled_routes = routes.iter().filter(|r| r.enabled).count();
    let caddy_status = detect_caddy_status().await;
    Json(serde_json::json!({
        "caddy_status": caddy_status,
        "total_routes": routes.len(),
        "enabled_routes": enabled_routes,
    }))
}

async fn list_routes(State(state): State<AppState>) -> impl IntoResponse {
    Json(load_routes(&state.data_dir).await)
}

async fn create_route(
    State(state): State<AppState>,
    Json(input): Json<RouteInput>,
) -> Result<(StatusCode, Json<ProxyRoute>), (StatusCode, Json<serde_json::Value>)> {
    let domain = validate_domain(&input.domain).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let target = validate_target(&input.target).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let _guard = state.op_lock.lock().await;

    let mut routes = load_routes(&state.data_dir).await;
    if routes.iter().any(|r| r.domain == domain) {
        return Err(api_err(
            StatusCode::CONFLICT,
            format!("Domain '{domain}' already exists."),
        ));
    }
    let redirect_www = input.redirect_www && !domain.starts_with("www.");
    let route = ProxyRoute {
        id: slug_from_domain(&domain),
        domain,
        target,
        label: input.label.trim().to_string(),
        https: input.https,
        websocket: input.websocket,
        enabled: input.enabled,
        redirect_www,
        created_at: now_unix(),
    };
    routes.push(route.clone());
    persist_and_sync(&state.data_dir, &routes)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok((StatusCode::CREATED, Json(route)))
}

async fn update_route(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(input): Json<RouteInput>,
) -> Result<Json<ProxyRoute>, (StatusCode, Json<serde_json::Value>)> {
    let domain = validate_domain(&input.domain).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let target = validate_target(&input.target).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let _guard = state.op_lock.lock().await;

    let mut routes = load_routes(&state.data_dir).await;
    if routes.iter().any(|r| r.id != id && r.domain == domain) {
        return Err(api_err(
            StatusCode::CONFLICT,
            format!("Domain '{domain}' already exists."),
        ));
    }
    let Some(pos) = routes.iter().position(|r| r.id == id) else {
        return Err(api_err(StatusCode::NOT_FOUND, "Route not found."));
    };
    let redirect_www = input.redirect_www && !domain.starts_with("www.");
    routes[pos].domain = domain;
    routes[pos].target = target;
    routes[pos].label = input.label.trim().to_string();
    routes[pos].https = input.https;
    routes[pos].websocket = input.websocket;
    routes[pos].enabled = input.enabled;
    routes[pos].redirect_www = redirect_www;
    let updated = routes[pos].clone();

    persist_and_sync(&state.data_dir, &routes)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(updated))
}

async fn delete_route(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let _guard = state.op_lock.lock().await;
    let mut routes = load_routes(&state.data_dir).await;
    let before = routes.len();
    routes.retain(|r| r.id != id);
    if routes.len() == before {
        return Err(api_err(StatusCode::NOT_FOUND, "Route not found."));
    }
    persist_and_sync(&state.data_dir, &routes)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

async fn discover_targets() -> impl IntoResponse {
    let mut targets = vec![DiscoveredTarget {
        label: "PaneRust Control Panel".to_string(),
        target: "127.0.0.1:1111".to_string(),
        source: "core".to_string(),
    }];

    if let Ok(out) = Command::new("docker")
        .args(["ps", "--format", "{{.Names}}\t{{.Ports}}"])
        .output()
        .await
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        let mut seen = BTreeSet::new();
        seen.insert("127.0.0.1:1111".to_string());
        for line in text.lines() {
            let Some((name, ports)) = line.split_once('\t') else {
                continue;
            };
            if name == "panerust-proxy-caddy" {
                continue;
            }
            for seg in ports.split(',') {
                let seg = seg.trim();
                let Some((host_part, _)) = seg.split_once("->") else {
                    continue;
                };
                if let Some((_, port_str)) = host_part.rsplit_once(':')
                    && let Ok(port) = port_str.parse::<u16>()
                {
                    let t = format!("127.0.0.1:{port}");
                    if seen.insert(t.clone()) {
                        targets.push(DiscoveredTarget {
                            label: name.to_string(),
                            target: t,
                            source: "docker".to_string(),
                        });
                    }
                }
            }
        }
    }
    Json(targets)
}

fn is_cloudflare_ip(ip_str: &str) -> bool {
    let Ok(ip) = ip_str.parse::<IpAddr>() else {
        return false;
    };
    match ip {
        IpAddr::V4(v4) => {
            let u = u32::from(v4);
            let ranges: [(Ipv4Addr, u8); 14] = [
                (Ipv4Addr::new(104, 16, 0, 0), 12),
                (Ipv4Addr::new(172, 64, 0, 0), 13),
                (Ipv4Addr::new(162, 158, 0, 0), 15),
                (Ipv4Addr::new(108, 162, 192, 0), 18),
                (Ipv4Addr::new(198, 41, 128, 0), 17),
                (Ipv4Addr::new(188, 114, 96, 0), 20),
                (Ipv4Addr::new(190, 93, 240, 0), 20),
                (Ipv4Addr::new(197, 234, 240, 0), 22),
                (Ipv4Addr::new(141, 101, 64, 0), 18),
                (Ipv4Addr::new(103, 21, 244, 0), 22),
                (Ipv4Addr::new(103, 22, 200, 0), 22),
                (Ipv4Addr::new(103, 31, 4, 0), 22),
                (Ipv4Addr::new(131, 0, 72, 0), 22),
                (Ipv4Addr::new(173, 245, 48, 0), 20),
            ];
            ranges.iter().any(|(net, prefix)| {
                let mask = !0u32 << (32 - *prefix);
                (u & mask) == (u32::from(*net) & mask)
            })
        }
        IpAddr::V6(v6) => {
            let seg = v6.segments();
            matches!(
                (seg[0], seg[1]),
                (0x2606, 0x4700)
                    | (0x2400, 0xcb00)
                    | (0x2803, 0xf800)
                    | (0x2405, 0xb500)
                    | (0x2405, 0x8100)
                    | (0x2c0f, 0xf248)
            ) || (seg[0] == 0x2a06 && (seg[1] & 0xfff8) == 0x98c0)
        }
    }
}

async fn detect_public_ip() -> Option<String> {
    for url in ["https://api.ipify.org", "https://ifconfig.me/ip"] {
        if let Ok(out) = Command::new("curl")
            .args(["-4", "-fsS", "--max-time", "2", url])
            .output()
            .await
            && out.status.success()
        {
            let ip = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if ip.parse::<Ipv4Addr>().is_ok() {
                return Some(ip);
            }
        }
    }
    None
}

fn classify_dns(domain: &str, resolved: &[String], server_ip: Option<&str>) -> (&'static str, String) {
    if resolved.is_empty() {
        let hint = match server_ip {
            Some(ip) => format!("No DNS record found for {domain}. Add an A Record pointing to {ip}."),
            None => format!("No DNS record found for {domain}. Add an A Record pointing to your VPS public IP."),
        };
        return ("unresolvable", hint);
    }

    if let Some(ip) = server_ip
        && resolved.iter().any(|r| r == ip)
    {
        return (
            "match",
            format!("DNS OK: {domain} points directly to this VPS ({ip}). Ready for Auto HTTPS."),
        );
    }

    if resolved.iter().any(|r| is_cloudflare_ip(r)) {
        let target_hint = server_ip
            .map(|ip| format!(" Make sure your Cloudflare A Record points to {ip}"))
            .unwrap_or_else(|| " Make sure your Cloudflare A Record points to this VPS".to_string());
        return (
            "cloudflare",
            format!(
                "Cloudflare Proxy (orange cloud) detected.{target_hint} and set Cloudflare SSL/TLS mode to \"Full\" (or switch to \"DNS Only\" temporarily for first-time SSL issuance)."
            ),
        );
    }

    match server_ip {
        Some(ip) => (
            "mismatch",
            format!(
                "IP mismatch: {domain} currently points to {}, but this VPS public IP is {ip}. Update your DNS A Record to {ip}.",
                resolved.join(", ")
            ),
        ),
        None => (
            "unknown_host_ip",
            format!(
                "Resolved to {}. Verify that this matches your VPS public IP before enabling Auto HTTPS.",
                resolved.join(", ")
            ),
        ),
    }
}

async fn resolve_via_doh(domain: &str) -> Vec<String> {
    let mut ips = BTreeSet::new();
    for rtype in ["A", "AAAA"] {
        let url = format!("https://cloudflare-dns.com/dns-query?name={domain}&type={rtype}");
        if let Ok(out) = Command::new("curl")
            .args([
                "-fsS",
                "--max-time",
                "3",
                "-H",
                "accept: application/dns-json",
                &url,
            ])
            .output()
            .await
            && out.status.success()
            && let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout)
            && let Some(answers) = val.get("Answer").and_then(|a| a.as_array())
        {
            for ans in answers {
                let Some(data) = ans.get("data").and_then(|d| d.as_str()) else {
                    continue;
                };
                if data.parse::<IpAddr>().is_ok() {
                    ips.insert(data.to_string());
                }
            }
        }
    }
    ips.into_iter().collect()
}

async fn check_dns(
    Query(q): Query<DnsCheckQuery>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let domain = validate_domain(&q.domain).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let (doh_ips, server_ip) = tokio::join!(resolve_via_doh(&domain), detect_public_ip());
    let resolved = if !doh_ips.is_empty() {
        doh_ips
    } else {
        let mut fallback = BTreeSet::new();
        if let Ok(addrs) = tokio::net::lookup_host(format!("{domain}:80")).await {
            for addr in addrs {
                fallback.insert(addr.ip().to_string());
            }
        }
        fallback.into_iter().collect()
    };
    let (status, message) = classify_dns(&domain, &resolved, server_ip.as_deref());
    Ok(Json(serde_json::json!({
        "domain": domain,
        "resolved": !resolved.is_empty(),
        "ips": resolved,
        "server_ip": server_ip,
        "status": status,
        "message": message,
    })))
}

async fn caddy_action(
    State(state): State<AppState>,
    Path(action): Path<String>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let _guard = state.op_lock.lock().await;
    let routes = load_routes(&state.data_dir).await;
    tokio::fs::create_dir_all(&state.data_dir)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    tokio::fs::write(state.data_dir.join("Caddyfile"), render_caddyfile(&routes))
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    tokio::fs::write(state.data_dir.join("docker-compose.yml"), render_compose_yaml())
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let output = match action.as_str() {
        "start" => run_compose(&state.data_dir, &["up", "-d", "--remove-orphans"]).await,
        "stop" => run_compose(&state.data_dir, &["stop"]).await,
        "restart" => run_compose(&state.data_dir, &["restart"]).await,
        "reload" => {
            if detect_caddy_status().await == "running" {
                let out = Command::new("docker")
                    .args([
                        "exec",
                        "panerust-proxy-caddy",
                        "caddy",
                        "reload",
                        "--config",
                        "/etc/caddy/Caddyfile",
                    ])
                    .output()
                    .await
                    .map_err(|e| e.to_string())
                    .and_then(|o| {
                        if o.status.success() {
                            Ok("Caddy reloaded".to_string())
                        } else {
                            Err(String::from_utf8_lossy(&o.stderr).trim().to_string())
                        }
                    });
                out
            } else {
                run_compose(&state.data_dir, &["up", "-d", "--remove-orphans"]).await
            }
        }
        _ => return Err(api_err(StatusCode::BAD_REQUEST, "Unsupported action.")),
    }
    .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;

    Ok(Json(serde_json::json!({
        "ok": true,
        "caddy_status": detect_caddy_status().await,
        "output": output,
    })))
}

async fn get_caddyfile(State(state): State<AppState>) -> impl IntoResponse {
    let routes = load_routes(&state.data_dir).await;
    Json(serde_json::json!({ "content": render_caddyfile(&routes) }))
}

async fn get_logs(
    State(state): State<AppState>,
    Query(q): Query<LogsQuery>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if !state.data_dir.join("docker-compose.yml").exists() {
        return Ok(Json(serde_json::json!({ "logs": "Caddy container has not been started yet." })));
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
    let logs = run_compose(&state.data_dir, &args)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(serde_json::json!({ "logs": logs })))
}

#[derive(Debug, Deserialize)]
struct TunnelTokenInput {
    token: String,
}

fn normalize_tunnel_token(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let token = if let Some((_, after)) = trimmed.rsplit_once("--token ") {
        after.trim()
    } else if let Some((_, after)) = trimmed.rsplit_once("service install ") {
        after.trim()
    } else {
        trimmed
    };
    let clean = token.trim_matches(|c| c == '"' || c == '\'');
    if clean.len() < 16 || clean.chars().any(char::is_whitespace) {
        return Err("Invalid Cloudflare Tunnel token.".to_string());
    }
    Ok(clean.to_string())
}

fn render_tunnel_compose_yaml() -> &'static str {
    "services:\n  cloudflared:\n    image: cloudflare/cloudflared:latest\n    container_name: panerust-proxy-tunnel\n    restart: unless-stopped\n    network_mode: host\n    env_file:\n      - .tunnel.env\n    command: tunnel --no-autoupdate run --token ${TUNNEL_TOKEN}\n    logging:\n      driver: json-file\n      options:\n        max-size: \"10m\"\n        max-file: \"3\"\n"
}

async fn detect_tunnel_status() -> String {
    if let Ok(out) = Command::new("docker")
        .args([
            "ps",
            "-a",
            "--filter",
            "name=^/panerust-proxy-tunnel$",
            "--format",
            "{{.State}}",
        ])
        .output()
        .await
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if text.is_empty() {
            return "not_created".to_string();
        }
        return text;
    }
    "unknown".to_string()
}

async fn read_tunnel_token(data_dir: &FsPath) -> Option<String> {
    let raw = tokio::fs::read_to_string(data_dir.join(".tunnel.env")).await.ok()?;
    raw.lines()
        .find_map(|l| l.strip_prefix("TUNNEL_TOKEN="))
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

async fn run_tunnel_compose(data_dir: &FsPath, args: &[&str]) -> Result<String, String> {
    let out = Command::new("docker")
        .arg("compose")
        .arg("-f")
        .arg("tunnel-compose.yml")
        .arg("-p")
        .arg("panerust-proxy-tunnel")
        .args(args)
        .current_dir(data_dir)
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

async fn tunnel_status(State(state): State<AppState>) -> impl IntoResponse {
    let token = read_tunnel_token(&state.data_dir).await;
    let masked = token.as_ref().map(|t| {
        if t.len() <= 12 {
            "••••••••".to_string()
        } else {
            format!("{}••••{}", &t[..6], &t[t.len() - 6..])
        }
    });
    Json(serde_json::json!({
        "status": detect_tunnel_status().await,
        "has_token": token.is_some(),
        "masked_token": masked,
    }))
}

async fn save_tunnel_token(
    State(state): State<AppState>,
    Json(input): Json<TunnelTokenInput>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let token =
        normalize_tunnel_token(&input.token).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let _guard = state.op_lock.lock().await;
    tokio::fs::create_dir_all(&state.data_dir)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let env_path = state.data_dir.join(".tunnel.env");
    tokio::fs::write(&env_path, format!("TUNNEL_TOKEN={token}\n"))
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = tokio::fs::set_permissions(&env_path, std::fs::Permissions::from_mode(0o600)).await;
    }
    tokio::fs::write(
        state.data_dir.join("tunnel-compose.yml"),
        render_tunnel_compose_yaml(),
    )
    .await
    .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    run_tunnel_compose(&state.data_dir, &["up", "-d", "--force-recreate"])
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;

    Ok(Json(serde_json::json!({
        "ok": true,
        "status": detect_tunnel_status().await,
    })))
}

async fn tunnel_action(
    State(state): State<AppState>,
    Path(action): Path<String>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let _guard = state.op_lock.lock().await;
    if read_tunnel_token(&state.data_dir).await.is_none() {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Save your Cloudflare Tunnel token first.",
        ));
    }
    tokio::fs::write(
        state.data_dir.join("tunnel-compose.yml"),
        render_tunnel_compose_yaml(),
    )
    .await
    .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let output = match action.as_str() {
        "start" => run_tunnel_compose(&state.data_dir, &["up", "-d", "--remove-orphans"]).await,
        "stop" => run_tunnel_compose(&state.data_dir, &["stop"]).await,
        "restart" => run_tunnel_compose(&state.data_dir, &["restart"]).await,
        _ => return Err(api_err(StatusCode::BAD_REQUEST, "Unsupported action.")),
    }
    .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;

    Ok(Json(serde_json::json!({
        "ok": true,
        "status": detect_tunnel_status().await,
        "output": output,
    })))
}

async fn tunnel_logs(
    State(state): State<AppState>,
    Query(q): Query<LogsQuery>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if !state.data_dir.join("tunnel-compose.yml").exists() {
        return Ok(Json(serde_json::json!({ "logs": "Cloudflare Tunnel has not been started yet." })));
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
    let logs = run_tunnel_compose(&state.data_dir, &args)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(serde_json::json!({ "logs": logs })))
}

#[tokio::main]
async fn main() {
    let data_dir = resolve_data_dir();
    let _ = tokio::fs::create_dir_all(&data_dir).await;

    let state = AppState {
        data_dir,
        op_lock: Arc::new(Mutex::new(())),
    };

    let app = Router::new()
        .route("/health", get(health))
        .route("/status", get(status))
        .route("/targets", get(discover_targets))
        .route("/dns/check", get(check_dns))
        .route("/routes", get(list_routes).post(create_route))
        .route("/routes/{id}", put(update_route).delete(delete_route))
        .route("/caddy/{action}", post(caddy_action))
        .route("/caddyfile", get(get_caddyfile))
        .route("/logs", get(get_logs))
        .route("/tunnel/status", get(tunnel_status))
        .route("/tunnel/token", post(save_tunnel_token))
        .route("/tunnel/{action}", post(tunnel_action))
        .route("/tunnel/logs", get(tunnel_logs))
        .with_state(state);

    let port: u16 = std::env::var("PROXY_MANAGER_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(9925);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    println!("panerust-proxy-manager listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind proxy-manager listener");
    axum::serve(listener, app).await.expect("Server error");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domain_validation_rejects_injection_and_accepts_subdomains() {
        assert_eq!(validate_domain("https://WP.Example.COM/").unwrap(), "wp.example.com");
        assert!(validate_domain("bad domain.com").is_err());
        assert!(validate_domain("evil.com {\n respond 200").is_err());
        assert!(validate_domain("localhost").is_err());
    }

    #[test]
    fn target_validation_checks_host_port() {
        assert_eq!(validate_target("http://127.0.0.1:8086/").unwrap(), "127.0.0.1:8086");
        assert!(validate_target("127.0.0.1").is_err());
        assert!(validate_target("127.0.0.1:0").is_err());
    }

    #[test]
    fn caddyfile_renders_https_and_http_routes() {
        let routes = vec![
            ProxyRoute {
                id: "wp-example-com".into(),
                domain: "wp.example.com".into(),
                target: "127.0.0.1:8086".into(),
                label: "WordPress".into(),
                https: true,
                websocket: true,
                enabled: true,
                redirect_www: true,
                created_at: 0,
            },
            ProxyRoute {
                id: "off-example-com".into(),
                domain: "off.example.com".into(),
                target: "127.0.0.1:8080".into(),
                label: "Off".into(),
                https: true,
                websocket: true,
                enabled: false,
                redirect_www: false,
                created_at: 0,
            },
        ];
        let cfg = render_caddyfile(&routes);
        assert!(cfg.contains("wp.example.com {"));
        assert!(cfg.contains("reverse_proxy 127.0.0.1:8086"));
        assert!(cfg.contains("www.wp.example.com {\n  redir https://wp.example.com{uri} permanent"));
        assert!(!cfg.contains("off.example.com"));
    }

    #[test]
    fn dns_classification_detects_match_cloudflare_and_mismatch() {
        let (s1, _) = classify_dns("a.example.com", &["203.0.113.10".into()], Some("203.0.113.10"));
        assert_eq!(s1, "match");

        let (s2, _) = classify_dns(
            "cf.example.com",
            &["104.21.45.42".into(), "172.67.209.106".into(), "2606:4700:3030::6815:2d2a".into()],
            Some("203.0.113.10"),
        );
        assert_eq!(s2, "cloudflare");

        let (s3, _) = classify_dns("old.example.com", &["198.51.100.25".into()], Some("203.0.113.10"));
        assert_eq!(s3, "mismatch");

        let (s4, _) = classify_dns("none.example.com", &[], Some("203.0.113.10"));
        assert_eq!(s4, "unresolvable");
    }

    #[test]
    fn tunnel_token_normalizes_full_cli_and_rejects_short() {
        assert_eq!(
            normalize_tunnel_token("cloudflared.exe service install eyJhIjoiMTIzNDU2Nzg5MDEyMzQ1NjcifQ==").unwrap(),
            "eyJhIjoiMTIzNDU2Nzg5MDEyMzQ1NjcifQ=="
        );
        assert_eq!(
            normalize_tunnel_token("docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token eyJhIjoiMTIzNDU2Nzg5MDEyMzQ1NjcifQ==").unwrap(),
            "eyJhIjoiMTIzNDU2Nzg5MDEyMzQ1NjcifQ=="
        );
        assert!(normalize_tunnel_token("short").is_err());
    }
}
