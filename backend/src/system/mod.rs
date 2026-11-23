use std::{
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
    pub os_name: String,
    pub kernel_version: String,
    pub arch: String,
    pub cpu_brand: String,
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
    pub net_rx_bytes_per_sec: u64,
    pub net_tx_bytes_per_sec: u64,
    pub self_rss_bytes: u64,
    pub self_cpu_percent: f32,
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

#[derive(Debug, Clone, Serialize)]
pub struct ListeningPort {
    pub proto: String,
    pub address: String,
    pub port: u16,
    pub process: String,
    pub is_public: bool,
    pub is_internal: bool,
}

struct MonitorInner {
    system: System,
    disks: Disks,
    components: Components,
    os_name: String,
    kernel_version: String,
    arch: String,
    cpu_brand: String,
    last_refresh: Instant,
    last_hw_rescan: Instant,
    cached_lan_ip: String,
    last_ip_check: Instant,
    cached: Option<SystemStats>,
    peak_cpu_temp_c: Option<f32>,
    prev_proc_ticks: Option<u64>,
    prev_proc_time: Option<Instant>,
    prev_net_bytes: Option<(u64, u64)>,
    prev_net_time: Option<Instant>,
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

        let now = Instant::now();
        let os_name = System::long_os_version()
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Linux".to_string());
        let kernel_version = System::kernel_version()
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "unknown".to_string());
        let arch = std::env::consts::ARCH.to_string();
        let cpu_brand = system
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "CPU".to_string());

        Self {
            inner: Mutex::new(MonitorInner {
                system,
                disks,
                components,
                os_name,
                kernel_version,
                arch,
                cpu_brand,
                last_refresh: now - Duration::from_secs(10),
                last_hw_rescan: now,
                cached_lan_ip: detect_lan_ip(),
                last_ip_check: now,
                cached: None,
                peak_cpu_temp_c: None,
                prev_proc_ticks: read_self_proc_ticks(),
                prev_proc_time: Some(now),
                prev_net_bytes: read_host_net_bytes(),
                prev_net_time: Some(now),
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

        let inner = &mut *guard;
        inner.system.refresh_cpu_usage();
        inner.system.refresh_memory();
        let rescan_hw = now.duration_since(inner.last_hw_rescan) >= Duration::from_secs(30);
        inner.disks.refresh(rescan_hw);
        inner.components.refresh(rescan_hw);
        if rescan_hw {
            inner.last_hw_rescan = now;
        }
        if now.duration_since(inner.last_ip_check) >= Duration::from_secs(60) {
            inner.cached_lan_ip = detect_lan_ip();
            inner.last_ip_check = now;
        }

        let load = System::load_average().ok();
        let mem_total = inner.system.total_memory();
        let mem_used = inner.system.used_memory();
        let mem_avail = inner.system.available_memory();
        let mem_pct = if mem_total > 0 {
            (mem_used as f64 / mem_total as f64 * 100.0) as f32
        } else {
            0.0
        };

        let cpu_temp_c = pick_cpu_temp(&inner.components);
        if let Some(t) = cpu_temp_c {
            inner.peak_cpu_temp_c = Some(inner.peak_cpu_temp_c.map_or(t, |prev| prev.max(t)));
        }
        let disks = collect_physical_disks(&inner.disks);
        let self_rss_bytes = read_self_rss_bytes();
        let self_cpu_percent = compute_self_cpu_percent(
            &mut inner.prev_proc_ticks,
            &mut inner.prev_proc_time,
            now,
        );
        let (net_rx_bytes_per_sec, net_tx_bytes_per_sec) = compute_host_net_speed(
            &mut inner.prev_net_bytes,
            &mut inner.prev_net_time,
            now,
        );

        let stats = SystemStats {
            hostname: System::host_name().unwrap_or_else(|_| "unknown".to_string()),
            lan_ip: inner.cached_lan_ip.clone(),
            os_name: inner.os_name.clone(),
            kernel_version: inner.kernel_version.clone(),
            arch: inner.arch.clone(),
            cpu_brand: inner.cpu_brand.clone(),
            uptime_secs: System::uptime().unwrap_or(0),
            cpu_usage_percent: round1(inner.system.global_cpu_usage()),
            cpu_cores: inner.system.cpus().len(),
            load_avg: match load {
                Some(l) => [round2(l.one), round2(l.five), round2(l.fifteen)],
                None => [0.0, 0.0, 0.0],
            },
            cpu_temp_c: cpu_temp_c.map(round1),
            cpu_temp_max_c: inner.peak_cpu_temp_c.map(round1),
            memory_used_bytes: mem_used,
            memory_available_bytes: mem_avail,
            memory_total_bytes: mem_total,
            memory_used_percent: round1(mem_pct),
            swap_used_bytes: inner.system.used_swap(),
            swap_total_bytes: inner.system.total_swap(),
            net_rx_bytes_per_sec,
            net_tx_bytes_per_sec,
            self_rss_bytes,
            self_cpu_percent,
            disks,
        };

        inner.last_refresh = now;
        inner.cached = Some(stats.clone());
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
    let mut by_device: std::collections::HashMap<String, DiskStat> = std::collections::HashMap::new();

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

        let total = disk.total_space();
        if total == 0 {
            continue;
        }
        let available = disk.available_space();
        let used = total.saturating_sub(available);
        let used_percent = round1((used as f64 / total as f64 * 100.0) as f32);

        let stat = DiskStat {
            name: name.clone(),
            mount_point: mount_point.clone(),
            fs_type,
            total_bytes: total,
            available_bytes: available,
            used_bytes: used,
            used_percent,
        };

        // Deduplicate bind-mounts (e.g. systemd ProtectSystem=full mounting /dev/vda1 on /etc, /usr, /boot)
        // Prefer "/" or the shortest mount point for each physical block device.
        let dev_key = if name.is_empty() { mount_point.clone() } else { name };
        match by_device.get(&dev_key) {
            None => {
                by_device.insert(dev_key, stat);
            }
            Some(existing) => {
                let prefer_new = stat.mount_point == "/"
                    || (existing.mount_point != "/" && stat.mount_point.len() < existing.mount_point.len());
                if prefer_new {
                    by_device.insert(dev_key, stat);
                }
            }
        }
    }

    let mut out: Vec<DiskStat> = by_device.into_values().collect();
    out.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    out
}

/// Read-only list of listening TCP/UDP ports using `ss -H -tulpn` (zero root required).
/// Deduplicates IPv4/IPv6 and merges TCP+UDP per port number for a clean overview.
pub async fn list_listening_ports() -> Vec<ListeningPort> {
    let output = tokio::process::Command::new("ss")
        .args(["-H", "-tulpn"])
        .output()
        .await;
    let Ok(out) = output else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }

    struct PortAcc {
        has_tcp: bool,
        has_udp: bool,
        is_public: bool,
        address: String,
        process: String,
    }

    let mut by_port: std::collections::BTreeMap<u16, PortAcc> = std::collections::BTreeMap::new();

    for line in String::from_utf8_lossy(&out.stdout).lines() {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 5 {
            continue;
        }
        let proto = cols[0].to_uppercase();
        let local = cols[4];
        let Some((addr_part, port_str)) = local.rsplit_once(':') else {
            continue;
        };
        let Ok(port) = port_str.parse::<u16>() else {
            continue;
        };
        let address = addr_part
            .trim_start_matches('[')
            .trim_end_matches(']')
            .split('%')
            .next()
            .unwrap_or(addr_part)
            .to_string();
        let is_public = matches!(address.as_str(), "0.0.0.0" | "*" | "::");
        let process = cols
            .get(6..)
            .map(|rest| extract_ss_process(&rest.join(" ")))
            .unwrap_or_default();

        let entry = by_port.entry(port).or_insert_with(|| PortAcc {
            has_tcp: false,
            has_udp: false,
            is_public: false,
            address: address.clone(),
            process: String::new(),
        });
        if proto.starts_with("TCP") {
            entry.has_tcp = true;
        } else if proto.starts_with("UDP") {
            entry.has_udp = true;
        }
        if is_public {
            entry.is_public = true;
            entry.address = "0.0.0.0".to_string();
        }
        if entry.process.is_empty() && !process.is_empty() {
            entry.process = process;
        }
    }

    by_port
        .into_iter()
        .map(|(port, acc)| {
            let proto = match (acc.has_tcp, acc.has_udp) {
                (true, true) => "TCP/UDP".to_string(),
                (true, false) => "TCP".to_string(),
                (false, true) => "UDP".to_string(),
                _ => "TCP".to_string(),
            };
            let process = if !acc.process.is_empty() {
                acc.process
            } else {
                well_known_port_label(port).to_string()
            };
            let is_internal = !acc.is_public || matches!(port, 53 | 68 | 323);
            ListeningPort {
                proto,
                address: if acc.is_public {
                    "Public".to_string()
                } else {
                    acc.address
                },
                port,
                process,
                is_public: acc.is_public,
                is_internal,
            }
        })
        .collect()
}

fn well_known_port_label(port: u16) -> &'static str {
    match port {
        22 => "ssh",
        53 => "dns",
        68 => "dhcp",
        80 => "http",
        323 => "chrony",
        443 => "https",
        1111 => "panerust",
        3306 => "mysql",
        5432 => "postgres",
        6379 => "redis",
        _ => "",
    }
}

fn extract_ss_process(raw: &str) -> String {
    if let Some(start) = raw.find("((\"") {
        let after = &raw[start + 3..];
        if let Some(end) = after.find('"') {
            return after[..end].to_string();
        }
    }
    String::new()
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

fn read_self_rss_bytes() -> u64 {
    let Ok(raw) = std::fs::read_to_string("/proc/self/status") else {
        return 0;
    };
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("VmRSS:") {
            let kb = rest
                .split_whitespace()
                .next()
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0);
            return kb.saturating_mul(1024);
        }
    }
    0
}

fn read_self_proc_ticks() -> Option<u64> {
    let raw = std::fs::read_to_string("/proc/self/stat").ok()?;
    let rparen = raw.rfind(')')?;
    let after = raw.get(rparen + 2..)?;
    let fields: Vec<&str> = after.split_whitespace().collect();
    // After ')': index 0 is state (field 3), so utime (14) = idx 11, stime (15) = idx 12.
    let utime = fields.get(11)?.parse::<u64>().ok()?;
    let stime = fields.get(12)?.parse::<u64>().ok()?;
    Some(utime.saturating_add(stime))
}

fn compute_self_cpu_percent(
    prev_ticks: &mut Option<u64>,
    prev_time: &mut Option<Instant>,
    now: Instant,
) -> f32 {
    let Some(curr_ticks) = read_self_proc_ticks() else {
        return 0.0;
    };
    let result = match (*prev_ticks, *prev_time) {
        (Some(pt), Some(ptime)) => {
            let elapsed = now.duration_since(ptime).as_secs_f64();
            if elapsed > 0.05 {
                let clk_tck = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as f64;
                let delta_secs = curr_ticks.saturating_sub(pt) as f64 / clk_tck;
                round1(((delta_secs / elapsed) * 100.0) as f32)
            } else {
                0.0
            }
        }
        _ => 0.0,
    };
    *prev_ticks = Some(curr_ticks);
    *prev_time = Some(now);
    result
}

fn read_host_net_bytes() -> Option<(u64, u64)> {
    let raw = std::fs::read_to_string("/proc/net/dev").ok()?;
    let mut rx_total = 0u64;
    let mut tx_total = 0u64;
    for line in raw.lines().skip(2) {
        let Some((iface_raw, rest)) = line.split_once(':') else {
            continue;
        };
        let iface = iface_raw.trim();
        if iface == "lo"
            || iface.starts_with("docker")
            || iface.starts_with("veth")
            || iface.starts_with("br-")
        {
            continue;
        }
        let cols: Vec<&str> = rest.split_whitespace().collect();
        if cols.len() >= 9 {
            let rx = cols[0].parse::<u64>().unwrap_or(0);
            let tx = cols[8].parse::<u64>().unwrap_or(0);
            rx_total = rx_total.saturating_add(rx);
            tx_total = tx_total.saturating_add(tx);
        }
    }
    Some((rx_total, tx_total))
}

fn compute_host_net_speed(
    prev_bytes: &mut Option<(u64, u64)>,
    prev_time: &mut Option<Instant>,
    now: Instant,
) -> (u64, u64) {
    let Some(curr) = read_host_net_bytes() else {
        return (0, 0);
    };
    let speed = match (*prev_bytes, *prev_time) {
        (Some((prx, ptx)), Some(ptime)) => {
            let elapsed = now.duration_since(ptime).as_secs_f64();
            if elapsed > 0.1 {
                let rx_s = (curr.0.saturating_sub(prx) as f64 / elapsed).round() as u64;
                let tx_s = (curr.1.saturating_sub(ptx) as f64 / elapsed).round() as u64;
                (rx_s, tx_s)
            } else {
                (0, 0)
            }
        }
        _ => (0, 0),
    };
    *prev_bytes = Some(curr);
    *prev_time = Some(now);
    speed
}
