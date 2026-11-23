use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use crate::config::AppLink;

use super::{ContainerInfo, ContainerStat};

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

#[derive(Debug, Clone, Serialize)]
pub struct AppResourceUsage {
    pub matched_containers: usize,
    pub running_containers: usize,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub memory_percent_of_host: f64,
    pub disk_used_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppsUsageResponse {
    pub docker_available: bool,
    pub usage: HashMap<String, AppResourceUsage>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiscoveredDockerConfig {
    pub containers: Vec<ContainerInfo>,
    pub suggested_apps: Vec<AppLink>,
    pub suggested_protected: Vec<String>,
}

pub fn aggregate_apps_usage(
    apps: &[AppLink],
    containers: &[ContainerInfo],
    stats_map: &HashMap<String, ContainerStat>,
    host_total_memory_bytes: u64,
) -> AppsUsageResponse {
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
        let mut total_disk = 0u64;

        for c in containers {
            let cname = c.name.to_lowercase();
            let is_match = matchers
                .iter()
                .any(|m| cname == *m || cname.starts_with(m) || cname.contains(m));
            if !is_match {
                continue;
            }
            matched += 1;
            total_disk = total_disk.saturating_add(c.size_bytes);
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
                disk_used_bytes: total_disk,
            },
        );
    }

    AppsUsageResponse {
        docker_available: true,
        usage,
    }
}

pub fn build_discovery(containers: &[ContainerInfo], lan_ip: &str) -> DiscoveredDockerConfig {
    let mut groups: BTreeMap<String, Vec<&ContainerInfo>> = BTreeMap::new();
    let mut suggested_protected = Vec::new();

    for c in containers {
        let label_protected = c
            .panerust_labels
            .get("panerust.protected")
            .map(|v| matches!(v.trim().to_lowercase().as_str(), "true" | "1" | "yes"))
            .unwrap_or(false);
        if label_protected || is_likely_protected(&c.name, &c.image) {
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
        let mut label_name: Option<String> = None;
        let mut label_url: Option<String> = None;
        let mut label_desc: Option<String> = None;
        let mut label_tag: Option<String> = None;

        for m in &members {
            if label_name.is_none() {
                label_name = m.panerust_labels.get("panerust.name").cloned().filter(|s| !s.trim().is_empty());
            }
            if label_url.is_none() {
                label_url = m.panerust_labels.get("panerust.url").cloned().filter(|s| !s.trim().is_empty());
            }
            if label_desc.is_none() {
                label_desc = m.panerust_labels.get("panerust.description").cloned().filter(|s| !s.trim().is_empty());
            }
            if label_tag.is_none() {
                label_tag = m.panerust_labels.get("panerust.tag").cloned().filter(|s| !s.trim().is_empty());
            }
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
        let url = label_url.unwrap_or_else(|| match chosen_port {
            Some(80) => format!("http://{lan_ip}"),
            Some(443) => format!("https://{lan_ip}"),
            Some(p) => format!("http://{lan_ip}:{p}"),
            None => format!("http://{lan_ip}"),
        });

        let container_names: Vec<String> = members.iter().map(|m| m.name.clone()).collect();
        let description = label_desc.unwrap_or_else(|| {
            if members.len() == 1 {
                format!("Docker: {}", members[0].image)
            } else {
                format!("Docker stack ({} container)", members.len())
            }
        });

        suggested_apps.push(AppLink {
            name: label_name.unwrap_or_else(|| title_case(&group_key)),
            description,
            url,
            tag: label_tag.unwrap_or_else(|| "Docker".to_string()),
            containers: container_names,
        });
    }

    DiscoveredDockerConfig {
        containers: containers.to_vec(),
        suggested_apps,
        suggested_protected,
    }
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_compose_project_and_flags_postgres_protected() {
        let containers = vec![
            ContainerInfo {
                id: "1".into(),
                short_id: "1".into(),
                name: "immich_server".into(),
                image: "ghcr.io/immich-app/immich-server:v4".into(),
                state: "running".into(),
                status: "Up 2 hours".into(),
                health: "None".into(),
                size_bytes: 0,
                ports: vec!["2283->2283".into()],
                public_ports: vec![2283],
                compose_project: Some("immich".into()),
                protected: false,
                panerust_labels: HashMap::new(),
            },
            ContainerInfo {
                id: "2".into(),
                short_id: "2".into(),
                name: "immich_postgres".into(),
                image: "postgres:19".into(),
                state: "running".into(),
                status: "Up 2 hours".into(),
                health: "None".into(),
                size_bytes: 0,
                ports: vec![],
                public_ports: vec![5432],
                compose_project: Some("immich".into()),
                protected: false,
                panerust_labels: HashMap::new(),
            },
        ];

        let disc = build_discovery(&containers, "192.168.10.10");
        assert_eq!(disc.suggested_apps.len(), 1);
        assert_eq!(disc.suggested_apps[0].name, "Immich");
        assert_eq!(disc.suggested_apps[0].url, "http://192.168.10.10:2283");
        assert_eq!(disc.suggested_apps[0].containers.len(), 2);
        assert_eq!(disc.suggested_protected, vec!["immich_postgres"]);
    }
}
