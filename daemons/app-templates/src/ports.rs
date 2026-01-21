use std::collections::HashSet;
use tokio::process::Command;

/// Collect TCP ports currently listening on the host (`/proc/net/tcp` + `/proc/net/tcp6`)
/// and published by Docker containers (`docker ps`).
pub async fn collect_used_ports() -> HashSet<u16> {
    let mut ports = HashSet::new();

    for path in ["/proc/net/tcp", "/proc/net/tcp6"] {
        if let Ok(content) = tokio::fs::read_to_string(path).await {
            parse_proc_net_tcp(&content, &mut ports);
        }
    }

    if let Ok(out) = Command::new("docker")
        .args(["ps", "--format", "{{.Ports}}"])
        .output()
        .await
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        parse_docker_ports(&text, &mut ports);
    }

    ports
}

fn parse_proc_net_tcp(content: &str, out: &mut HashSet<u16>) {
    for line in content.lines().skip(1) {
        let mut cols = line.split_whitespace();
        let _sl = cols.next();
        let Some(local_addr) = cols.next() else {
            continue;
        };
        let _rem_addr = cols.next();
        let Some(st) = cols.next() else {
            continue;
        };
        // 0A = TCP_LISTEN
        if st != "0A" {
            continue;
        }
        if let Some((_, port_hex)) = local_addr.rsplit_once(':')
            && let Ok(port) = u16::from_str_radix(port_hex, 16)
            && port > 0
        {
            out.insert(port);
        }
    }
}

fn parse_docker_ports(content: &str, out: &mut HashSet<u16>) {
    // Examples: "0.0.0.0:8080->80/tcp, [::]:8080->80/tcp"
    for token in content.split([',', '\n']) {
        let trimmed = token.trim();
        let Some((host_side, _)) = trimmed.split_once("->") else {
            continue;
        };
        if let Some((_, port_str)) = host_side.rsplit_once(':')
            && let Ok(port) = port_str.trim().parse::<u16>()
            && port > 0
        {
            out.insert(port);
        }
    }
}

/// Find the requested port if free, or the nearest free port >= preferred (wrapping up to 65000).
pub fn suggest_free_port(preferred: u16, used: &HashSet<u16>) -> u16 {
    if preferred >= 1 && !used.contains(&preferred) {
        return preferred;
    }
    let start = preferred.max(1024);
    for p in start..=65000 {
        if !used.contains(&p) {
            return p;
        }
    }
    preferred
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_net_tcp_listening_ports() {
        let sample = "\
  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:0457 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12345 1
   1: 0100007F:1538 00000000:0000 01 00000000:00000000 00:00000000 00000000     0        0 12346 1
";
        let mut ports = HashSet::new();
        parse_proc_net_tcp(sample, &mut ports);
        assert!(ports.contains(&1111)); // 0x0457 = 1111 (LISTEN)
        assert!(!ports.contains(&5432)); // st=01 (ESTABLISHED, not LISTEN)
    }

    #[test]
    fn parses_docker_published_ports() {
        let sample = "0.0.0.0:3306->3306/tcp, [::]:3306->3306/tcp, 8080/tcp\n0.0.0.0:8090->80/tcp\n";
        let mut ports = HashSet::new();
        parse_docker_ports(sample, &mut ports);
        assert!(ports.contains(&3306));
        assert!(ports.contains(&8090));
        assert!(!ports.contains(&8080));
    }

    #[test]
    fn suggests_next_free_port() {
        let used = HashSet::from([5432, 5433]);
        assert_eq!(suggest_free_port(5432, &used), 5434);
        assert_eq!(suggest_free_port(6379, &used), 6379);
    }
}
