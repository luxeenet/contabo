#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Attaches resellertz.space + Let's Encrypt SSL into existing /opt/video/docker/nginx.conf
# Zero downtime for video-nginx-1; uses host Nginx on 8080 + /etc/letsencrypt
# ==============================================================================

DOMAIN="${DOMAIN:-resellertz.space}"
WWW_DOMAIN="${WWW_DOMAIN:-www.resellertz.space}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@${DOMAIN}}"
DOCKER_NGINX_CONF="/opt/video/docker/nginx.conf"
CONTAINER_NAME="video-nginx-1"
HOST_GW_IP="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || echo '172.17.0.1')"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash attach-video-nginx.sh"
  exit 1
fi

if [[ ! -f "${DOCKER_NGINX_CONF}" ]]; then
  echo "ERROR: ${DOCKER_NGINX_CONF} not found."
  exit 1
fi

# 1. Allow Docker containers to reach host Nginx on port 8080 through UFW
ufw allow in on docker0 to any port 8080 proto tcp || true
ufw allow from 172.16.0.0/12 to any port 8080 proto tcp || true

# 2. Backup existing Docker nginx.conf
cp "${DOCKER_NGINX_CONF}" "${DOCKER_NGINX_CONF}.bak.$(date +%F-%H%M%S)"

# 3. Add HTTP server block first so Certbot webroot challenge works through video-nginx-1
if ! grep -q "server_name ${DOMAIN}" "${DOCKER_NGINX_CONF}"; then
  cat >> "${DOCKER_NGINX_CONF}" <<EOF

# --- Resellertz HTTP (ACME + Proxy) ---
server {
    listen 80;
    server_name ${DOMAIN} ${WWW_DOMAIN};
    client_max_body_size 12M;

    location / {
        proxy_pass http://${HOST_GW_IP}:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
fi

docker exec "${CONTAINER_NAME}" nginx -t
docker exec "${CONTAINER_NAME}" nginx -s reload

# 4. Issue SSL certificate using webroot served by host Nginx (/var/www/resellertz/dist)
mkdir -p /var/www/resellertz/dist/.well-known/acme-challenge
certbot certonly --webroot -w /var/www/resellertz/dist \
  -d "${DOMAIN}" -d "${WWW_DOMAIN}" \
  --non-interactive --agree-tos -m "${ADMIN_EMAIL}"

# 5. Add HTTPS 443 server block using shared /etc/letsencrypt certificates
if ! grep -q "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" "${DOCKER_NGINX_CONF}"; then
  cat >> "${DOCKER_NGINX_CONF}" <<EOF

# --- Resellertz HTTPS ---
server {
    listen 443 ssl;
    server_name ${DOMAIN} ${WWW_DOMAIN};
    client_max_body_size 12M;

    ssl_certificate /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;

    location / {
        proxy_pass http://${HOST_GW_IP}:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
EOF
fi

docker exec "${CONTAINER_NAME}" nginx -t
docker exec "${CONTAINER_NAME}" nginx -s reload

echo "=================================================================="
echo "Success! https://${DOMAIN} is now live through ${CONTAINER_NAME}."
echo "=================================================================="
