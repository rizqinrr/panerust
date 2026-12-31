#!/usr/bin/env bash
set -euo pipefail

# Build frontend + pure-Rust single binary on Vivobook, then deploy to Lenovo G40-30.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_HOST="${PANERUST_TARGET_HOST:-merkury@192.168.10.10}"
TARGET_DIR="${PANERUST_TARGET_DIR:-/opt/panerust}"

echo "[1/3] Build frontend production bundle..."
(cd "${ROOT_DIR}/frontend" && npm run build)

echo "[2/3] Build single-binary Rust release (CARGO_BUILD_JOBS=4)..."
(cd "${ROOT_DIR}/backend" && CARGO_BUILD_JOBS=4 cargo build --release)

BIN_PATH="${ROOT_DIR}/backend/target/release/panerust"
echo "Ukuran binary: $(du -h "${BIN_PATH}" | cut -f1)"

echo "[3/3] Mengirim binary ke ${TARGET_HOST}:${TARGET_DIR} dan restart service..."
scp "${BIN_PATH}" "${TARGET_HOST}:${TARGET_DIR}/panerust.new"
ssh "${TARGET_HOST}" "mv ${TARGET_DIR}/panerust.new ${TARGET_DIR}/panerust && chmod +x ${TARGET_DIR}/panerust && sudo systemctl restart panerust && sudo systemctl is-active panerust"

echo "Deploy selesai! Akses panel di http://192.168.10.10:1111"
