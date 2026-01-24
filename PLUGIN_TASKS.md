# PaneRust Plugin Ecosystem & v0.1.6 Task Plan

Inspired by **Immich's modular architecture** (where heavy modules like Machine Learning are completely optional), PaneRust keeps its single-binary core lean (`< 5 MB`, `< 10 MiB` idle RAM) while letting users opt into full-featured, multi-page plugins only when their server needs them.

---

## Release v0.1.6: Managed Plugin Supervisor + `git-deploy` Workspace

### Track 1: Plugin Daemon Supervisor (PaneRust Core)
Goal: Zero SSH required to run daemon-backed plugins (like `git-deploy` and `web-terminal`).

- [ ] **1.1 Manifest Extension (`backend/src/plugins/manifest.rs`)**
  - Add optional `daemon_bin: Option<String>` and `daemon_args: Vec<String>` fields to `PluginManifest`.
  - Validate `daemon_bin` strictly (no path separators or traversal; must resolve inside the plugin's own directory).
- [ ] **1.2 Process Supervisor (`backend/src/plugins/supervisor.rs`)**
  - Manage child processes keyed by `plugin_id` using `tokio::process::Command` with `.kill_on_drop(true)`.
  - Pass `PANERUST_PLUGIN_DIR` and `GIT_DEPLOY_DATA_DIR` automatically to the child process.
  - On `disable`, `uninstall`, or `upgrade`: call `child.kill().await` and `child.wait().await` to prevent Unix zombie processes.
  - On PaneRust startup: auto-start `daemon_bin` for all enabled installed plugins.
  - On `POST /api/plugins/install` and `POST /api/plugins/{id}/toggle`: auto-start (when enabled) or stop (when disabled) immediately.
- [ ] **1.3 All-in-One Plugin Tarballs (`.github/workflows/release.yml`)**
  - Package `git-deploy-linux-x86_64.tar.gz` containing `manifest.json`, `ui/index.html`, and executable `panerust-git-deploy` (~1.3 MB).
  - Publish tarball + SHA256 to GitHub Releases so `plugins-catalog.json` installs everything in 1 click.

### Track 2: `git-deploy` Standalone Rust Daemon (`daemons/git-deploy/`)
Goal: Lightweight Dokploy-style Projects, Services, Git Providers, and Compose Auto-Deploy in ~2 MB binary / ~6 MiB RAM.

- [ ] **2.1 Data Model & Atomic JSON Persistence**
  - `providers.json` (`0600` permissions): multiple GitHub accounts (label, Fine-Grained PAT, created_at) + Custom Git URL option.
  - `projects.json`: `Project` -> `Vec<Service>` (`id`, `name`, `provider_id`, `repo_full_name`, `repo_url`, `branch`, `compose_path`, `raw_compose`, `env_content`, `autodeploy`, `trigger_type`: `on-push | poll | manual`, `poll_interval_secs`, `secret_token`, `status`, `deployments: Vec<DeploymentRecord>` capped at 10).
- [ ] **2.2 GitHub API Integration (Zero OpenSSL Bloat)**
  - `GET /providers`, `POST /providers`, `DELETE /providers/{id}`.
  - `GET /providers/{id}/repos` and `GET /providers/{id}/branches?repo=owner/name` (via `curl` with `Authorization: Bearer <PAT>` header so the binary stays tiny without TLS crates).
  - Secure private repo `git clone` / `git pull` using temporary `GIT_ASKPASS` (token never stored in `.git/config` or printed in logs).
- [ ] **2.3 Compose Actions (Inspired by Dokploy `compose.ts`)**
  - Auto-managed working directory: `<data_dir>/stacks/<service-id>/code`.
  - Auto-write `.env` from service `env_content` before every compose invocation.
  - **Deploy:** `git clone/pull` + `docker compose -p <id> -f <compose_path> up -d --build --remove-orphans`.
  - **Rebuild:** `docker compose -p <id> -f <compose_path> up -d --build --force-recreate --remove-orphans`.
  - **Stop:** `docker compose -p <id> -f <compose_path> down`.
  - **Preview Compose:** `GET /services/{id}/compose-preview` returns the resolved compose YAML from disk or raw editor.
- [ ] **2.4 Hybrid Runner Webhook, Direct Webhook, & Outbound Git Polling**
  - `POST /hook/{service_id}`: verify `X-Deploy-Token` or GitHub `X-Hub-Signature-256` (constant-time HMAC-SHA256) and respect `autodeploy` toggle.
  - Per-service `tokio::sync::Mutex` lock to serialize concurrent deploys.
  - Background outbound `git ls-remote` poller for services with `trigger_type == "poll"`.
  - Store last 10 `DeploymentRecord` entries (`id`, `trigger`, `status`, `started_at`, `duration_secs`, `log`).

### Track 3: `git-deploy` Interactive Multi-View UI (`examples/plugins/git-deploy/ui/index.html`)
Goal: Clean 4-screen Dokploy-inspired workspace matching PaneRust's Botanical Workshop visual language.

- [ ] **3.1 Top Navigation Bar Inside Plugin**
  - Switch cleanly between **Projects** and **Git Providers** (plus daemon health badge).
- [ ] **3.2 Git Providers Screen**
  - Connect GitHub account (label + Fine-Grained PAT), list connected accounts, test connection, delete with confirmation.
- [ ] **3.3 Projects & Project Detail Screens**
  - Searchable Project card grid (`name`, service count, created date, `+ Create Project`).
  - Inside a Project: Service card grid with live green/neutral status dots (`+ Add Service`).
- [ ] **3.4 Service Workspace (4 Tabs)**
  - **General:** `Deploy`, `Rebuild`, `Stop` buttons + `Autodeploy` toggle; Provider selector (`GitHub` | `Git URL` | `Raw Compose`), Account/Repository/Branch dropdowns + `View Repository` link, `Compose Path` + `Preview Compose` modal, `Trigger Type` (`On Push` / `Git Polling` / `Manual`).
  - **Environment:** `.env` editor (`KEY=VALUE`) with mask/unmask toggle and Save button.
  - **Deployments:** History list (last 10 builds with status, trigger, duration) + clickable log viewer with search filter.
  - **Webhooks & Runner:** Local Webhook URL (`http://127.0.0.1:9922/hook/<id>`), Secret Token (copy + regenerate), and auto-generated `.github/workflows/deploy.yml` ready to paste for Self-Hosted Runners.

### Track 4: Verification & Release `v0.1.6`
- [ ] `cargo test` in `backend/` and `daemons/git-deploy/` (zero compiler warnings).
- [ ] `npm run build` in `frontend/`.
- [ ] Release build check (`backend/target/release/panerust` < 6 MB, `daemons/git-deploy/target/release/panerust-git-deploy` < 2.5 MB).
- [ ] Update `plugins-catalog.json`, `CHANGELOG.md`, `landing/changelog/index.html`.
- [ ] Commit strictly 1 file per commit on dates with `< 10` commits, push `main`, and tag `v0.1.6`.

---

## Next Milestone: Zero-to-One Fresh VPS Readiness (`v0.1.8` Prep, Hold Release Until Docs Complete)

Goal: Make a fresh, empty VPS usable end-to-end with minimal friction — 1-line install (with optional Docker), clean plugin header, 1-click Docker runtime/app templates, and thorough copy-pasteable documentation.

### Stage 1: Installer & Core UX Polish
- [ ] **1.1 Optional Auto-Install Docker (`deploy/install.sh`)**
  - Detect whether `docker` and `docker compose` are installed.
  - If missing (and `PANERUST_INSTALL_DOCKER` is not `false`), install via `https://get.docker.com`, enable `docker.service`, and add `APP_USER` to the `docker` group before starting `panerust.service`.
- [ ] **1.2 Deduplicate Plugin Header (`frontend/src/features/plugins/PluginFrameView.tsx` + plugins)**
  - Consolidate `Plugin Name`, `v0.x.x`, `Connected` status, and `All Plugins` link into a single compact top bar in the host frame; remove redundant title/version headers inside `git-deploy` and `file-share` iframes.
- [ ] **1.3 First-Login Onboarding Checklist (Dashboard)**
  - Compact, dismissible setup checklist card for fresh installs checking: default password changed, `Public URL` configured, Docker connected, first plugin installed.

### Stage 2: Plugin `app-templates` (1-Click Docker App & Runtime Store)
Goal: aaPanel/Dokploy-style 1-click Docker Compose templates with version tag dropdowns, automatic host/Docker port-conflict detection, auto-generated secrets, and mounted host folders for language runtimes.

- [ ] **2.1 Standalone Rust Daemon (`daemons/app-templates/`, `127.0.0.1:9924`)**
  - Managed automatically by `PluginSupervisor` (`PANERUST_PLUGIN_DIR`, `PANERUST_DATA_DIR`).
  - Persist deployed instances under `<plugin_dir>/stacks/<instance-id>/` (`docker-compose.yml`, `.env` with `0600`, `meta.json`).
  - Endpoints: `GET /health`, `GET /templates`, `GET /ports/check?port=XXXX` (inspects host `/proc/net/tcp*` + active Docker port bindings and suggests next free port), `GET /instances`, `POST /instances/preview`, `POST /instances`, `POST /instances/{id}/{start|stop|restart}`, `GET /instances/{id}/logs`, `DELETE /instances/{id}?remove_volumes=bool`.
  - For runtime templates (PHP, Node.js, Python, Nginx), auto-create host working directory + starter file (`index.php`, `index.js`, `app.py`, `index.html`) if empty so containers boot immediately and are editable via PaneRust Files / File Share.
- [ ] **2.2 Curated Template Catalog (Verified 2026 LTS / Stable Official Docker Images, 14 Templates)**
  - **Runtimes & Web Servers:**
    - PHP Web Runtime (`php:8.4-apache` default; options: `8.5-apache`, `8.3-apache`)
    - Node.js Runtime (`node:26-alpine` Active LTS default; options: `24-alpine`, `22-alpine`)
    - Python Runtime (`python:3.14-slim` default; options: `3.12-slim`)
    - Nginx Static / Proxy (`nginx:stable-alpine` default; options: `nginx:mainline-alpine`)
    - Caddy Web Server (`caddy:2-alpine`)
  - **Databases & Cache:**
    - PostgreSQL (`postgres:18-alpine` default; options: `17-alpine`, `19-alpine`)
    - MySQL (`mysql:8.4` LTS default; options: `mysql:9`)
    - MariaDB (`mariadb:11.8` LTS default; options: `10.11`)
    - Redis (`redis:8-alpine` default; options: `7-alpine`)
  - **Database & Admin Tools:**
    - phpMyAdmin (`phpmyadmin/phpmyadmin:5.2`)
    - Adminer (`adminer:latest`)
  - **Self-Hosted Apps:**
    - Uptime Kuma (`louislam/uptime-kuma:2` default; options: `2-slim`)
    - n8n (`n8nio/n8n:2` / `latest`)
    - WordPress + MariaDB (`wordpress:latest` + `mariadb:11.8`)
- [ ] **2.3 Plugin UI (`examples/plugins/app-templates/ui-src/` -> `ui/index.html`)**
  - Two-tab workspace matching PaneRust Botanical Workshop tokens: **Catalog** (category filter, search, version tag selector, smart port availability badge, auto-generated password fields, Compose YAML preview modal) and **Installed** (status, port/connection string copy, Start/Stop/Restart, Logs viewer, Delete + optional volume cleanup).
- [ ] **2.4 Packaging & Catalog Registration**
  - Register `app-templates` in `plugins-catalog.json` and `.github/workflows/release.yml` (`app-templates-linux-x86_64.tar.gz` + `.sha256`).

### Stage 3: Documentation Overhaul (UX, Completeness, 1-Click Copy)
- [ ] **3.1 Web Documentation (`landing/docs/index.html`, `landing/styles.css`, `landing/main.js`)**
  - Add 1-click Copy buttons (copy icon -> green check feedback) on every code block and command.
  - Add sticky TOC with active section scroll-spy, callout boxes (`Tip`, `Warning`, `Prerequisites`), and scenario tabs (e.g. Caddy vs Nginx vs SSH Tunnel; Default vs Custom Port).
  - Expand & sync content with current English UI: Zero-to-One VPS setup, Security hardening (password, Public URL, UFW), Reverse Proxy & WebSocket config, Core features (Dashboard, Docker Cleanup), full Plugin guides (`app-templates`, `git-deploy` GitHub App OAuth & Hybrid Runner, `file-share` `/s/{token}` & cURL API, `web-terminal`), and Troubleshooting (`journalctl`, reset password, port conflicts, Docker group permissions).
- [ ] **3.2 In-App Guide (`frontend/src/features/guide/GuideView.tsx`)**
  - Add live setup progress bar (Password, Public URL, Docker, Plugins) and categorized copy-ready command cards (UFW, Caddy/Nginx, systemd logs, manual update).
- [ ] **3.3 Repository README (`README.md`)**
  - Keep concise, up to date with latest plugins (`git-deploy`, `file-share`, `app-templates`), quick install commands, and deep links to docs.

### Stage 4: Pre-Release Review & `v0.1.8` Tag (Wait for User Approval)
- [ ] User reviews UI/UX, `app-templates`, and updated docs locally.
- [ ] Run full test suite (`cargo test`, `npm test`, `npm run build`).
- [ ] Bump `backend/Cargo.toml` to `0.1.8`, update `CHANGELOG.md` & `landing/changelog/index.html`, tag `v0.1.8`, and test clean VPS install from scratch.

---

## Subsequent Plugin Roadmap (Delivered Independently via `plugins-catalog.json`)

| Priority | Plugin ID | Status | Pages Added to Sidebar | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `git-deploy` | Done (`v0.2.1`) | Projects, Git Providers | Dokploy-style Projects, GitHub App OAuth, Compose deploy & Hybrid Runner |
| 2 | `file-share` | Done (`v0.1.0`) | Files, Shares, Roots | Multi-root file manager, `/s/{token}` Download/Drop/Collab links, visitor tracking & cURL API |
| 3 | `app-templates` | Planned (Stage 2) | Catalog, Installed | 1-click Docker Compose runtimes, databases & self-hosted apps with port conflict check |
| 4 | `proxy-manager` | Planned | Domains, SSL Status, Proxy Config | Caddy reverse proxy + automatic Let's Encrypt HTTPS + DNS check |
| 5 | `web-terminal` | Installed (upgrade to managed) | Terminal | Full-screen browser shell behind PaneRust auth |
| 6 | `db-backups` | Backlog | Backup Jobs, Destinations, Restore | Scheduled `pg_dump`/`mysqldump`/volume backups |
| 7 | `cron-schedules` | Backlog | Schedules & Run Logs | Host & `docker exec` cron job manager |
| 8 | `alerts-notify` | Backlog | Channels & Alert Rules | Telegram, WhatsApp Bot, Discord, Webhook alerts |
| 9 | `firewall-security` | Backlog | Firewall Rules & Fail2ban | UFW port manager with SSH/PaneRust lockout guard |
