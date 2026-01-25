# PaneRust

![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black)

A lightweight, single-binary Rust server control panel and backup file manager built for low-power Linux home servers and VPS hosts.

- **Single binary:** ~4.5 MB (`x86_64-unknown-linux-gnu`), zero external C dependencies (no OpenSSL), embedded React + Tailwind frontend + offline WOFF2 fonts via `rust-embed`.
- **Non-root systemd:** runs as a regular user (`MemoryMax=64M`) with scoped `sudoers` for reboot/poweroff/updater and automatic optional battery guard detection on laptops.
- **Zero-to-One VPS Ready:** the 1-line installer can also install Docker Engine automatically (`PANERUST_INSTALL_DOCKER=true` by default) and configure `docker` group access.
- **Modular & Opt-In Plugins:** core stays minimal; optional plugins live separately in `PANERUST_PLUGINS_DIR` (`0` overhead when unused). See [PLUGINS.md](PLUGINS.md).

## Quick Install (Ubuntu / Debian x86_64)

```bash
curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/deploy/install.sh | sudo bash
```

The installer verifies release `SHA256SUMS`, sets up `/opt/panerust/.env`, installs Docker if missing, and enables `panerust.service` on port `1111`. Default login is `admin` / `admin` (change your password in **Settings** right after signing in).

- **Landing & Docs:** [rizqinrr.github.io/panerust](https://rizqinrr.github.io/panerust/) · [Documentation](https://rizqinrr.github.io/panerust/docs/)
- **Safe Upgrade:** `sudo /opt/panerust/update.sh`
- **Clean Uninstall:** `sudo /opt/panerust/uninstall.sh`

## Core Modules

1. **Unified Dashboard & Telemetry:** Host overview (OS, kernel/arch, CPU, IP, uptime), live metrics (CPU, Memory, Disk, Swap, Load average, Network RX/TX), listening ports, deduplicated physical disks, and filterable All Containers table with sparklines.
2. **Docker Manager & Disk Cleanup:** Fast container listing, cached stats, start/stop/restart with `protected_containers` exact-name guard, capped SSE live logs, and safe Docker Disk Cleanup (Build Cache, Dangling/Unused Images, Stopped Containers).
3. **Backup File Manager:** Sandboxed `FileVault` (blocks path traversal & symlink escape), sequential streaming uploads with a `500 MiB` free-disk floor, overwrite protection, and native HTTP `Range` resumable downloads.
4. **Settings & Updates:** Persistent `settings.json` (`0600`) for admin credentials, `Public URL`, timezone clock, dynamic `apps.json` editor with Docker auto-detect, and safe binary updates via `sudo /opt/panerust/update.sh`.

## Official Opt-In Plugins

- **App Templates (`app-templates`):** 1-click Docker Compose catalog for PHP, Node.js, Python, Nginx, Caddy, PostgreSQL, MySQL 8.4 LTS, MariaDB 11.8 LTS, Redis, phpMyAdmin, Adminer, Uptime Kuma, n8n, and WordPress with automatic port-conflict detection.
- **Git Auto-Deploy (`git-deploy`):** Dokploy-style Projects, Services, GitHub App OAuth / Fine-Grained PAT, Compose deployer, `.env` editor, Deployment Logs, and Hybrid Self-Hosted Runner Webhook.
- **File Share (`file-share`):** Multi-root file manager with short public links (`/s/{token}`), Download / Blind Drop / Collab modes, optional password protection, visitor tracking, and cURL upload/download snippets.
- **Web Terminal (`web-terminal`):** Opt-in browser shell proxied to local `ttyd` behind PaneRust session authentication.

## Build from Source

```bash
(cd frontend && npm install && npm run build)
(cd backend && CARGO_BUILD_JOBS=4 cargo build --release)
./backend/target/release/panerust hash-password
```

## License

[MIT](LICENSE)
