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

## Subsequent Plugin Roadmap (Delivered Independently via `plugins-catalog.json`)

| Priority | Plugin ID | Pages Added to Sidebar | Purpose |
| :--- | :--- | :--- | :--- |
| 2 | `file-share` | Files, Shares, Users & API, Activity | Multi-root file manager, Drop/Download/Collab links, TUS upload, scoped users & API keys (spec: `PLUGIN_FILE_SHARE_SPEC.md`) |
| 3 | `docker-studio` | Images, Volumes, Networks, Prune | Full Docker storage & network management |
| 4 | `proxy-manager` | Domains, SSL Status, Proxy Config | Caddy/Nginx reverse proxy + automatic HTTPS |
| 5 | `web-terminal` | Terminal (upgraded to auto-managed) | Full-screen browser shell behind PaneRust auth |
| 6 | `db-backups` | Backup Jobs, Destinations, Restore | Scheduled `pg_dump`/`mysqldump`/volume backups |
| 7 | `cron-schedules` | Schedules & Run Logs | Host & `docker exec` cron job manager |
| 8 | `alerts-notify` | Channels & Alert Rules | Telegram, WhatsApp Bot, Discord, Webhook alerts |
| 9 | `app-templates` | App Store | 1-click Docker Compose catalog (Immich, DBs, etc.) |
| 10 | `firewall-security` | Firewall Rules & Fail2ban | UFW port manager with SSH/PaneRust lockout guard |
