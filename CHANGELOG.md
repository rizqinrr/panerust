# Changelog

All notable changes to PaneRust are documented in this file.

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
