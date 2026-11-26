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
STATUS_FILE="${APP_DIR}/.update-status.json"

write_status() {
  local stage="$1" dl="${2:-0}" total="${3:-0}" msg="${4:-}"
  printf '{"stage":"%s","downloaded_bytes":%s,"total_bytes":%s,"message":"%s"}\n' \
    "$stage" "$dl" "$total" "$msg" > "${STATUS_FILE}.tmp"
  chmod 0644 "${STATUS_FILE}.tmp"
  mv "${STATUS_FILE}.tmp" "${STATUS_FILE}"
}

# Auto-detect service user instead of hardcoding a username
APP_USER="${PANERUST_USER:-}"
if [[ -z "${APP_USER}" ]] && systemctl list-unit-files panerust.service >/dev/null 2>&1; then
  APP_USER="$(systemctl show -p User --value panerust 2>/dev/null || true)"
fi
if [[ -z "${APP_USER}" && -f "${APP_DIR}/.env" ]]; then
  APP_USER="$(stat -c '%U' "${APP_DIR}/.env" 2>/dev/null || true)"
fi
APP_USER="${APP_USER:-${SUDO_USER:-root}}"

POLL_PID=""
cleanup() {
  if [[ -n "${POLL_PID}" ]]; then
    kill "${POLL_PID}" 2>/dev/null || true
  fi
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

echo "[1/4] Mengunduh binary rilis terbaru & SHA256SUMS dari ${REPO}..."
TOTAL_BYTES="$(curl -fsSLI "${BASE_URL}/${ASSET_NAME}" 2>/dev/null | awk 'tolower($1)=="content-length:" {val=$2} END {gsub(/\r/,"",val); print val+0}')"
TOTAL_BYTES="${TOTAL_BYTES:-0}"
write_status "downloading" 0 "${TOTAL_BYTES}" "Mengunduh binary baru..."

(
  while true; do
    if [[ -f "${TMP_DIR}/${ASSET_NAME}" ]]; then
      CUR_BYTES="$(stat -c '%s' "${TMP_DIR}/${ASSET_NAME}" 2>/dev/null || echo 0)"
      write_status "downloading" "${CUR_BYTES}" "${TOTAL_BYTES}" "Mengunduh binary baru..."
    fi
    sleep 0.3
  done
) &
POLL_PID=$!

curl -fsSL "${BASE_URL}/${ASSET_NAME}" -o "${TMP_DIR}/${ASSET_NAME}"
kill "${POLL_PID}" 2>/dev/null || true
POLL_PID=""

FINAL_BYTES="$(stat -c '%s' "${TMP_DIR}/${ASSET_NAME}" 2>/dev/null || echo "${TOTAL_BYTES}")"
write_status "verifying" "${FINAL_BYTES}" "${FINAL_BYTES}" "Memverifikasi checksum SHA256..."
curl -fsSL "${BASE_URL}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"

echo "[2/4] Memverifikasi checksum SHA256..."
(cd "${TMP_DIR}" && sha256sum -c SHA256SUMS)

echo "[3/4] Backup binary lama & mengganti binary secara atomik (user: ${APP_USER})..."
write_status "installing" "${FINAL_BYTES}" "${FINAL_BYTES}" "Mengganti binary secara atomik..."
if [[ -f "${APP_DIR}/panerust" ]]; then
  cp -p "${APP_DIR}/panerust" "${APP_DIR}/panerust.bak"
fi
install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/${ASSET_NAME}" "${APP_DIR}/panerust.new"
mv "${APP_DIR}/panerust.new" "${APP_DIR}/panerust"

# Refresh helper scripts if available
if curl -fsSL "${BASE_URL}/update.sh" -o "${TMP_DIR}/update.sh" 2>/dev/null; then
  install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/update.sh" "${APP_DIR}/update.sh"
fi
if curl -fsSL "${BASE_URL}/uninstall.sh" -o "${TMP_DIR}/uninstall.sh" 2>/dev/null; then
  install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/uninstall.sh" "${APP_DIR}/uninstall.sh"
fi

echo "[4/4] Restart panerust.service (auto-rollback jika gagal)..."
write_status "restarting" "${FINAL_BYTES}" "${FINAL_BYTES}" "Merestart layanan PaneRust..."
if systemctl restart panerust && sleep 2 && systemctl is-active --quiet panerust; then
  rm -f "${APP_DIR}/panerust.bak" "${STATUS_FILE}"
  echo "Update PaneRust selesai! Konfigurasi .env, settings.json, dan apps.json tetap aman."
else
  write_status "error" "${FINAL_BYTES}" "${FINAL_BYTES}" "Restart gagal, melakukan rollback..."
  echo "ERROR: Service gagal aktif, melakukan rollback ke binary sebelumnya..."
  if [[ -f "${APP_DIR}/panerust.bak" ]]; then
    mv "${APP_DIR}/panerust.bak" "${APP_DIR}/panerust"
    systemctl restart panerust || true
  fi
  exit 1
fi
