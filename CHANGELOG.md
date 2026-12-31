# Changelog

All notable changes to PaneRust are documented in this file.

## [0.1.13] - 2026-12-31

### Added
- **Admin Recovery CLI & Login Modal**: Added `panerust reset-admin` CLI subcommand to reset admin username/password locally via SSH, plus a *Forgot username or password?* modal with one-click copy commands on the login screen.
- **`www.` to Root Redirect (`proxy-manager` v0.1.3)**: Added `Redirect www. -> root` (`redirect_www`) option in Add/Edit Domain so Caddy automatically serves a permanent 301 redirect from `www.<domain>` to `https://<domain>`.

### Changed
- **Dashboard Typography & Clean Wordmark**: Bundled `Bricolage Grotesque` locally for dashboard headings and the `PaneRust` wordmark to match the landing page, and removed the square `PR` badge from Sidebar and TopBar.

## [0.1.12] - 2026-12-30

### Added
- **Cloudflare Tunnel Tab & Setup Guide (`proxy-manager` v0.1.2)**: Run `cloudflare/cloudflared` directly inside Proxy Manager with `TUNNEL_TOKEN` (`0600`), Start/Restart/Stop controls, Clear Logs, copyable local service URLs (`http://127.0.0.1:1111`, etc.), and a step-by-step Cloudflare Zero Trust guide.
- **Real-Time Public DNS Check (`proxy-manager` v0.1.2)**: Queries Cloudflare DoH (`1.1.1.1`) first so DNS verification bypasses stale VPS `systemd-resolved` caches.
- **Domain Removal Confirmation (`proxy-manager` v0.1.2)**: Added a confirmation dialog before deleting a domain route and reloading Caddy.

### Changed
- **Consistent GitHub Icons & Release Button**: Plugin cards now display a compact GitHub logo icon, and the PaneRust Update Modal links to GitHub Releases with a GitHub logo + `Release` label.

## [0.1.11] - 2026-12-30

### Added
- **GitHub Repository Links for All Apps & Plugins**:
  - Added official GitHub repository links (`repo_url`) to all 16 templates in **App Store** (`app-templates` v0.1.3).
  - Added GitHub source links (`repo_url`) to every plugin card in **Plugins** (both Installed and Catalog tabs).

## [0.1.10] - 2026-12-30

### Added
- **Official Brand SVG Logos (`app-templates` v0.1.2)**: Replaced text-initial squares with crisp offline-bundled official SVG logos (via `simple-icons`) for all 16 App Store templates (PHP, Node.js, Python, Nginx, Caddy, PostgreSQL, MySQL, MariaDB, Redis, phpMyAdmin, Adminer, Uptime Kuma, n8n, WordPress, Nextcloud, and Immich).
- **Smart DNS Check (`proxy-manager` v0.1.1)**: Compares resolved DNS records against the VPS public IP and detects Cloudflare Proxy (orange cloud) IP ranges, displaying actionable guidance for `match`, `cloudflare`, `mismatch`, and `unresolvable` states.

### Fixed
- **Consistent Plugin Install Dialog**: Upgraded reusable `ConfirmModal` to accept optional `children` (for install progress logs) and restored it in `PluginsView` so modal buttons match the rest of PaneRust.

## [0.1.9] - 2026-12-30

### Added
- **Proxy Manager Plugin (`proxy-manager` v0.1.0)**: Custom domain reverse proxy powered by Caddy with automatic Let's Encrypt HTTPS, live DNS A/AAAA check, auto-discovery of PaneRust and running Docker targets, WebSocket support, `Caddyfile` preview, and Clear Logs.
- **Live Deploy Terminal & Clear Logs (`app-templates` v0.1.1)**: Real-time `docker compose pull && up -d` terminal output inside the Configure & Deploy modal, Clear Logs (`--since`) + Show all in the Logs viewer, and `json-file` log rotation (`10m` x 3).
- **Home Server App Templates (`app-templates` v0.1.1)**: Added **Nextcloud + MariaDB + Redis** (`stable-apache`) and **Immich Photos** (`ghcr.io/immich-app/immich-server:release` + VectorChord PostgreSQL).
- **Plugin Install Progress**: Step-by-step installation log inside the Plugin Catalog install modal.

### Fixed & Optimized
- **HTTP-Safe Clipboard Copy (`app-templates`)**: Added `document.execCommand("copy")` fallback so Copy buttons work over plain HTTP (`http://<VPS-IP>:1111`) as well as HTTPS.
- **Cleaner Default Deploy Form & DB Host Access**: Collapsed auto-filled environment/DB credentials under an expandable section and ensured `host.docker.internal:host-gateway` is configured for phpMyAdmin and Adminer.
- **Post-Login Memory Optimization**: Added `libc::malloc_trim(0)` after Argon2id hashing/verification on Linux glibc so the 19 MiB scratchpad arena is returned to the OS immediately.

## [0.1.8] - 2026-12-30

### Added
- **App Store Plugin (`app-templates`)**: 1-click Docker Compose store with 14 official LTS/stable runtimes (PHP, Node.js, Python, Nginx, Caddy), databases (PostgreSQL, MySQL 8.4 LTS, MariaDB 11.8 LTS, Redis), admin tools (phpMyAdmin, Adminer), and self-hosted apps (Uptime Kuma 2, n8n, WordPress) featuring automatic host/Docker port-conflict detection, auto-generated secrets, and Compose YAML preview.
- **File Share Plugin (`file-share`)**: Multi-root file browser with opt-in short public share links (`/s/{token}`), Download/Drop/Collab modes, Argon2 password protection, public delete option, visitor activity logs (IP, device/OS, browser), and cURL snippets.
- **Docker Disk Cleanup & Storage Breakdown**: Inspect Images, Build Cache, and Volumes usage and safely prune unused Docker artifacts while protecting `protected_containers` and preserving all volumes.
- **Zero-to-One Fresh VPS Installer (`deploy/install.sh`)**: Automatically installs Docker Engine via `get.docker.com` if missing (`PANERUST_INSTALL_DOCKER=false` to skip) and configures `docker` group access.
- **Quick Setup Checklist & Upgraded Guide**: Dismissible Dashboard checklist and live setup progress with copy-ready SSH commands in `/guide`.
- **Optional `public_url` Setting**: Configure public IP or domain in Settings for accurate Auto-Detect Docker URLs.

### Changed
- **Full English Core & Plugin UI + Shimmer Skeletons**: Standardized English (`en-US`) copy across Core, `git-deploy`, `file-share`, and `app-templates`, added shimmer skeleton loaders, and fixed plugin iframe sizing.
- **Unified Plugin Header & GitHub Pages Navigation**: Consolidated plugin version/status controls into `TopBar`, unified the GitHub Pages navbar across Home/Docs/Changelog, and added 1-click Copy buttons + scenario tabs to Docs.

## [0.1.7] - 2026-12-28

### Added
- **1-Click GitHub App Manifest Connect (`git-deploy` v0.2.1)**: Connect GitHub accounts or organizations in 1 click using your existing browser GitHub session (Dokploy-style `GitHub App Manifest` + installation token JWT via `openssl`), while keeping Fine-Grained PAT as an optional fallback.

### Fixed
- **Create Project / Create Service Error Feedback**: Added `try/catch`, inline modal error messages, and loading button states to `git-deploy` creation modals.

## [0.1.6] - 2026-12-28

### Added
- **Managed Plugin Daemon Supervisor**: Plugins declaring `daemon_bin` in `manifest.json` now auto-start on install/enable/startup and stop cleanly on disable/uninstall (zero SSH commands required).
- **Dokploy-Style `git-deploy` Workspace (`v0.2.0`)**:
  - **Git Providers**: Connect multiple GitHub accounts via Fine-Grained PAT (`providers.json` `0600`), auto-fetch repositories (Public & Private) & branches, and clone securely with ephemeral `GIT_ASKPASS`.
  - **Projects -> Services**: Multi-service project hierarchy with live status indicators and auto-managed `/stacks/<id>/code` directories.
  - **4-Tab Service Workspace**: `General` (Deploy, Rebuild, Stop, Autodeploy toggle, GitHub/Git URL/Raw Compose, Compose Preview, Trigger Type), `Environment` (`.env` editor), `Deployments` (last 10 builds + logs), and `Webhooks & Runner` (local webhook + `.github/workflows/deploy.yml` generator).
- **All-in-One Release Plugin Package**: `git-deploy-linux-x86_64.tar.gz` bundles UI + `panerust-git-deploy` binary with `.sha256` verification.

## [0.1.5] - 2026-12-28

### Added
- **Opt-In `git-deploy` Plugin (`Git Auto-Deploy`)**: Standalone pure-Rust daemon (`panerust-git-deploy`) + UI supporting Hybrid GitHub Self-Hosted Runner -> Local Webhook (no public IP needed), direct GitHub HMAC-SHA256 webhooks, lightweight Git polling (`git ls-remote`), manual 1-click deploy, build logs, and automatic `.github/workflows/deploy.yml` generator.
- **Independent Plugin Updates**: `/plugins` now detects newer plugin versions directly from `plugins-catalog.json` and lets you upgrade individual plugins (SHA256-verified, preserving user data files) without updating the PaneRust core binary.
- **Per-App Disk Storage & Quick Auto-Detect**: Dashboard App cards now show container Disk/Storage usage alongside CPU/RAM/MEM, plus a 1-click **Auto-Detect Docker** button when `apps.json` is empty.

### Changed
- **Deduplicated Listening Ports (Moved to Bottom)**: Merged IPv4/IPv6 and TCP/UDP duplicates per port number, hid internal OS ports (`:53`, `:68`, `:323`) behind a toggle, and moved the Listening Ports panel to the bottom of the Dashboard.

## [0.1.4] - 2026-12-28

### Added
- **Unified 1-Card Server Overview**: Merged host identity icons (`Up`, IP, uptime, OS, kernel/arch, CPU brand & cores, RAM, disk) and 6 inline metrics (`CPU`, `Memory`, `Disk`, `Swap`, `Load average`, `Network`) into one clean card with tighter page margins.
- **Dual-Sidebar File Browser**: Redesigned `/files` with a dedicated directory & storage quota sidebar alongside a compact file table.
- **Web Terminal Opt-In Plugin**: Added `web-terminal` (`ttyd` local proxy on `127.0.0.1:7681`) to `plugins-catalog.json` with SHA256 verification.
- **Settings Password Verification Modal**: Account edits in Settings now prompt for the current password inside a confirmation modal instead of cluttering the form.

### Changed
- **Universal Landing, Docs & README**: Removed device-specific hardware names and private LAN IP references so documentation fits any Linux VPS or home server.
- Removed redundant top refresh/hostname bar on Dashboard (integrated directly into the server overview card).

## [0.1.3] - 2026-12-28

### Added
- **Full-Width Layout & Dokploy-Style Dashboard**: Removed the narrow center container limit, added Host Identity strip (`Up`, IP, Uptime, OS, Kernel/Arch, CPU model, RAM/Disk) + 6 compact KPI cards (CPU, Memory, Disk, Swap, Load average, Network RX/TX speed), and moved setup tutorial to dedicated `/guide` page.
- **All Containers Table & In-Memory History**: Added filterable All Containers table at the bottom of Dashboard (`Name`, `CPU`, `Memory`, `Net`, `Health`, `Image`, `Status`, `Updated`) with clickable CPU/Memory/Network history sparklines (`GET /api/docker/containers/{id}/history`).
- **Listening Ports Panel (Read-Only)**: Displays active TCP/UDP listening ports, bind addresses, and process names on the Dashboard (`GET /api/system/ports`).
- **Dokploy-Style Live Update Progress**: Real-time `MB / MB` download bar + verification & restart stages inside `UpdateModal` (`GET /api/settings/update/status` + `deploy/update.sh`).
- **Reusable UI Primitives**: Added icon-only `<CopyButton />` (Copy -> green Check), global `<ToastViewport />`, stacked runtime readout in Sidebar footer, and clickable `<GithubIcon />` across the app, landing page, and docs.

### Fixed
- **Duplicate Physical Disks**: Deduplicated bind-mounted partitions (e.g. `/boot`, `/etc`, `/tmp`, `/usr`, `/var/tmp` under `ProtectSystem=full`) by block device name so each physical disk appears once.
- **HTTP Service Monitor Plugin**: Fixed `manifest.json` transport tag (`"kind": "none"`) and updated `plugins-catalog.json` SHA256.

## [0.1.2] - 2026-12-28

### Added
- **Self-telemetry**: Displays PaneRust's own live `VmRSS` RAM and CPU usage (`8.6 MiB RAM · 0.1% CPU`) in the Dashboard and Sidebar footer.
- **1-Click Update Modal**: Animated update checker with `UpdateModal`, GitHub Releases link, manual SSH command copy, and 1-click **Perbarui Sekarang** action (`POST /api/settings/update` via scoped `sudo -n /opt/panerust/update.sh`).
- **Official Plugin Catalog & 1-Click Install**: Added `plugins-catalog.json` (`alerts-demo` and `http-monitor`), SHA256-verified 1-click install (`POST /api/plugins/install`), risk confirmation modals, and copyable manual install/uninstall terminal commands in `/plugins`.
- **Docker `panerust.*` Labels**: Auto-Detect Docker in Settings now reads `panerust.name`, `panerust.url`, `panerust.description`, `panerust.tag`, and `panerust.protected` container labels.
- **Open-Source Docs & Links**: Added Sidebar **Docs & Panduan** link, `CHANGELOG.md`, `CONTRIBUTING.md`, and `/changelog/` on GitHub Pages.

### Fixed
- **VPS Battery Detection**: Automatically hides the Battery UI on VPS and desktop hosts without `/sys/class/power_supply/BAT*`. Dev mock battery now only activates when `PANERUST_BATTERY_MOCK=true`.
- **Persistent Sidebar Metadata**: Moved host IP, self-telemetry, and battery badge fetching to the root app shell so refreshing `/docker`, `/files`, `/plugins`, or `/settings` no longer clears the sidebar IP.
- **Cleaner Sidebar Header**: Sidebar top header now shows only the `PR` mark, `PaneRust`, and `v0.1.2` (hostname stays in the Dashboard).

## [0.1.1] - 2026-12-28

### Added
- Universal zero-interaction 1-line `deploy/install.sh` with default `admin`/`admin` credentials, public IP detection, and automatic `setcap` for ports `< 1024`.
- Interactive `deploy/uninstall.sh` with 2-step confirmation and `--purge` option.
- Dedicated GitHub Pages documentation site at `/docs/`.

### Fixed
- `deploy/update.sh` now auto-detects the running systemd service user or `.env` owner instead of hardcoding `merkury`.
- Lazy Docker socket handling so non-Docker hosts return clean states instead of `503` log spam.

## [0.1.0] - 2026-12-27

### Added
- Initial public release of PaneRust: single-binary Rust + Axum + React panel (`4.5 MB` binary, `< 10 MiB` idle RAM).
- Argon2id authentication, signed cookies, rate limiter, system telemetry, Lenovo `ideapad_acpi` 60% battery conservation toggle, Docker container controls & SSE live logs, File Vault backup manager with HTTP `Range` downloads & streaming uploads, and opt-in plugin host.
