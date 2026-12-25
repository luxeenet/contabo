#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Resellertz — One-Command Production VPS Installer (Ubuntu 22.04 / 24.04)
# Domain: resellertz.space
# Configures: Node.js 22, SQLite DB + Daily Backups, systemd API, Nginx, SSL
# ==============================================================================

DOMAIN="${DOMAIN:-resellertz.space}"
WWW_DOMAIN="${WWW_DOMAIN:-www.resellertz.space}"
APP_DIR="${APP_DIR:-/var/www/resellertz}"
REPO_URL="${REPO_URL:-}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@${DOMAIN}}"
SONICPESA_API_KEY="${SONICPESA_API_KEY:-}"
SONICPESA_API_SECRET="${SONICPESA_API_SECRET:-}"

if [[ $EUID -ne 0 ]]; then
  echo "Please run this script as root (e.g. sudo bash setup-vps.sh)"
  exit 1
fi

echo "==> [1/7] Installing system packages (curl, git, nginx, certbot, sqlite3, ufw)..."
apt-get update -y
apt-get install -y curl git nginx certbot python3-certbot-nginx sqlite3 ufw

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 22 ]]; then
  echo "==> [2/7] Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> [3/7] Cloning or updating Resellertz repository in ${APP_DIR}..."
if [[ -d "${APP_DIR}/.git" ]]; then
  git -C "${APP_DIR}" pull --ff-only
else
  if [[ -z "${REPO_URL}" ]]; then
    read -rp "Enter your GitHub repository URL (e.g. https://github.com/user/resellertz.git): " REPO_URL </dev/tty
  fi
  rm -rf "${APP_DIR}"
  git clone "${REPO_URL}" "${APP_DIR}"
fi

cd "${APP_DIR}"

echo "==> [4/7] Configuring .env and persistent SQLite database..."
mkdir -p "${APP_DIR}/data/uploads/tra" /var/backups/resellertz

if [[ ! -f "${APP_DIR}/.env" ]]; then
  if [[ -z "${SONICPESA_API_KEY}" ]]; then
    read -rp "Enter SONICPESA_API_KEY (leave blank to configure later): " SONICPESA_API_KEY </dev/tty
  fi
  if [[ -z "${SONICPESA_API_SECRET}" ]]; then
    read -rsp "Enter SONICPESA_API_SECRET (hidden, leave blank to configure later): " SONICPESA_API_SECRET </dev/tty
    echo ""
  fi

  cat > "${APP_DIR}/.env" <<EOF
VITE_BRAND_NAME=Resellertz
VITE_BRAND_TAGLINE=Tanzania Wholesale Infrastructure
VITE_SUPPORT_EMAIL=support@${DOMAIN}
VITE_BRAND_DOMAIN=${DOMAIN}
VITE_USD_TO_TZS_RATE=2650
WEBHOOK_URL=https://${DOMAIN}/api/webhooks/sonicpesa

SONICPESA_BASE_URL=https://api.sonicpesa.com/api/v1
SONICPESA_API_KEY=${SONICPESA_API_KEY}
SONICPESA_API_SECRET=${SONICPESA_API_SECRET}
PORT=3001
DB_PATH=${APP_DIR}/data/resellertz.db
EOF
  chmod 600 "${APP_DIR}/.env"
fi

echo "==> [5/7] Installing dependencies & building frontend..."
npm ci
npm run build

# Initialize SQLite database schema & seed data cleanly
node -e "import('./server/db.mjs').then(m => { const db = m.getDb(); db.close(); console.log('SQLite database initialized.'); })"

# Automated daily SQLite backup cron (retains 14 days)
cat > /etc/cron.daily/resellertz-db-backup <<'CRON'
#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/var/backups/resellertz"
DB_FILE="/var/www/resellertz/data/resellertz.db"
mkdir -p "${BACKUP_DIR}"
if [[ -f "${DB_FILE}" ]]; then
  sqlite3 "${DB_FILE}" ".backup '${BACKUP_DIR}/resellertz-$(date +%F).db'"
  find "${BACKUP_DIR}" -type f -name 'resellertz-*.db' -mtime +14 -delete
fi
CRON
chmod +x /etc/cron.daily/resellertz-db-backup

echo "==> [6/7] Configuring systemd service (resellertz-api)..."
cat > /etc/systemd/system/resellertz-api.service <<EOF
[Unit]
Description=Resellertz B2B API Server
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/node ${APP_DIR}/server/index.mjs
Restart=always
RestartSec=5
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target
EOF

chown -R www-data:www-data "${APP_DIR}/data"
systemctl daemon-reload
systemctl enable --now resellertz-api

echo "==> [7/7] Configuring Nginx for ${DOMAIN}..."
# Auto-detect if port 80 is already used by an existing Docker reverse proxy
NGINX_PORT="80"
if ss -tulpn | grep -qE ':80\b'; then
  echo "Port 80 is already in use (e.g. Docker reverse proxy). Configuring Resellertz Nginx on port 8080."
  NGINX_PORT="8080"
fi

cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen ${NGINX_PORT};
    server_name ${DOMAIN} ${WWW_DOMAIN} _;

    root ${APP_DIR}/dist;
    index index.html;

    client_max_body_size 12M;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
rm -f /etc/nginx/sites-enabled/default
nginx -t
if ! systemctl enable --now nginx || ! systemctl restart nginx; then
  echo "ERROR: Nginx failed to start."
  journalctl -xeu nginx.service -n 20 --no-pager || true
  exit 1
fi

# Firewall
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

# Obtain / renew SSL certificate only when Nginx owns port 80 directly
if [[ "${NGINX_PORT}" == "80" ]]; then
  if certbot --nginx -d "${DOMAIN}" -d "${WWW_DOMAIN}" --non-interactive --agree-tos -m "${ADMIN_EMAIL}" --redirect; then
    echo "SSL certificate installed for https://${DOMAIN}"
  else
    echo "WARNING: Certbot could not issue SSL yet. Ensure DNS A records point to this VPS, then run:"
    echo "  sudo certbot --nginx -d ${DOMAIN} -d ${WWW_DOMAIN}"
  fi
else
  echo "------------------------------------------------------------------"
  echo "Nginx is listening on port 8080 behind your existing Docker proxy."
  echo "Point your Docker reverse proxy for ${DOMAIN} (and www.${DOMAIN}) to:"
  echo "  http://172.17.0.1:8080  (or http://host.docker.internal:8080)"
  echo "------------------------------------------------------------------"
fi

echo "=================================================================="
echo "Resellertz deployment complete!"
echo "URL:          https://${DOMAIN}"
echo "Webhook URL:  https://${DOMAIN}/api/webhooks/sonicpesa"
echo "API Service:  systemctl status resellertz-api"
echo "DB Backups:   /var/backups/resellertz (daily via cron)"
echo "=================================================================="
