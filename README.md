<p align="center">
  <img src="./landing/og-banner.png" alt="PaneRust — Lightweight Rust Server Control Panel" width="100%" />
</p>

<h1 align="center">PaneRust</h1>

<p align="center">
  A lightweight, single-binary Rust server control panel and backup file manager built for small VPS hosts and Linux home labs — running at <strong>~8 MiB idle RAM</strong> and <strong>~4.5 MB binary size</strong>.
</p>

<p align="center">
  <a href="https://github.com/rizqinrr/panerust/releases/latest"><img src="https://img.shields.io/github/v/release/rizqinrr/panerust?style=flat-square&color=3D6348" alt="Latest Release" /></a>
  <a href="https://github.com/rizqinrr/panerust/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/rizqinrr/panerust/ci.yml?branch=main&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-A8431E?style=flat-square" alt="License: PolyForm Noncommercial 1.0.0" /></a>
  <a href="https://github.com/sponsors/rizqinrr"><img src="https://img.shields.io/badge/Sponsor-rizqinrr-ea4aaa?style=flat-square&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub" /></a>
  <img src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
</p>

---

## Why PaneRust?

- **Ultra-Light Footprint:** ~4.5 MB static-like binary (`x86_64-unknown-linux-gnu`), ~7–8.5 MiB idle RAM (`0.3%` CPU), zero external C dependencies (no OpenSSL), with the React + Tailwind UI and offline WOFF2 fonts embedded via `rust-embed`.
- **Non-Root Systemd Service:** Runs as a regular user (`MemoryMax=64M`) with least-privilege `sudoers` for reboot/poweroff/updater and automatic laptop battery guard detection.
- **Zero-to-One VPS Ready:** The 1-line installer verifies `SHA256SUMS`, installs Docker Engine automatically if missing (`PANERUST_INSTALL_DOCKER=true`), and starts `panerust.service` on port `1111`.
- **Modular & Opt-In Plugins:** Core stays lean (`0` overhead when unused); optional plugins live separately in `PANERUST_PLUGINS_DIR`. See [PLUGINS.md](PLUGINS.md).

## Quick Install (Ubuntu / Debian `x86_64`)

```bash
curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/deploy/install.sh | sudo bash
```

Default login is `admin` / `admin` (change your password in **Settings** immediately after signing in).

- **Website & Docs:** [rizqinrr.github.io/panerust](https://rizqinrr.github.io/panerust/) · [Documentation](https://rizqinrr.github.io/panerust/docs/) · [Changelog](CHANGELOG.md)
- **Safe Upgrade:** `sudo /opt/panerust/update.sh`
- **Reset Admin Credentials (SSH):** `sudo /opt/panerust/panerust reset-admin`
- **Clean Uninstall:** `sudo /opt/panerust/uninstall.sh`

## Core Modules

1. **Unified Dashboard & Telemetry:** Host overview (OS, kernel/arch, CPU, IP, uptime), live metrics (CPU, Memory, Disk, Swap, Load average, Network RX/TX), listening ports, deduplicated physical disks, and filterable All Containers table with sparklines.
2. **Docker Manager & Disk Cleanup:** Fast container listing, cached stats, start/stop/restart with `protected_containers` exact-name guard, capped SSE live logs, and safe Docker Disk Cleanup (Build Cache, Dangling/Unused Images, Stopped Containers).
3. **Backup File Manager:** Sandboxed `FileVault` (blocks path traversal & symlink escape), sequential streaming uploads with a `500 MiB` free-disk floor, overwrite protection, and native HTTP `Range` resumable downloads.
4. **Settings & Updates:** Persistent `settings.json` (`0600`) for admin credentials, `Public URL`, timezone clock, dynamic `apps.json` editor with Docker auto-detect, and safe binary updates via `sudo /opt/panerust/update.sh`.

## Official Opt-In Plugins

- **App Templates (`app-templates`):** 1-click Docker Compose store for 16 stacks (PHP, Node.js, Python, Nginx, Caddy, PostgreSQL, MySQL 8.4 LTS, MariaDB 11.8 LTS, Redis, phpMyAdmin, Adminer, Uptime Kuma, n8n, WordPress, Nextcloud, and Immich) with live deploy terminal, log rotation, and automatic port-conflict detection.
- **Proxy Manager (`proxy-manager`):** Caddy reverse proxy with automatic Let's Encrypt HTTPS, `www.` -> root redirect, real-time DoH (`1.1.1.1`) DNS verification, target auto-discovery, and built-in **Cloudflare Tunnel (`cloudflared`)** management.
- **Git Auto-Deploy (`git-deploy`):** Dokploy-style Projects, Services, GitHub App OAuth / Fine-Grained PAT, Compose deployer, `.env` editor, Deployment Logs, and Hybrid Self-Hosted Runner Webhook.
- **File Share (`file-share`):** Multi-root file manager with short public links (`/s/{token}`), Download / Blind Drop / Collab modes, optional password protection, visitor tracking, and cURL upload/download snippets.
- **Web Terminal (`web-terminal`):** Opt-in browser shell proxied to local `ttyd` behind PaneRust session authentication.

## Build from Source

```bash
(cd frontend && npm ci && npm run build)
(cd backend && CARGO_BUILD_JOBS=4 cargo build --release)
./backend/target/release/panerust hash-password
```

## Contributing & Security

- Contributions, Issues, and Pull Requests are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) first (development happens on the `dev` branch; `main` tracks stable releases).
- Found a security vulnerability? Please report it privately via GitHub Security Advisories as described in [SECURITY.md](SECURITY.md).

## License

PaneRust is **Source-Available** under the **[PolyForm Noncommercial License 1.0.0](LICENSE)**.

- **Allowed:** Free personal use, self-hosting on your own VPS or home lab, studying, forking, modifying, and submitting Pull Requests or Issues for non-commercial purposes.
- **Not Allowed:** Selling PaneRust, offering it as a paid/commercial hosting or SaaS product, or using it for commercial purposes without written permission from the copyright holder.
