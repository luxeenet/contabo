# Resellertz — Production VPS Deployment (`resellertz.space`)

## 1. Prerequisites
- An Ubuntu 22.04 or 24.04 VPS with root/sudo access.
- DNS `A` records for `resellertz.space` and `www.resellertz.space` pointing to your VPS public IP.
- Your GitHub repository URL.

## 2. One-Command VPS Deployment
SSH into your VPS and run:

```bash
curl -fsSL https://raw.githubusercontent.com/<YOUR_GITHUB_USER>/<YOUR_REPO>/main/deploy/setup-vps.sh | sudo REPO_URL="https://github.com/<YOUR_GITHUB_USER>/<YOUR_REPO>.git" bash
```

Or if you want to pass SonicPesa credentials non-interactively in the same single command:

```bash
curl -fsSL https://raw.githubusercontent.com/<YOUR_GITHUB_USER>/<YOUR_REPO>/main/deploy/setup-vps.sh | sudo REPO_URL="https://github.com/<YOUR_GITHUB_USER>/<YOUR_REPO>.git" SONICPESA_API_KEY="your_key" SONICPESA_API_SECRET="your_secret" bash
```

## 3. What the Script Configures Automatically
1. **System & Runtime**: Installs Node.js 22 LTS, Nginx, Certbot, SQLite3, Git, and configures UFW firewall (`22`, `80`, `443`).
2. **Database & Backups**: Initializes `/var/www/resellertz/data/resellertz.db` (SQLite WAL mode) and `/var/www/resellertz/data/uploads/tra` for TRA certificates, plus a daily backup job in `/etc/cron.daily/resellertz-db-backup` (14-day retention in `/var/backups/resellertz`).
3. **Backend Service**: Creates and enables `resellertz-api.service` via `systemd` on `127.0.0.1:3001`.
4. **Nginx & SSL**: Serves `/var/www/resellertz/dist`, proxies `/api/*` to `127.0.0.1:3001` (with `12M` upload limit for TRA certificates), and provisions Let's Encrypt HTTPS certificates via Certbot.

## 4. SonicPesa Webhook
In your SonicPesa Merchant Dashboard, set your webhook URL to:
`https://resellertz.space/api/webhooks/sonicpesa`
