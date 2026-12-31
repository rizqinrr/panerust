#!/usr/bin/env bash
set -euo pipefail

# One-time host setup script to run on Lenovo G40-30 (Ubuntu 26.04) with sudo.
if [[ $EUID -ne 0 ]]; then
  echo "Jalankan script ini dengan sudo: sudo ./setup-lenovo.sh"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_USER="merkury"
APP_DIR="/opt/panerust"
DATA_DIR="/home/${APP_USER}/storage"

echo "[1/5] Memastikan user ${APP_USER} tergabung dalam grup docker..."
usermod -aG docker "${APP_USER}"

echo "[2/5] Menyiapkan direktori ${APP_DIR} dan ${DATA_DIR}..."
mkdir -p "${APP_DIR}" "${DATA_DIR}"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}" "${DATA_DIR}"

echo "[3/5] Memasang udev rule untuk Lenovo conservation_mode..."
install -m 0644 "${SCRIPT_DIR}/99-panerust-battery.rules" /etc/udev/rules.d/99-panerust-battery.rules
udevadm control --reload-rules
udevadm trigger --subsystem-match=platform || true
for f in /sys/bus/platform/drivers/ideapad_acpi/*/conservation_mode; do
  if [[ -f "$f" ]]; then
    chown "${APP_USER}:${APP_USER}" "$f"
    chmod 0664 "$f"
  fi
done

echo "[4/5] Memasang aturan sudoers terbatas (reboot/poweroff saja)..."
install -m 0440 "${SCRIPT_DIR}/panerust-sudoers" /etc/sudoers.d/panerust
visudo -cf /etc/sudoers.d/panerust

echo "[5/5] Memasang systemd unit panerust.service..."
install -m 0644 "${SCRIPT_DIR}/panerust.service" /etc/systemd/system/panerust.service
systemctl daemon-reload
systemctl enable panerust.service

echo ""
echo "Setup Lenovo selesai!"
echo "Langkah berikutnya:"
echo "  1. Deploy binary dari Vivobook: ./deploy/deploy.sh"
echo "  2. Buat .env di ${APP_DIR}/.env dan jalankan: ${APP_DIR}/panerust hash-password"
echo "  3. Salin apps.json ke ${APP_DIR}/apps.json"
echo "  4. Jalankan service: sudo systemctl start panerust && sudo systemctl status panerust"
