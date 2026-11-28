# PaneRust

A lightweight, single-binary Rust control panel and backup file manager built for low-power Linux home servers and VPS hosts.

- **Single binary:** ~4.5 MB (`x86_64-unknown-linux-gnu`), zero external C dependencies (no OpenSSL), embedded React + Tailwind frontend + offline WOFF2 fonts via `rust-embed`.
- **Non-root systemd:** runs as a regular user (`MemoryMax=64M`) with scoped `sudoers` for reboot/poweroff/updater and automatic optional battery guard detection on laptops.
- **Modular & Opt-In Plugins:** core stays minimal; optional plugins live separately in `PANERUST_PLUGINS_DIR` (`0` overhead when unused). See [PLUGINS.md](PLUGINS.md).

## Quick Install (Ubuntu / Debian x86_64)

```bash
curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/deploy/install.sh | sudo bash
```

The installer verifies the release `SHA256SUMS`, sets up `/opt/panerust/.env`, and enables `panerust.service` on port `1111`. Default login is `admin` / `admin` (change your password in **Settings** right after signing in).

- **Landing & Docs:** [rizqinrr.github.io/panerust](https://rizqinrr.github.io/panerust/) · [Documentation](https://rizqinrr.github.io/panerust/docs/)
- **Safe Upgrade:** `sudo /opt/panerust/update.sh`
- **Clean Uninstall:** `sudo /opt/panerust/uninstall.sh`

## Core Modules

1. **Unified Dashboard & Telemetry:** Single-card host overview (OS, kernel/arch, CPU model, IP, uptime), 6 live metrics (CPU, Memory, Disk, Swap, Load average, Network RX/TX), listening ports, deduplicated physical disks, and filterable All Containers table with CPU/Memory/Network history sparklines.
2. **Docker Manager:** Fast container listing, cached on-demand stats, start/stop/restart with `protected_containers` exact-name confirmation, and capped SSE live logs (`200` tail lines, max `2` concurrent streams).
3. **Backup File Manager:** Sandboxed `FileVault` (blocks path traversal & symlink escape), sequential streaming uploads with a `500 MiB` free-disk floor, overwrite protection, and native HTTP `Range` resumable downloads.
4. **Settings & Updates:** Persistent `settings.json` (`0600`) for changing username/email/password, timezone clock (`Asia/Jakarta` default), dynamic `apps.json` editor with Docker auto-detect, and safe binary updates via `sudo /opt/panerust/update.sh`.

## Build from Source

```bash
(cd frontend && npm install && npm run build)
(cd backend && CARGO_BUILD_JOBS=4 cargo build --release)
./backend/target/release/panerust hash-password
```

## License

[MIT](LICENSE)
