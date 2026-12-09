#!/usr/bin/env bash
set -euo pipefail

# Clean uninstaller for PaneRust.
# Usage:
#   sudo /opt/panerust/uninstall.sh
#   curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/deploy/uninstall.sh | sudo bash
#   sudo /opt/panerust/uninstall.sh --purge   # non-interactive, removes backup data too

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (e.g. sudo $0)"
  exit 1
fi

APP_DIR="${PANERUST_APP_DIR:-/opt/panerust}"
PURGE_DATA=false
if [[ "${1:-}" == "--purge" ]]; then
  PURGE_DATA=true
fi

DATA_DIR=""
if [[ -f "${APP_DIR}/.env" ]]; then
  DATA_DIR="$(grep -E '^PANERUST_DATA_DIR=' "${APP_DIR}/.env" | head -n 1 | cut -d= -f2- | tr -d "\"'" || true)"
fi

echo "PaneRust Uninstaller"
echo "Items to be removed:"
echo "  - systemd service : /etc/systemd/system/panerust.service"
echo "  - sudoers rule    : /etc/sudoers.d/panerust"
echo "  - udev rule       : /etc/udev/rules.d/99-panerust-battery.rules"
echo "  - app directory   : ${APP_DIR} (binary, .env, settings.json, apps.json, plugins/)"
if [[ -n "${DATA_DIR}" && -d "${DATA_DIR}" ]]; then
  echo "  - backup storage  : ${DATA_DIR} (kept by default unless confirmed)"
fi
echo ""

if [[ "${PURGE_DATA}" != "true" ]]; then
  if [[ ! -e /dev/tty ]]; then
    echo "No interactive TTY available. Re-run with --purge or from an interactive shell."
    exit 1
  fi

  read -r -p "Are you sure you want to uninstall PaneRust? [y/N]: " CONFIRM_UNINSTALL </dev/tty
  if [[ ! "${CONFIRM_UNINSTALL}" =~ ^[Yy]$ ]]; then
    echo "Uninstall canceled."
    exit 0
  fi

  if [[ -n "${DATA_DIR}" && -d "${DATA_DIR}" ]]; then
    echo ""
    read -r -p "Also delete backup storage (${DATA_DIR})? Type 'HAPUS DATA' to delete, or press Enter to keep: " CONFIRM_DATA </dev/tty
    if [[ "${CONFIRM_DATA}" == "HAPUS DATA" ]]; then
      PURGE_DATA=true
    fi
  fi
fi

echo "[1/5] Stopping and disabling panerust.service..."
systemctl stop panerust 2>/dev/null || true
systemctl disable panerust 2>/dev/null || true

echo "[2/5] Removing systemd unit..."
rm -f /etc/systemd/system/panerust.service
systemctl daemon-reload

echo "[3/5] Removing sudoers and udev rules..."
rm -f /etc/sudoers.d/panerust
if [[ -f /etc/udev/rules.d/99-panerust-battery.rules ]]; then
  rm -f /etc/udev/rules.d/99-panerust-battery.rules
  udevadm control --reload-rules || true
fi

echo "[4/5] Removing ${APP_DIR}..."
rm -rf "${APP_DIR}"

echo "[5/5] Backup storage handling..."
if [[ "${PURGE_DATA}" == "true" && -n "${DATA_DIR}" && -d "${DATA_DIR}" ]]; then
  rm -rf "${DATA_DIR}"
  echo "Removed backup storage: ${DATA_DIR}"
elif [[ -n "${DATA_DIR}" && -d "${DATA_DIR}" ]]; then
  echo "Kept backup storage intact at: ${DATA_DIR}"
fi

echo ""
echo "PaneRust has been uninstalled cleanly."
