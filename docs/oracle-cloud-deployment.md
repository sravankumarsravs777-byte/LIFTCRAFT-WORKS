# LIFTCRAFT WORKS (LCW) — Oracle Cloud Always Free VM Deployment Guide

This guide covers deploying the consolidated NestJS backend (`backend/api`) onto an Oracle Cloud Infrastructure (OCI) Always Free VM while keeping Website (`liftcraftworks.in`) and CRM (`crm.liftcraftworks.in`) on **Cloudflare Pages (static export)**, **MongoDB Atlas**, and **Supabase Storage**.

## 1. Why This Architecture Eliminates Cloudflare Workers Quota Burn

- **Static Websites (0 Workers requests):** `apps/website` (`66` static routes) and `apps/crm` (`34` static routes) both compile with `output: 'export'` and have no Pages Functions, Edge Middleware, or API proxy routes. Browser page loads and CDN asset hits consume **0 Cloudflare Workers requests**.
- **No Durable Object Fan-Out:** Previously, `lcw-api-worker-staging` called `MongoPoolDO` multiple times per HTTP request (`rateLimit`, auth lookup, dashboard `Promise.all` aggregations, audit logging), hitting Cloudflare's 100,000 Workers/DO requests per day Free limit.
- **Native Long-Lived Process:** NestJS on Oracle Cloud VM uses native Node.js Mongoose connection pooling directly against MongoDB Atlas (`mongodb+srv://`), removing Durable Objects completely.

## 2. Oracle Cloud Always Free VM Sizing & Capacity Notes

- **Primary choice (x86_64):** `VM.Standard.E2.1.Micro` (1 OCPU, 1 GB RAM) or
- **ARM64 (Recommended if capacity is available in your home region):** `VM.Standard.A1.Flex` (2–4 OCPUs, 6–12 GB RAM — Always Free allows up to 4 OCPUs and 24 GB RAM across A1 instances).
- **Important E2.1.Micro note (1 GB RAM):** Configure a 2 GB Linux swap file if running on 1 GB RAM so `pnpm install` / TypeScript builds do not OOM, or build artifacts in CI and sync `dist/` or allocate swap before building. Keep PM2 `max_memory_restart: '512M'` cleanly within RAM limits.
- **Regional capacity:** OCI Free Tier `A1.Flex` capacity can be temporarily full in some Availability Domains (`AD-1`/`AD-2`/`AD-3`). Try switching Availability Domains in the same region during creation, or start with `E2.1.Micro` + swap.

## 3. Step-by-Step Provisioning & Security Hardening

1. **Create Ubuntu 24.04 LTS Compute Instance** in OCI with a Reserved Public IPv4 address.
2. **OCI VCN Security List (Ingress Rules):**
   - Allow `TCP 22` (SSH — restrict CIDR to your admin IP if possible)
   - Allow `TCP 80` (`0.0.0.0/0`, for ACME/Certbot & HTTPS redirect)
   - Allow `TCP 443` (`0.0.0.0/0`, HTTPS API traffic)
3. **Bootstrap the VM:** Review [`deploy/oracle/setup-ubuntu-vm.sh`](../deploy/oracle/setup-ubuntu-vm.sh) and run it on the VM as `root`/`sudo`.
4. **MongoDB Atlas Network Access:**
   - Add the VM's reserved public IPv4 address to Atlas IP Access List for the staging/production cluster (never leave `0.0.0.0/0` enabled permanently once verified).
5. **Configure Environment Variables (Never commit `.env`):**
   - Copy `backend/api/.env.example` to `/opt/liftcraft-works/backend/api/.env` (`chmod 600 .env`).
   - Required production values:
     - `NODE_ENV=production`
     - `PORT=4000`
     - `MONGODB_URI=...` (pointing explicitly to `lcw_production`; staging must use `lcw_staging`)
     - `STORAGE_DRIVER=supabase`
     - `SUPABASE_URL=...`
     - `SUPABASE_SECRET_KEY=...`
     - `SUPABASE_PUBLIC_BUCKET=lcw-public-media`
     - `SUPABASE_PRIVATE_BUCKET=lcw-private-documents`
     - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `KYC_ENCRYPTION_KEY` (each >= 32 random chars, separate per environment)
     - `CORS_ORIGINS=https://liftcraftworks.in,https://www.liftcraftworks.in,https://crm.liftcraftworks.in`
     - `WEBSITE_URL=https://liftcraftworks.in`, `CRM_URL=https://crm.liftcraftworks.in`
6. **Build & Start PM2:**
   ```bash
   cd /opt/liftcraft-works
   pnpm install --frozen-lockfile
   pnpm run build:shared
   pnpm --filter @lcw/api run build
   pm2 start ecosystem.config.cjs --env production
   pm2 save
   ```
7. **Verify Local Health Before DNS Cutover:**
   ```bash
   curl -fsS http://127.0.0.1:4000/api/v1/health/ready
   ```
8. **Configure Nginx & HTTPS (After DNS Cutover Preparation):**
   - Copy [`deploy/oracle/nginx-api.liftcraftworks.in.conf`](../deploy/oracle/nginx-api.liftcraftworks.in.conf) to `/etc/nginx/sites-available/api.liftcraftworks.in` and symlink to `sites-enabled`.
   - Point DNS `A` record (`api.liftcraftworks.in` or temporary cutover domain `api-origin.liftcraftworks.in` first!) to the OCI VM IP.
   - Issue Let's Encrypt TLS cert: `sudo certbot --nginx -d api.liftcraftworks.in`.
   - Note for Cloudflare DNS proxy: set SSL/TLS encryption mode to **Full (strict)** once Certbot is active.

## 4. Cutover Sequence (Staging First, Zero Downtime)

1. Point staging first via `vars.STAGING_API_BASE_URL` in GitHub Actions to the staging OCI/Origin API URL and redeploy staging Website, staging CRM, and a staging APK build (`STAGING_API_BASE_URL` / flavor config).
2. Run E2E smoke tests (`health`, `health/ready`, CRM login, website enquiry + private image upload, technician registration `PENDING_APPROVAL`, Super Admin approve + setup-password, PBKDF2/bcrypt login, KYC signed URL, media upload, CORS headers).
3. Keep the existing Cloudflare Worker intact during a 24–72 hour bake period as an instant fallback.
4. For production cutover, switch `api.liftcraftworks.in` DNS to the OCI VM IP (keep low TTL = 60–300s prior to cutover).
5. Decommission unused Cloudflare Workers ONLY after monitoring confirms zero traffic on Workers for several days.

## 5. Rollback & Recovery Procedures

- **Immediate API Rollback (DNS):** Revert the `api.liftcraftworks.in` Cloudflare DNS record (TTL 60s) back to the previous Cloudflare Worker custom domain/route target (Worker remains intact until post-cutover signoff).
- **Immediate Code Rollback on VM:**
  ```bash
  cd /opt/liftcraft-works
  git checkout <previous-known-good-tag-or-commit>
  pnpm install --frozen-lockfile && pnpm run build:shared && pnpm --filter @lcw/api run build
  pm2 reload lcw-api --env production
  ```
- **Logs & Diagnostics:** `pm2 logs lcw-api --lines 100`, `sudo tail -n 100 /var/log/nginx/error.log`.
- **Backup Verification:** Verify MongoDB Atlas automated continuous/snapshot backups are enabled for `lcw_production`, and keep `backend/api/.env` backed up in your encrypted password manager (never in Git).
