#!/usr/bin/env bash
set -euo pipefail

# Universal zero-interaction 1-line installer for PaneRust (x86_64 Linux).
# Default login: admin / admin (change it right after first sign-in in Settings).
# Usage: curl -fsSL https://raw.githubusercontent.com/rizqinrr/panerust/main/deploy/install.sh | sudo bash

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (e.g. curl ... | sudo bash)"
  exit 1
fi

ARCH="$(uname -m)"
if [[ "${ARCH}" != "x86_64" ]]; then
  echo "Unsupported architecture: ${ARCH}. Prebuilt releases currently target x86_64."
  exit 1
fi

REPO="${PANERUST_REPO:-rizqinrr/panerust}"
APP_USER="${PANERUST_USER:-${SUDO_USER:-root}}"
APP_DIR="${PANERUST_APP_DIR:-/opt/panerust}"
PORT="${PANERUST_PORT:-1111}"

if [[ "${APP_USER}" == "root" ]]; then
  DATA_DIR="${PANERUST_DATA_DIR:-/var/lib/panerust/storage}"
else
  HOME_DIR="$(getent passwd "${APP_USER}" | cut -d: -f6)"
  DATA_DIR="${PANERUST_DATA_DIR:-${HOME_DIR}/panerust-storage}"
fi

BASE_URL="https://github.com/${REPO}/releases/latest/download"
TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "${TMP_DIR}"; }
trap cleanup EXIT

echo "[1/6] Downloading PaneRust release binary and SHA256SUMS..."
curl -fsSL "${BASE_URL}/panerust-linux-x86_64" -o "${TMP_DIR}/panerust-linux-x86_64"
curl -fsSL "${BASE_URL}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"
curl -fsSL "${BASE_URL}/update.sh" -o "${TMP_DIR}/update.sh"
curl -fsSL "${BASE_URL}/uninstall.sh" -o "${TMP_DIR}/uninstall.sh"

echo "[2/6] Verifying SHA256 checksum..."
(cd "${TMP_DIR}" && sha256sum -c SHA256SUMS)

echo "[3/6] Installing binary to ${APP_DIR} (service user: ${APP_USER})..."
mkdir -p "${APP_DIR}" "${DATA_DIR}" "${APP_DIR}/plugins"
install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/panerust-linux-x86_64" "${APP_DIR}/panerust"
install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/update.sh" "${APP_DIR}/update.sh"
install -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${TMP_DIR}/uninstall.sh" "${APP_DIR}/uninstall.sh"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}" "${DATA_DIR}"

if [[ "${PORT}" -lt 1024 ]] && command -v setcap >/dev/null 2>&1; then
  setcap 'cap_net_bind_service=+ep' "${APP_DIR}/panerust" || true
fi

if [[ "${PANERUST_INSTALL_DOCKER:-true}" != "false" ]] && ! command -v docker >/dev/null 2>&1; then
  echo "[3b/6] Docker not found; installing Docker Engine via get.docker.com..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker || true
fi

if getent group docker >/dev/null 2>&1 && [[ "${APP_USER}" != "root" ]]; then
  usermod -aG docker "${APP_USER}"
fi

echo "[4/6] Configuring environment..."
if [[ ! -f "${APP_DIR}/.env" ]]; then
  if command -v openssl >/dev/null 2>&1; then
    SESSION_SECRET="$(openssl rand -hex 32)"
  else
    SESSION_SECRET="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi

  cat > "${APP_DIR}/.env" <<EOF
PANERUST_HOST=0.0.0.0
PANERUST_PORT=${PORT}
SESSION_SECRET=${SESSION_SECRET}
ADMIN_USER=admin
ADMIN_EMAIL=
ADMIN_PASSWORD_HASH=
PANERUST_DATA_DIR=${DATA_DIR}
PANERUST_APPS_CONFIG=${APP_DIR}/apps.json
PANERUST_SETTINGS_PATH=${APP_DIR}/settings.json
PANERUST_PLUGINS_DIR=${APP_DIR}/plugins
PANERUST_TIMEZONE=Asia/Jakarta
PANERUST_CHECK_UPDATES=true
PANERUST_POWER_DRY_RUN=false
EOF
  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/.env"
  chmod 0600 "${APP_DIR}/.env"
else
  echo "Existing ${APP_DIR}/.env found, preserving user configuration."
fi

if [[ ! -f "${APP_DIR}/apps.json" ]]; then
  cat > "${APP_DIR}/apps.json" <<'EOF'
{
  "apps": [],
  "protected_containers": []
}
EOF
  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/apps.json"
fi

echo "[5/6] Setting up least-privilege sudoers and udev (if Lenovo ideapad_acpi)..."
if [[ "${APP_USER}" != "root" ]]; then
  cat > /etc/sudoers.d/panerust <<EOF
${APP_USER} ALL=(root) NOPASSWD: /usr/bin/systemctl reboot, /usr/bin/systemctl poweroff, /opt/panerust/update.sh
EOF
  chmod 0440 /etc/sudoers.d/panerust
  visudo -cf /etc/sudoers.d/panerust
fi

if [[ -d /sys/bus/platform/drivers/ideapad_acpi ]]; then
  cat > /etc/udev/rules.d/99-panerust-battery.rules <<EOF
ACTION=="add|change", SUBSYSTEM=="platform", DRIVER=="ideapad_acpi", RUN+="/bin/sh -c 'chown ${APP_USER}:${APP_USER} /sys\$devpath/conservation_mode && chmod 0664 /sys\$devpath/conservation_mode'"
EOF
  udevadm control --reload-rules || true
  for f in /sys/bus/platform/drivers/ideapad_acpi/*/conservation_mode; do
    if [[ -f "$f" ]]; then
      chown "${APP_USER}:${APP_USER}" "$f"
      chmod 0664 "$f"
    fi
  done
fi

echo "[6/6] Installing and starting systemd service..."
DOCKER_GROUP_LINE=""
if getent group docker >/dev/null 2>&1; then
  DOCKER_GROUP_LINE="SupplementaryGroups=docker"
fi

cat > /etc/systemd/system/panerust.service <<EOF
[Unit]
Description=PaneRust Home Server Control Panel
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
${DOCKER_GROUP_LINE}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=${APP_DIR}/panerust
Restart=on-failure
RestartSec=3
MemoryMax=64M
TasksMax=64
LimitNOFILE=4096
PrivateTmp=true
ProtectSystem=full
ProtectHome=false

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now panerust
sleep 1
systemctl is-active --quiet panerust

LAN_IP="$(hostname -I | awk '{print $1}')"
PUBLIC_IP="$(curl -fsS --max-time 2 https://api.ipify.org 2>/dev/null || true)"
DISPLAY_IP="${PUBLIC_IP:-${LAN_IP:-127.0.0.1}}"

echo ""
echo "PaneRust installed and running!"
echo "  URL             : http://${DISPLAY_IP}:${PORT}"
if [[ -n "${PUBLIC_IP}" && -n "${LAN_IP}" && "${PUBLIC_IP}" != "${LAN_IP}" ]]; then
  echo "  Private/LAN IP  : http://${LAN_IP}:${PORT}"
fi
echo "  Default Login   : admin / admin  (change password in Settings after login)"
echo "  Config          : ${APP_DIR}/.env"
echo "  Update command  : sudo ${APP_DIR}/update.sh"
echo "  Uninstall       : sudo ${APP_DIR}/uninstall.sh"
echo ""
echo "Note: Make sure TCP port ${PORT} is allowed in your cloud firewall / UFW."
