mod discovery;

use std::{
    collections::{HashMap, HashSet, VecDeque},
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use bollard::{
    Docker,
    container::LogOutput,
    query_parameters::{
        ListContainersOptionsBuilder, LogsOptionsBuilder, PruneBuildOptionsBuilder,
        PruneImagesOptionsBuilder, RemoveContainerOptionsBuilder, RestartContainerOptionsBuilder,
        StatsOptionsBuilder, StopContainerOptionsBuilder,
    },
};
use futures_util::{Stream, StreamExt, stream};
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, OwnedSemaphorePermit, Semaphore};

use crate::error::AppError;

pub use discovery::{AppsUsageResponse, DiscoveredDockerConfig};

const STATS_CACHE_TTL: Duration = Duration::from_secs(8);
const MAX_CONCURRENT_LOG_STREAMS: usize = 2;
const MAX_CONCURRENT_STATS_CALLS: usize = 3;
const MAX_HISTORY_POINTS: usize = 40;

#[derive(Debug, Clone, Serialize)]
pub struct ContainerInfo {
    pub id: String,
    pub short_id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub status: String,
    pub health: String,
    pub size_bytes: u64,
    pub ports: Vec<String>,
    pub public_ports: Vec<u16>,
    pub compose_project: Option<String>,
    pub protected: bool,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub panerust_labels: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContainerStat {
    pub id: String,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub memory_limit_bytes: u64,
    pub memory_percent: f64,
    pub net_rx_bytes: u64,
    pub net_tx_bytes: u64,
    pub net_bytes_per_sec: u64,
    pub updated_epoch: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContainerHistoryPoint {
    pub epoch: u64,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub net_bytes_per_sec: u64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct DockerDiskCategory {
    pub total_count: u64,
    pub active_count: u64,
    pub total_bytes: u64,
    pub reclaimable_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DockerImageDiskItem {
    pub id: String,
    pub tag: String,
    pub size_bytes: u64,
    pub in_use: bool,
    pub dangling: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DockerVolumeDiskItem {
    pub name: String,
    pub driver: String,
    pub size_bytes: u64,
    pub in_use: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DockerBuildCacheItem {
    pub id: String,
    pub description: String,
    pub cache_type: String,
    pub size_bytes: u64,
    pub in_use: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DockerContainerDiskItem {
    pub name: String,
    pub image: String,
    pub state: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct DockerDiskUsage {
    pub images: DockerDiskCategory,
    pub build_cache: DockerDiskCategory,
    pub containers: DockerDiskCategory,
    pub volumes: DockerDiskCategory,
    pub total_reclaimable_bytes: u64,
    pub image_items: Vec<DockerImageDiskItem>,
    pub build_cache_items: Vec<DockerBuildCacheItem>,
    pub container_items: Vec<DockerContainerDiskItem>,
    pub volume_items: Vec<DockerVolumeDiskItem>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DockerPruneRequest {
    #[serde(default)]
    pub build_cache: bool,
    /// "none" | "dangling" | "all"
    #[serde(default = "default_prune_images_mode")]
    pub images: String,
    #[serde(default)]
    pub stopped_containers: bool,
}

fn default_prune_images_mode() -> String {
    "none".to_string()
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct DockerPruneResult {
    pub reclaimed_bytes: u64,
    pub images_deleted: usize,
    pub caches_deleted: usize,
    pub containers_deleted: usize,
}

struct StatsCache {
    fetched_at: Instant,
    items: HashMap<String, ContainerStat>,
}

struct SizeCache {
    fetched_at: Instant,
    sizes: HashMap<String, u64>,
}

/// Deep module wrapping `bollard` (`pipe`-only) with stats caching and log stream capping.
pub struct DockerService {
    stats_cache: Mutex<Option<StatsCache>>,
    size_cache: Mutex<Option<SizeCache>>,
    history: Mutex<HashMap<String, VecDeque<ContainerHistoryPoint>>>,
    log_semaphore: Arc<Semaphore>,
}

impl DockerService {
    pub fn new() -> Self {
        Self {
            stats_cache: Mutex::new(None),
            size_cache: Mutex::new(None),
            history: Mutex::new(HashMap::new()),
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
                let health = parse_container_health(&status);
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
                        Some(pub_port) => format!(
                            "{}:{}->{}",
                            p.ip.unwrap_or_default(),
                            pub_port,
                            p.private_port
                        )
                        .trim_start_matches(':')
                        .to_string(),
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
                let panerust_labels: HashMap<String, String> = c
                    .labels
                    .as_ref()
                    .map(|labels| {
                        labels
                            .iter()
                            .filter(|(k, _)| k.starts_with("panerust."))
                            .map(|(k, v)| (k.clone(), v.clone()))
                            .collect()
                    })
                    .unwrap_or_default();
                let protected = protected_set.contains(name.as_str());

                ContainerInfo {
                    id,
                    short_id,
                    name,
                    image,
                    state,
                    status,
                    health,
                    size_bytes: c
                        .size_root_fs
                        .or(c.size_rw)
                        .and_then(|v| u64::try_from(v).ok())
                        .unwrap_or(0),
                    ports,
                    public_ports,
                    compose_project,
                    protected,
                    panerust_labels,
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

        let now_epoch = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        let mut guard = self.stats_cache.lock().await;
        let prev_elapsed = guard
            .as_ref()
            .map(|c| c.fetched_at.elapsed().as_secs_f64())
            .unwrap_or(0.0);
        let prev_items = guard.as_ref().map(|c| c.items.clone());

        let mut map = HashMap::new();
        for mut stat in results.into_iter().flatten() {
            stat.updated_epoch = now_epoch;
            if let (Some(prev_map), true) = (prev_items.as_ref(), prev_elapsed > 0.2) {
                if let Some(prev) = prev_map.get(&stat.id) {
                    let cur_net = stat.net_rx_bytes.saturating_add(stat.net_tx_bytes);
                    let old_net = prev.net_rx_bytes.saturating_add(prev.net_tx_bytes);
                    stat.net_bytes_per_sec =
                        (cur_net.saturating_sub(old_net) as f64 / prev_elapsed).round() as u64;
                }
            }
            map.insert(stat.id.clone(), stat);
        }

        *guard = Some(StatsCache {
            fetched_at: Instant::now(),
            items: map.clone(),
        });
        drop(guard);

        let mut hist = self.history.lock().await;
        for (id, stat) in &map {
            let entry = hist.entry(id.clone()).or_default();
            entry.push_back(ContainerHistoryPoint {
                epoch: stat.updated_epoch,
                cpu_percent: stat.cpu_percent,
                memory_used_bytes: stat.memory_used_bytes,
                net_bytes_per_sec: stat.net_bytes_per_sec,
            });
            while entry.len() > MAX_HISTORY_POINTS {
                entry.pop_front();
            }
        }
        Ok(map)
    }

    pub async fn get_container_history(&self, id: &str) -> Vec<ContainerHistoryPoint> {
        let hist = self.history.lock().await;
        hist.get(id)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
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
            "remove" => {
                let opts = RemoveContainerOptionsBuilder::default()
                    .force(true)
                    .v(false)
                    .build();
                docker
                    .remove_container(id, Some(opts))
                    .await
                    .map_err(|e| AppError::BadRequest(format!("Gagal menghapus container: {e}")))?;
                let mut hist = self.history.lock().await;
                hist.remove(id);
            }
            _ => {
                return Err(AppError::BadRequest(format!(
                    "Aksi tidak dikenali: {action}. Gunakan start, stop, restart, atau remove."
                )));
            }
        }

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

    pub async fn get_container_sizes_cached(&self) -> HashMap<String, u64> {
        {
            let guard = self.size_cache.lock().await;
            if let Some(ref cache) = *guard {
                if cache.fetched_at.elapsed() < Duration::from_secs(60) {
                    return cache.sizes.clone();
                }
            }
        }
        let Ok(docker) = self.client() else {
            return HashMap::new();
        };
        let opts = ListContainersOptionsBuilder::default()
            .all(true)
            .size(true)
            .build();
        let Ok(summaries) = docker.list_containers(Some(opts)).await else {
            return HashMap::new();
        };
        let mut sizes = HashMap::new();
        for c in summaries {
            if let Some(id) = c.id {
                let sz = c
                    .size_root_fs
                    .or(c.size_rw)
                    .and_then(|v| u64::try_from(v).ok())
                    .unwrap_or(0);
                sizes.insert(id, sz);
            }
        }
        let mut guard = self.size_cache.lock().await;
        *guard = Some(SizeCache {
            fetched_at: Instant::now(),
            sizes: sizes.clone(),
        });
        sizes
    }

    pub async fn apps_usage(
        &self,
        apps: &[crate::config::AppLink],
        host_total_memory_bytes: u64,
    ) -> AppsUsageResponse {
        let Ok(mut containers) = self.list_containers(&[]).await else {
            return AppsUsageResponse {
                docker_available: false,
                usage: HashMap::new(),
            };
        };
        let sizes = self.get_container_sizes_cached().await;
        for c in &mut containers {
            if let Some(&sz) = sizes.get(&c.id) {
                c.size_bytes = sz;
            }
        }
        let stats_map = self.get_stats_cached().await.unwrap_or_default();
        discovery::aggregate_apps_usage(apps, &containers, &stats_map, host_total_memory_bytes)
    }

    pub async fn discover_services(&self, lan_ip: &str) -> Result<DiscoveredDockerConfig, AppError> {
        let containers = self.list_containers(&[]).await?;
        Ok(discovery::build_discovery(&containers, lan_ip))
    }

    pub async fn disk_usage(&self) -> Result<DockerDiskUsage, AppError> {
        let docker = self.client()?;
        let raw = docker
            .df(None)
            .await
            .map_err(|e| AppError::ServiceUnavailable(format!("Failed to read Docker disk usage: {e}")))?;

        let mut image_items = Vec::new();
        let images = raw
            .image_usage
            .map(|u| {
                if let Some(items) = u.items {
                    image_items = parse_image_disk_items(&items);
                }
                DockerDiskCategory {
                    total_count: u.total_count.unwrap_or(0).max(0) as u64,
                    active_count: u.active_count.unwrap_or(0).max(0) as u64,
                    total_bytes: u.total_size.unwrap_or(0).max(0) as u64,
                    reclaimable_bytes: u.reclaimable.unwrap_or(0).max(0) as u64,
                }
            })
            .unwrap_or_default();

        let mut build_cache_items = Vec::new();
        let build_cache = raw
            .build_cache_usage
            .map(|u| {
                if let Some(items) = u.items {
                    build_cache_items = parse_build_cache_items(&items);
                }
                DockerDiskCategory {
                    total_count: u.total_count.unwrap_or(0).max(0) as u64,
                    active_count: u.active_count.unwrap_or(0).max(0) as u64,
                    total_bytes: u.total_size.unwrap_or(0).max(0) as u64,
                    reclaimable_bytes: u.reclaimable.unwrap_or(0).max(0) as u64,
                }
            })
            .unwrap_or_default();

        let mut container_items = Vec::new();
        let containers = raw
            .container_usage
            .map(|u| {
                if let Some(items) = u.items {
                    container_items = parse_container_disk_items(&items);
                }
                DockerDiskCategory {
                    total_count: u.total_count.unwrap_or(0).max(0) as u64,
                    active_count: u.active_count.unwrap_or(0).max(0) as u64,
                    total_bytes: u.total_size.unwrap_or(0).max(0) as u64,
                    reclaimable_bytes: u.reclaimable.unwrap_or(0).max(0) as u64,
                }
            })
            .unwrap_or_default();

        let mut volume_items = Vec::new();
        let volumes = raw
            .volume_usage
            .map(|u| {
                if let Some(items) = u.items {
                    volume_items = parse_volume_disk_items(&items);
                }
                DockerDiskCategory {
                    total_count: u.total_count.unwrap_or(0).max(0) as u64,
                    active_count: u.active_count.unwrap_or(0).max(0) as u64,
                    total_bytes: u.total_size.unwrap_or(0).max(0) as u64,
                    reclaimable_bytes: u.reclaimable.unwrap_or(0).max(0) as u64,
                }
            })
            .unwrap_or_default();

        let total_reclaimable_bytes = images
            .reclaimable_bytes
            .saturating_add(build_cache.reclaimable_bytes)
            .saturating_add(containers.reclaimable_bytes);

        Ok(DockerDiskUsage {
            images,
            build_cache,
            containers,
            volumes,
            total_reclaimable_bytes,
            image_items,
            build_cache_items,
            container_items,
            volume_items,
        })
    }

    pub async fn prune_disk(
        &self,
        req: &DockerPruneRequest,
        protected_names: &[String],
    ) -> Result<DockerPruneResult, AppError> {
        let images_mode = req.images.trim().to_ascii_lowercase();
        if !matches!(images_mode.as_str(), "none" | "dangling" | "all") {
            return Err(AppError::BadRequest(
                "Invalid images prune mode. Expected 'none', 'dangling', or 'all'.".to_string(),
            ));
        }
        if !req.build_cache && !req.stopped_containers && images_mode == "none" {
            return Err(AppError::BadRequest(
                "Select at least one cleanup category.".to_string(),
            ));
        }

        let docker = self.client()?;
        let mut result = DockerPruneResult::default();

        // 1. Prune stopped containers first so newly unreferenced images can also be reclaimed.
        if req.stopped_containers {
            let protected_set: HashSet<&str> = protected_names.iter().map(String::as_str).collect();
            let all_containers = self.list_containers(protected_names).await?;
            let has_protected_stopped = all_containers
                .iter()
                .any(|c| c.state != "running" && protected_set.contains(c.name.as_str()));

            if has_protected_stopped {
                for c in all_containers
                    .into_iter()
                    .filter(|c| c.state != "running" && !protected_set.contains(c.name.as_str()))
                {
                    let opts = RemoveContainerOptionsBuilder::default()
                        .force(false)
                        .v(false)
                        .build();
                    if docker.remove_container(&c.id, Some(opts)).await.is_ok() {
                        result.containers_deleted += 1;
                    }
                }
            } else {
                let pruned = docker
                    .prune_containers(None)
                    .await
                    .map_err(|e| AppError::Internal(format!("Failed to prune containers: {e}")))?;
                result.containers_deleted =
                    pruned.containers_deleted.map(|v| v.len()).unwrap_or(0);
                result.reclaimed_bytes = result
                    .reclaimed_bytes
                    .saturating_add(pruned.space_reclaimed.unwrap_or(0).max(0) as u64);
            }
        }

        // 2. Prune images (dangling only or all unused).
        if images_mode != "none" {
            let mut filters: HashMap<&str, Vec<&str>> = HashMap::new();
            filters.insert(
                "dangling",
                vec![if images_mode == "dangling" { "true" } else { "false" }],
            );
            let opts = PruneImagesOptionsBuilder::new().filters(&filters).build();
            let pruned = docker
                .prune_images(Some(opts))
                .await
                .map_err(|e| AppError::Internal(format!("Failed to prune images: {e}")))?;
            result.images_deleted = pruned.images_deleted.map(|v| v.len()).unwrap_or(0);
            result.reclaimed_bytes = result
                .reclaimed_bytes
                .saturating_add(pruned.space_reclaimed.unwrap_or(0).max(0) as u64);
        }

        // 3. Prune build cache.
        if req.build_cache {
            let opts = PruneBuildOptionsBuilder::new().all(true).build();
            let pruned = docker
                .prune_build(Some(opts))
                .await
                .map_err(|e| AppError::Internal(format!("Failed to prune build cache: {e}")))?;
            result.caches_deleted = pruned.caches_deleted.map(|v| v.len()).unwrap_or(0);
            result.reclaimed_bytes = result
                .reclaimed_bytes
                .saturating_add(pruned.space_reclaimed.unwrap_or(0).max(0) as u64);
        }

        *self.size_cache.lock().await = None;
        Ok(result)
    }
}

fn compute_stat(id: String, raw: bollard::models::ContainerStatsResponse) -> ContainerStat {
    let cpu_percent = match (raw.cpu_stats.as_ref(), raw.precpu_stats.as_ref()) {
        (Some(cpu), Some(pre)) => {
            let cur_total = cpu.cpu_usage.as_ref().and_then(|u| u.total_usage).unwrap_or(0);
            let pre_total = pre.cpu_usage.as_ref().and_then(|u| u.total_usage).unwrap_or(0);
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

    let (net_rx, net_tx) = raw
        .networks
        .as_ref()
        .map(|nets| {
            nets.values().fold((0u64, 0u64), |(rx, tx), n| {
                (
                    rx.saturating_add(n.rx_bytes.unwrap_or(0)),
                    tx.saturating_add(n.tx_bytes.unwrap_or(0)),
                )
            })
        })
        .unwrap_or((0, 0));

    ContainerStat {
        id,
        cpu_percent,
        memory_used_bytes: mem_used,
        memory_limit_bytes: mem_limit,
        memory_percent: mem_pct,
        net_rx_bytes: net_rx,
        net_tx_bytes: net_tx,
        net_bytes_per_sec: 0,
        updated_epoch: 0,
    }
}

fn parse_container_health(status: &str) -> String {
    let lower = status.to_lowercase();
    if lower.contains("(unhealthy)") {
        "Unhealthy".to_string()
    } else if lower.contains("(healthy)") {
        "Healthy".to_string()
    } else if lower.contains("(health: starting)") {
        "Starting".to_string()
    } else {
        "None".to_string()
    }
}

fn short_sha_id(raw: &str) -> String {
    let trimmed = raw.strip_prefix("sha256:").unwrap_or(raw);
    trimmed.chars().take(12).collect()
}

fn parse_image_disk_items(items: &[serde_json::Value]) -> Vec<DockerImageDiskItem> {
    let mut out: Vec<DockerImageDiskItem> = items
        .iter()
        .map(|v| {
            let id = short_sha_id(v.get("Id").and_then(|x| x.as_str()).unwrap_or(""));
            let tags: Vec<&str> = v
                .get("RepoTags")
                .and_then(|x| x.as_array())
                .map(|arr| arr.iter().filter_map(|s| s.as_str()).collect())
                .unwrap_or_default();
            let first_tag = tags.first().copied().unwrap_or("<none>:<none>");
            let dangling = tags.is_empty() || first_tag == "<none>:<none>";
            let tag = if dangling {
                "<none>".to_string()
            } else {
                first_tag.to_string()
            };
            let containers = v.get("Containers").and_then(|x| x.as_i64()).unwrap_or(0);
            let size_bytes = v.get("Size").and_then(|x| x.as_i64()).unwrap_or(0).max(0) as u64;
            DockerImageDiskItem {
                id,
                tag,
                size_bytes,
                in_use: containers > 0,
                dangling,
            }
        })
        .collect();
    out.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    out
}

fn parse_build_cache_items(items: &[serde_json::Value]) -> Vec<DockerBuildCacheItem> {
    let mut out: Vec<DockerBuildCacheItem> = items
        .iter()
        .filter_map(|v| {
            let size_bytes = v.get("Size").and_then(|x| x.as_i64()).unwrap_or(0).max(0) as u64;
            if size_bytes == 0 {
                return None;
            }
            let id = short_sha_id(v.get("ID").and_then(|x| x.as_str()).unwrap_or(""));
            let description = v
                .get("Description")
                .and_then(|x| x.as_str())
                .unwrap_or("(layer)")
                .trim()
                .to_string();
            let cache_type = v
                .get("Type")
                .and_then(|x| x.as_str())
                .unwrap_or("regular")
                .to_string();
            let in_use = v.get("InUse").and_then(|x| x.as_bool()).unwrap_or(false);
            Some(DockerBuildCacheItem {
                id,
                description,
                cache_type,
                size_bytes,
                in_use,
            })
        })
        .collect();
    out.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    out.truncate(15);
    out
}

fn parse_container_disk_items(items: &[serde_json::Value]) -> Vec<DockerContainerDiskItem> {
    let mut out: Vec<DockerContainerDiskItem> = items
        .iter()
        .map(|v| {
            let name = v
                .get("Names")
                .and_then(|x| x.as_array())
                .and_then(|arr| arr.first())
                .and_then(|s| s.as_str())
                .unwrap_or("unknown")
                .trim_start_matches('/')
                .to_string();
            let image = v
                .get("Image")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let state = v
                .get("State")
                .and_then(|x| x.as_str())
                .unwrap_or("unknown")
                .to_string();
            let size_bytes = v
                .get("SizeRw")
                .and_then(|x| x.as_i64())
                .unwrap_or(0)
                .max(0) as u64;
            DockerContainerDiskItem {
                name,
                image,
                state,
                size_bytes,
            }
        })
        .collect();
    out.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    out
}

fn parse_volume_disk_items(items: &[serde_json::Value]) -> Vec<DockerVolumeDiskItem> {
    let mut out: Vec<DockerVolumeDiskItem> = items
        .iter()
        .map(|v| {
            let name = v
                .get("Name")
                .and_then(|x| x.as_str())
                .unwrap_or("unknown")
                .to_string();
            let driver = v
                .get("Driver")
                .and_then(|x| x.as_str())
                .unwrap_or("local")
                .to_string();
            let usage = v.get("UsageData");
            let size_bytes = usage
                .and_then(|u| u.get("Size"))
                .and_then(|x| x.as_i64())
                .unwrap_or(0)
                .max(0) as u64;
            let ref_count = usage
                .and_then(|u| u.get("RefCount"))
                .and_then(|x| x.as_i64())
                .unwrap_or(0);
            DockerVolumeDiskItem {
                name,
                driver,
                size_bytes,
                in_use: ref_count > 0,
            }
        })
        .collect();
    out.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_docker_df_items_cleanly() {
        let images = vec![
            serde_json::json!({
                "Id": "sha256:abcdef1234567890",
                "RepoTags": ["caddy:alpine"],
                "Containers": 1,
                "Size": 50_000_000
            }),
            serde_json::json!({
                "Id": "sha256:1111222233334444",
                "RepoTags": ["<none>:<none>"],
                "Containers": 0,
                "Size": 120_000_000
            }),
        ];
        let parsed = parse_image_disk_items(&images);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].tag, "<none>");
        assert!(parsed[0].dangling);
        assert!(!parsed[0].in_use);
        assert_eq!(parsed[1].tag, "caddy:alpine");
        assert!(parsed[1].in_use);

        let vols = vec![serde_json::json!({
            "Name": "caddy_data",
            "Driver": "local",
            "UsageData": { "Size": 298, "RefCount": 1 }
        })];
        let parsed_vols = parse_volume_disk_items(&vols);
        assert_eq!(parsed_vols[0].name, "caddy_data");
        assert_eq!(parsed_vols[0].size_bytes, 298);
        assert!(parsed_vols[0].in_use);
    }
}
