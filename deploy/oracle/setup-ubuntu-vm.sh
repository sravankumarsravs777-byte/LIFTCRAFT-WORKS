#!/usr/bin/env bash
# Oracle Cloud Always Free Ubuntu 24.04 LTS bootstrap script for LIFTCRAFT WORKS NestJS API.
# Review before executing. Run with sudo/root only on your dedicated Oracle VM.
set -euo pipefail

APP_USER="${APP_USER:-lcw}"
APP_DIR="/opt/liftcraft-works"
NODE_MAJOR="24"
PNPM_VERSION="12.26.0"

echo "[1/7] Updating OS packages and installing base dependencies..."
apt-get update -y
apt-get install -y curl git ca-certificates gnupg ufw nginx certbot python3-certbot-nginx

echo "[2/7] Configuring UFW firewall (SSH 22, HTTP 80, HTTPS 443)..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "[3/7] Installing Node.js ${NODE_MAJOR}.x and pnpm ${PNPM_VERSION}..."
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v)" != v${NODE_MAJOR}.* ]]; then
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi

corepack enable || npm install -g pnpm@"${PNPM_VERSION}"
npm install -g pm2

echo "[4/7] Creating non-root service user and log directories..."
if ! id "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash "${APP_USER}"
fi
mkdir -p "${APP_DIR}" /var/log/lcw /var/www/certbot
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}" /var/log/lcw

echo "[5/7] Next manual steps:"
echo "  1. Clone LIFTCRAFT-WORKS into ${APP_DIR} as ${APP_USER}"
echo "  2. Create ${APP_DIR}/backend/api/.env from backend/api/.env.example with production secrets"
echo "     (PORT=4000, NODE_ENV=production, STORAGE_DRIVER=supabase, MONGODB_URI=..., SUPABASE_URL=..., SUPABASE_SECRET_KEY=...)"
echo "  3. Add the VM static public IPv4 to MongoDB Atlas Network Access"
echo "  4. Build: sudo -u ${APP_USER} bash -lc 'cd ${APP_DIR} && pnpm install --frozen-lockfile && pnpm run build:shared && pnpm --filter @lcw/api run build'"
echo "  5. Start PM2: sudo -u ${APP_USER} bash -lc 'cd ${APP_DIR} && pm2 start ecosystem.config.cjs --env production && pm2 save'"
echo "  6. Enable startup: env PATH=\$PATH:/usr/bin pm2 startup systemd -u ${APP_USER} --hp /home/${APP_USER}"
echo "  7. Copy deploy/oracle/nginx-api.liftcraftworks.in.conf to /etc/nginx/sites-available/api.liftcraftworks.in"
echo "     Wait for DNS to point api.liftcraftworks.in -> VM public IP, then run:"
echo "     certbot --nginx -d api.liftcraftworks.in && systemctl reload nginx"
