use std::{
    collections::HashSet,
    net::UdpSocket,
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::Serialize;
use sysinfo::{Components, Disks, System};

const VIRTUAL_FS_TYPES: &[&str] = &[
    "tmpfs",
    "devtmpfs",
    "overlay",
    "squashfs",
    "proc",
    "sysfs",
    "cgroup",
    "cgroup2",
    "autofs",
    "nsfs",
    "fuse.lxcfs",
    "ramfs",
    "tracefs",
    "debugfs",
    "efivarfs",
    "pstore",
    "mqueue",
    "hugetlbfs",
    "securityfs",
    "bpf",
    "configfs",
    "fusectl",
];

#[derive(Debug, Clone, Serialize)]
pub struct SystemStats {
    pub hostname: String,
    pub lan_ip: String,
    pub uptime_secs: u64,
    pub cpu_usage_percent: f32,
    pub cpu_cores: usize,
    pub load_avg: [f64; 3],
    pub cpu_temp_c: Option<f32>,
    pub cpu_temp_max_c: Option<f32>,
    pub memory_used_bytes: u64,
    pub memory_available_bytes: u64,
    pub memory_total_bytes: u64,
    pub memory_used_percent: f32,
    pub swap_used_bytes: u64,
    pub swap_total_bytes: u64,
    pub disks: Vec<DiskStat>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiskStat {
    pub name: String,
    pub mount_point: String,
    pub fs_type: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f32,
}

struct MonitorInner {
    system: System,
    disks: Disks,
    components: Components,
    last_refresh: Instant,
    cached: Option<SystemStats>,
    peak_cpu_temp_c: Option<f32>,
}

/// Deep module owning `sysinfo` handles with minimum-interval caching.
pub struct SystemMonitor {
    inner: Mutex<MonitorInner>,
}

impl SystemMonitor {
    pub fn new() -> Self {
        let mut system = System::new().expect("failed to initialize sysinfo System");
        system.refresh_cpu_usage();
        system.refresh_memory();
        let disks = Disks::new_with_refreshed_list().expect("failed to initialize sysinfo Disks");
        let components = Components::new_with_refreshed_list()
            .expect("failed to initialize sysinfo Components");

        Self {
            inner: Mutex::new(MonitorInner {
                system,
                disks,
                components,
                last_refresh: Instant::now() - Duration::from_secs(10),
                cached: None,
                peak_cpu_temp_c: None,
            }),
        }
    }

    pub fn snapshot(&self) -> SystemStats {
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let now = Instant::now();
        if let Some(ref cached) = guard.cached {
            if now.duration_since(guard.last_refresh) < Duration::from_millis(1500) {
                return cached.clone();
            }
        }

        guard.system.refresh_cpu_usage();
        guard.system.refresh_memory();
        guard.disks.refresh(true);
        guard.components.refresh(true);

        let load = System::load_average().ok();
        let mem_total = guard.system.total_memory();
        let mem_used = guard.system.used_memory();
        let mem_avail = guard.system.available_memory();
        let mem_pct = if mem_total > 0 {
            (mem_used as f64 / mem_total as f64 * 100.0) as f32
        } else {
            0.0
        };

        let cpu_temp_c = pick_cpu_temp(&guard.components);
        if let Some(t) = cpu_temp_c {
            guard.peak_cpu_temp_c = Some(guard.peak_cpu_temp_c.map_or(t, |prev| prev.max(t)));
        }
        let disks = collect_physical_disks(&guard.disks);

        let stats = SystemStats {
            hostname: System::host_name().unwrap_or_else(|_| "unknown".to_string()),
            lan_ip: detect_lan_ip(),
            uptime_secs: System::uptime().unwrap_or(0),
            cpu_usage_percent: round1(guard.system.global_cpu_usage()),
            cpu_cores: guard.system.cpus().len(),
            load_avg: match load {
                Some(l) => [round2(l.one), round2(l.five), round2(l.fifteen)],
                None => [0.0, 0.0, 0.0],
            },
            cpu_temp_c: cpu_temp_c.map(round1),
            cpu_temp_max_c: guard.peak_cpu_temp_c.map(round1),
            memory_used_bytes: mem_used,
            memory_available_bytes: mem_avail,
            memory_total_bytes: mem_total,
            memory_used_percent: round1(mem_pct),
            swap_used_bytes: guard.system.used_swap(),
            swap_total_bytes: guard.system.total_swap(),
            disks,
        };

        guard.last_refresh = now;
        guard.cached = Some(stats.clone());
        stats
    }
}

fn pick_cpu_temp(components: &Components) -> Option<f32> {
    let mut preferred: Option<f32> = None;
    let mut fallback: Option<f32> = None;

    for comp in components {
        let Some(temp) = comp.temperature() else {
            continue;
        };
        if !temp.is_finite() || temp <= 0.0 || temp >= 130.0 {
            continue;
        }
        let label = comp.label().to_lowercase();
        if label.contains("package")
            || label.contains("coretemp")
            || label.contains("tctl")
            || label.contains("cpu")
            || label.contains("x86_pkg_temp")
        {
            preferred = Some(preferred.map_or(temp, |p| p.max(temp)));
        } else {
            fallback = Some(fallback.map_or(temp, |f| f.max(temp)));
        }
    }

    preferred.or(fallback)
}

fn collect_physical_disks(disks: &Disks) -> Vec<DiskStat> {
    let mut seen_mounts = HashSet::new();
    let mut out = Vec::new();

    for disk in disks {
        let fs_type = disk.file_system().to_string_lossy().to_lowercase();
        if VIRTUAL_FS_TYPES.contains(&fs_type.as_str()) {
            continue;
        }
        let name = disk.name().to_string_lossy().to_string();
        if name.starts_with("/dev/loop") {
            continue;
        }
        let mount_point = disk.mount_point().to_string_lossy().to_string();
        if mount_point.starts_with("/snap/")
            || mount_point.starts_with("/var/lib/docker/")
            || mount_point.starts_with("/boot/efi")
        {
            continue;
        }
        if !seen_mounts.insert(mount_point.clone()) {
            continue;
        }

        let total = disk.total_space();
        if total == 0 {
            continue;
        }
        let available = disk.available_space();
        let used = total.saturating_sub(available);
        let used_percent = round1((used as f64 / total as f64 * 100.0) as f32);

        out.push(DiskStat {
            name,
            mount_point,
            fs_type,
            total_bytes: total,
            available_bytes: available,
            used_bytes: used,
            used_percent,
        });
    }

    out.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    out
}

fn detect_lan_ip() -> String {
    UdpSocket::bind("0.0.0.0:0")
        .and_then(|sock| {
            sock.connect("1.1.1.1:80")?;
            sock.local_addr()
        })
        .map(|addr| addr.ip().to_string())
        .unwrap_or_else(|_| "127.0.0.1".to_string())
}

fn round1(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}
