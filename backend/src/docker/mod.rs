use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
    time::{Duration, Instant},
};

use bollard::{
    Docker,
    container::LogOutput,
    query_parameters::{
        ListContainersOptionsBuilder, LogsOptionsBuilder, RestartContainerOptionsBuilder,
        StatsOptionsBuilder, StopContainerOptionsBuilder,
    },
};
use futures_util::{Stream, StreamExt, stream};
use serde::Serialize;
use tokio::sync::{Mutex, OwnedSemaphorePermit, Semaphore};

use crate::error::AppError;

const STATS_CACHE_TTL: Duration = Duration::from_secs(4);
const MAX_CONCURRENT_LOG_STREAMS: usize = 2;
const MAX_CONCURRENT_STATS_CALLS: usize = 3;

#[derive(Debug, Clone, Serialize)]
pub struct ContainerInfo {
    pub id: String,
    pub short_id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub status: String,
    pub ports: Vec<String>,
    pub public_ports: Vec<u16>,
    pub compose_project: Option<String>,
    pub protected: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiscoveredDockerConfig {
    pub containers: Vec<ContainerInfo>,
    pub suggested_apps: Vec<crate::config::AppLink>,
    pub suggested_protected: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContainerStat {
    pub id: String,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub memory_limit_bytes: u64,
    pub memory_percent: f64,
}

struct StatsCache {
    fetched_at: Instant,
    items: HashMap<String, ContainerStat>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppResourceUsage {
    pub matched_containers: usize,
    pub running_containers: usize,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub memory_percent_of_host: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppsUsageResponse {
    pub docker_available: bool,
    pub usage: HashMap<String, AppResourceUsage>,
}

/// Deep module wrapping `bollard` (`pipe`-only) with stats caching and log stream capping.
pub struct DockerService {
    stats_cache: Mutex<Option<StatsCache>>,
    log_semaphore: Arc<Semaphore>,
}

impl DockerService {
    pub fn new() -> Self {
        Self {
            stats_cache: Mutex::new(None),
            log_semaphore: Arc::new(Semaphore::new(MAX_CONCURRENT_LOG_STREAMS)),
        }
    }

    fn client(&self) -> Result<Docker, AppError> {
        if !std::path::Path::new("/var/run/docker.sock").exists() {
            return Err(AppError::ServiceUnavailable(
                "Docker daemon sedang mati (/var/run/docker.sock tidak ditemukan).".to_string(),
            ));
        }
        Docker::connect_with_socket_defaults().map_err(|e| {
            AppError::ServiceUnavailable(format!(
                "Docker daemon tidak dapat dihubungi melalui /var/run/docker.sock: {e}"
            ))
        })
    }

    pub async fn list_containers(
        &self,
        protected_names: &[String],
    ) -> Result<Vec<ContainerInfo>, AppError> {
        let docker = self.client()?;
        let protected_set: HashSet<&str> = protected_names.iter().map(String::as_str).collect();

        let opts = ListContainersOptionsBuilder::default().all(true).build();
        let summaries = docker.list_containers(Some(opts)).await.map_err(|e| {
            AppError::ServiceUnavailable(format!("Gagal mengambil daftar container Docker: {e}"))
        })?;

        let mut list: Vec<ContainerInfo> = summaries
            .into_iter()
            .map(|c| {
                let id = c.id.unwrap_or_default();
                let short_id: String = id.chars().take(12).collect();
                let name = c
                    .names
                    .and_then(|mut n| n.drain(..).next())
                    .map(|n| n.trim_start_matches('/').to_string())
                    .unwrap_or_else(|| short_id.clone());
                let image = c.image.unwrap_or_else(|| "-".to_string());
                let state = c
                    .state
                    .map(|s| s.to_string().to_lowercase())
                    .unwrap_or_else(|| "unknown".to_string());
                let status = c.status.unwrap_or_else(|| state.clone());
                let mut seen_ports = HashSet::new();
                let mut ports = Vec::new();
                let mut public_ports = Vec::new();
                for p in c.ports.unwrap_or_default() {
                    if let Some(pub_port) = p.public_port {
                        if !public_ports.contains(&pub_port) {
                            public_ports.push(pub_port);
                        }
                    }
                    let label = match p.public_port {
                        Some(pub_port) => {
                            format!("{}:{}->{}", p.ip.unwrap_or_default(), pub_port, p.private_port)
                                .trim_start_matches(':')
                                .to_string()
                        }
                        None => format!(
                            "{}/{}",
                            p.private_port,
                            p.typ.map(|t| t.to_string()).unwrap_or_else(|| "tcp".to_string())
                        ),
                    };
                    if seen_ports.insert(label.clone()) {
                        ports.push(label);
                    }
                }
                let compose_project = c
                    .labels
                    .as_ref()
                    .and_then(|labels| labels.get("com.docker.compose.project"))
                    .cloned()
                    .filter(|s| !s.trim().is_empty());
                let protected = protected_set.contains(name.as_str());

                ContainerInfo {
                    id,
                    short_id,
                    name,
                    image,
                    state,
                    status,
                    ports,
                    public_ports,
                    compose_project,
                    protected,
                }
            })
            .collect();

        list.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(list)
    }

    pub async fn get_stats_cached(&self) -> Result<HashMap<String, ContainerStat>, AppError> {
        {
            let guard = self.stats_cache.lock().await;
            if let Some(ref cache) = *guard {
                if cache.fetched_at.elapsed() < STATS_CACHE_TTL {
                    return Ok(cache.items.clone());
                }
            }
        }

        let docker = self.client()?;
        let opts = ListContainersOptionsBuilder::default().all(false).build();
        let running = docker.list_containers(Some(opts)).await.map_err(|e| {
            AppError::ServiceUnavailable(format!("Gagal mengambil container aktif: {e}"))
        })?;

        let ids: Vec<String> = running.into_iter().filter_map(|c| c.id).collect();
        let sem = Arc::new(Semaphore::new(MAX_CONCURRENT_STATS_CALLS));

        let results: Vec<Option<ContainerStat>> = stream::iter(ids)
            .map(|id| {
                let docker = docker.clone();
                let sem = sem.clone();
                async move {
                    let _permit = sem.acquire().await.ok()?;
                    let stats_opts = StatsOptionsBuilder::default()
                        .stream(false)
                        .one_shot(true)
                        .build();
                    let mut st = docker.stats(&id, Some(stats_opts));
                    let item = st.next().await?.ok()?;
                    Some(compute_stat(id, item))
                }
            })
            .buffer_unordered(MAX_CONCURRENT_STATS_CALLS)
            .collect()
            .await;

        let mut map = HashMap::new();
        for stat in results.into_iter().flatten() {
            map.insert(stat.id.clone(), stat);
        }

        let mut guard = self.stats_cache.lock().await;
        *guard = Some(StatsCache {
            fetched_at: Instant::now(),
            items: map.clone(),
        });
        Ok(map)
    }

    pub async fn perform_action(&self, id: &str, action: &str) -> Result<(), AppError> {
        let docker = self.client()?;
        match action {
            "start" => {
                docker
                    .start_container(id, None)
                    .await
                    .map_err(|e| AppError::BadRequest(format!("Gagal start container: {e}")))?;
            }
            "stop" => {
                let opts = StopContainerOptionsBuilder::default().t(15).build();
                docker
                    .stop_container(id, Some(opts))
                    .await
                    .map_err(|e| AppError::BadRequest(format!("Gagal stop container: {e}")))?;
            }
            "restart" => {
                let opts = RestartContainerOptionsBuilder::default().t(15).build();
                docker
                    .restart_container(id, Some(opts))
                    .await
                    .map_err(|e| AppError::BadRequest(format!("Gagal restart container: {e}")))?;
            }
            _ => {
                return Err(AppError::BadRequest(format!(
                    "Aksi tidak dikenali: {action}. Gunakan start, stop, atau restart."
                )));
            }
        }

        // Invalidate stats cache so UI reflects updated container state promptly.
        let mut guard = self.stats_cache.lock().await;
        *guard = None;
        Ok(())
    }

    pub fn stream_logs(
        &self,
        id: &str,
        tail: usize,
    ) -> Result<
        (
            OwnedSemaphorePermit,
            impl Stream<Item = Result<String, bollard::errors::Error>> + Send + 'static + use<>,
        ),
        AppError,
    > {
        let docker = self.client()?;
        let permit = self.log_semaphore.clone().try_acquire_owned().map_err(|_| {
            AppError::TooManyRequests {
                message: "Maksimal 2 live logs aktif bersamaan. Tutup jendela log lain dulu."
                    .to_string(),
                retry_after_secs: 5,
            }
        })?;

        let tail_str = tail.clamp(10, 1000).to_string();
        let opts = LogsOptionsBuilder::default()
            .stdout(true)
            .stderr(true)
            .follow(true)
            .timestamps(true)
            .tail(&tail_str)
            .build();

        let id_owned = id.to_string();
        let stream = docker.logs(&id_owned, Some(opts)).map(|res| {
            res.map(|output| match output {
                LogOutput::StdOut { message }
                | LogOutput::StdErr { message }
                | LogOutput::Console { message }
                | LogOutput::StdIn { message } => {
                    String::from_utf8_lossy(&message).trim_end_matches('\n').to_string()
                }
            })
        });

        Ok((permit, stream))
    }

    /// Aggregate live CPU and RAM usage per app configured in `apps.json`.
    /// Returns `docker_available: false` cleanly instead of 503 when Docker is offline.
    pub async fn apps_usage(
        &self,
        apps: &[crate::config::AppLink],
        host_total_memory_bytes: u64,
    ) -> AppsUsageResponse {
        let Ok(containers) = self.list_containers(&[]).await else {
            return AppsUsageResponse {
                docker_available: false,
                usage: HashMap::new(),
            };
        };

        let stats_map = self.get_stats_cached().await.unwrap_or_default();
        let mut usage = HashMap::new();

        for app in apps {
            let matchers: Vec<String> = if app.containers.is_empty() {
                let slug = app.name.to_lowercase().replace(' ', "_");
                let slug_dash = app.name.to_lowercase().replace(' ', "-");
                vec![slug, slug_dash]
            } else {
                app.containers.iter().map(|s| s.to_lowercase()).collect()
            };

            let mut matched = 0usize;
            let mut running = 0usize;
            let mut total_cpu = 0.0f64;
            let mut total_mem = 0u64;

            for c in &containers {
                let cname = c.name.to_lowercase();
                let is_match = matchers
                    .iter()
                    .any(|m| cname == *m || cname.starts_with(m) || cname.contains(m));
                if !is_match {
                    continue;
                }
                matched += 1;
                if c.state == "running" {
                    running += 1;
                    if let Some(st) = stats_map.get(&c.id) {
                        total_cpu += st.cpu_percent;
                        total_mem = total_mem.saturating_add(st.memory_used_bytes);
                    }
                }
            }

            let mem_pct = if host_total_memory_bytes > 0 {
                ((total_mem as f64 / host_total_memory_bytes as f64) * 1000.0).round() / 10.0
            } else {
                0.0
            };

            usage.insert(
                app.name.clone(),
                AppResourceUsage {
                    matched_containers: matched,
                    running_containers: running,
                    cpu_percent: (total_cpu * 10.0).round() / 10.0,
                    memory_used_bytes: total_mem,
                    memory_percent_of_host: mem_pct,
                },
            );
        }

        AppsUsageResponse {
            docker_available: true,
            usage,
        }
    }

    /// Auto-discover grouped apps & critical database/infra protected containers from Docker.
    pub async fn discover_services(&self, lan_ip: &str) -> Result<DiscoveredDockerConfig, AppError> {
        let containers = self.list_containers(&[]).await?;
        Ok(build_discovery(&containers, lan_ip))
    }
}

const DB_INFRA_PORTS: &[u16] = &[5432, 3306, 6379, 27017, 5672, 11211, 9042];
const PROTECTED_KEYWORDS: &[&str] = &[
    "postgres",
    "postgresql",
    "mysql",
    "mariadb",
    "redis",
    "valkey",
    "mongo",
    "database",
    "sqlite",
    "traefik",
    "caddy",
    "nginx-proxy",
];

fn is_likely_protected(name: &str, image: &str) -> bool {
    let n = name.to_lowercase();
    let img = image.to_lowercase();
    PROTECTED_KEYWORDS
        .iter()
        .any(|kw| n.contains(kw) || img.contains(kw))
        || n.ends_with("_db")
        || n.ends_with("-db")
}

fn title_case(raw: &str) -> String {
    raw.split(['_', '-', ' '])
        .filter(|s| !s.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn build_discovery(containers: &[ContainerInfo], lan_ip: &str) -> DiscoveredDockerConfig {
    let mut groups: std::collections::BTreeMap<String, Vec<&ContainerInfo>> =
        std::collections::BTreeMap::new();
    let mut suggested_protected = Vec::new();

    for c in containers {
        if is_likely_protected(&c.name, &c.image) {
            suggested_protected.push(c.name.clone());
        }
        let key = c
            .compose_project
            .clone()
            .unwrap_or_else(|| c.name.split(['_', '-']).next().unwrap_or(&c.name).to_string());
        groups.entry(key).or_default().push(c);
    }

    let mut suggested_apps = Vec::new();
    for (group_key, members) in groups {
        let mut web_port: Option<u16> = None;
        let mut fallback_port: Option<u16> = None;
        for m in &members {
            for &port in &m.public_ports {
                if !DB_INFRA_PORTS.contains(&port) && web_port.is_none() {
                    web_port = Some(port);
                }
                if fallback_port.is_none() {
                    fallback_port = Some(port);
                }
            }
        }
        let chosen_port = web_port.or(fallback_port);
        let url = match chosen_port {
            Some(80) => format!("http://{lan_ip}"),
            Some(443) => format!("https://{lan_ip}"),
            Some(p) => format!("http://{lan_ip}:{p}"),
            None => format!("http://{lan_ip}"),
        };

        let container_names: Vec<String> = members.iter().map(|m| m.name.clone()).collect();
        let description = if members.len() == 1 {
            format!("Docker: {}", members[0].image)
        } else {
            format!("Docker stack ({} container)", members.len())
        };

        suggested_apps.push(crate::config::AppLink {
            name: title_case(&group_key),
            description,
            url,
            tag: "Docker".to_string(),
            containers: container_names,
        });
    }

    DiscoveredDockerConfig {
        containers: containers.to_vec(),
        suggested_apps,
        suggested_protected,
    }
}

fn compute_stat(id: String, raw: bollard::models::ContainerStatsResponse) -> ContainerStat {
    let cpu_percent = match (raw.cpu_stats.as_ref(), raw.precpu_stats.as_ref()) {
        (Some(cpu), Some(pre)) => {
            let cur_total = cpu
                .cpu_usage
                .as_ref()
                .and_then(|u| u.total_usage)
                .unwrap_or(0);
            let pre_total = pre
                .cpu_usage
                .as_ref()
                .and_then(|u| u.total_usage)
                .unwrap_or(0);
            let cur_sys = cpu.system_cpu_usage.unwrap_or(0);
            let pre_sys = pre.system_cpu_usage.unwrap_or(0);
            let cpu_delta = cur_total.saturating_sub(pre_total) as f64;
            let sys_delta = cur_sys.saturating_sub(pre_sys) as f64;
            let online = cpu.online_cpus.unwrap_or(1).max(1) as f64;
            if sys_delta > 0.0 && cpu_delta > 0.0 {
                ((cpu_delta / sys_delta) * online * 1000.0).round() / 10.0
            } else {
                0.0
            }
        }
        _ => 0.0,
    };

    let (mem_used, mem_limit) = match raw.memory_stats.as_ref() {
        Some(m) => {
            let usage = m.usage.unwrap_or(0);
            let cache = m
                .stats
                .as_ref()
                .and_then(|s| s.get("inactive_file").or_else(|| s.get("cache")))
                .copied()
                .unwrap_or(0);
            (usage.saturating_sub(cache), m.limit.unwrap_or(0))
        }
        None => (0, 0),
    };

    let mem_pct = if mem_limit > 0 {
        ((mem_used as f64 / mem_limit as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    ContainerStat {
        id,
        cpu_percent,
        memory_used_bytes: mem_used,
        memory_limit_bytes: mem_limit,
        memory_percent: mem_pct,
    }
}
