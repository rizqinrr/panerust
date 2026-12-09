#!/usr/bin/env bash
set -euo pipefail

# Safe updater for PaneRust: replaces ONLY the binary with SHA256 verification and auto-rollback.
# Never modifies .env, settings.json, apps.json, plugins/, or PANERUST_DATA_DIR.
if [[ $EUID -ne 0 ]]; then
  echo "Jalankan dengan sudo: sudo $0"
  exit 1
fi

REPO="${PANERUST_REPO:-rizqinrr/panerust}"
APP_DIR="${PANERUST_APP_DIR:-/opt/panerust}"
ASSET_NAME="panerust-linux-x86_64"
BASE_URL="https://github.com/${REPO}/releases/latest/download"
TMP_DIR="$(mktemp -d)"

# Auto-detect service user instead of hardcoding a username
APP_USER="${PANERUST_USER:-}"
if [[ -z "${APP_USER}" ]] && systemctl list-unit-files panerust.service >/dev/null 2>&1; then
  APP_USER="$(systemctl show -p User --value panerust 2>/dev/null || true)"
fi
if [[ -z "${APP_USER}" && -f "${APP_DIR}/.env" ]]; then
  APP_USER="$(stat -c '%U' "${APP_DIR}/.env" 2>/dev/null || true)"
fi
APP_USER="${APP_USER:-${SUDO_USER:-root}}"

cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

echo "[1/4] Mengunduh binary rilis terbaru & SHA256SUMS dari ${REPO}..."
curl -fsSL "${BASE_URL}/${ASSET_NAME}" -o "${TMP_DIR}/${ASSET_NAME}"
curl -fsSL "${BASE_URL}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"

echo "[2/4] Memverifikasi checksum SHA256..."
(cd "${TMP_DIR}" && sha256sum -c SHA256SUMS)

echo "[3/4] Backup binary lama & mengganti binary secara atomik (user: ${APP_USER})..."
if [[ -f "${APP_DIR}/panerust" ]]; then
  cp -p "${APP_DIR}/panerust" "${APP_DIR}/panerust.bak"
fi
install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/${ASSET_NAME}" "${APP_DIR}/panerust.new"
mv "${APP_DIR}/panerust.new" "${APP_DIR}/panerust"

# Refresh helper scripts if available
if curl -fsSL "${BASE_URL}/uninstall.sh" -o "${TMP_DIR}/uninstall.sh" 2>/dev/null; then
  install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/uninstall.sh" "${APP_DIR}/uninstall.sh"
fi

echo "[4/4] Restart panerust.service (auto-rollback jika gagal)..."
if systemctl restart panerust && sleep 2 && systemctl is-active --quiet panerust; then
  rm -f "${APP_DIR}/panerust.bak"
  echo "Update PaneRust selesai! Konfigurasi .env, settings.json, dan apps.json tetap aman."
else
  echo "ERROR: Service gagal aktif, melakukan rollback ke binary sebelumnya..."
  if [[ -f "${APP_DIR}/panerust.bak" ]]; then
    mv "${APP_DIR}/panerust.bak" "${APP_DIR}/panerust"
    systemctl restart panerust || true
  fi
  exit 1
fi
