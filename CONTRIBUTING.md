# Contributing to PaneRust

Thank you for your interest in contributing to **PaneRust**! PaneRust is designed to stay fast, predictable, and lightweight for low-power home servers and VPS nodes.

## Core Principles

1. **Keep the Core Lean**: Target a single-binary size under 20 MB and idle RAM under 20 MB. Avoid heavy runtime dependencies, OpenSSL/C-toolchain bloat, or background daemons in core.
2. **Opt-In Plugins Over Core Bloat**: New integrations (alerting bots, Compose stack catalogs, extra monitors) belong in separate opt-in plugins under `examples/plugins/` or external repos.
3. **Explicit Confirmation for Destructive Actions**: Any state-changing action (container stop/restart, file delete, poweroff/reboot, plugin uninstall, self-update) must require explicit user confirmation.
4. **Pure Rust + React**: Backend uses Rust (`axum`, `bollard` pipe-only, `sysinfo` minimal features); frontend uses React + TypeScript + Tailwind CSS v4 with local fonts only.

## Local Development

### Prerequisites
- Rust stable (`cargo`, `rustc`)
- Node.js 20+ and `npm`

### Run Backend Tests
```bash
cd backend
CARGO_BUILD_JOBS=4 cargo test
```

### Build Frontend & Release Binary
```bash
cd frontend
npm ci
npm run build

cd ../backend
CARGO_BUILD_JOBS=4 cargo build --release
```

### Shell Scripts Check
```bash
bash -n deploy/*.sh
```

## Pull Request Checklist

- All backend tests pass (`cargo test`) with zero compiler warnings.
- Frontend builds cleanly (`npm run build`).
- No secrets, `.env`, or user-specific paths are committed.
- New UI controls meet WCAG AA contrast, keyboard focus visibility, and `>= 44x44px` mobile tap targets.
- Update `CHANGELOG.md` under `[Unreleased]` when adding user-facing features or fixes.

## License

By contributing (including Pull Requests and Issues), you agree that your contributions will be licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE) (personal & non-commercial use; commercial use and resale prohibited without written permission from the copyright holder).
