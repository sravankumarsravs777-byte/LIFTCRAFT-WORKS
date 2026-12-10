# LIFTCRAFT WORKS — Cloudflare Production Deployment, DNS & Rollback Guide

> **Policy:** No live Cloudflare deployment, DNS modification, secret creation, or database access change is performed automatically. All deploy workflows require manual `workflow_dispatch` execution after owner verification and approval.

---

## 1. Target Production Architecture

| Surface | Provider | Project / Service Name | Production Domain | Source Directory | Build Output |
|---|---|---|---|---|---|
| **Public Website** | Cloudflare Pages | `lcw-website` | `https://liftcraftworks.in` | `apps/website` | `apps/website/out` |
| **CRM Application** | Cloudflare Pages | `lcw-crm` | `https://crm.liftcraftworks.in` | `apps/crm` | `apps/crm/out` |
| **Backend API** | Cloudflare Workers | `lcw-api` (staging: `lcw-api-worker-staging`) | `https://api.liftcraftworks.in/api/v1` | `backend/worker` | `backend/worker/dist` |
| **Database** | MongoDB Atlas M0 | `LCW-PRODUCTION` / `LCW` | `lcw_production` (`lcw.iv2o7e5.mongodb.net`) | — | — |
| **Media Storage** | Cloudflare R2 | `lcw-public-website`, `lcw-operations-media`, `lcw-private-kyc` | Private bindings (`R2_PUBLIC`, `R2_MEDIA`, `R2_KYC`) | — | — |
| **Rollback API** | Node.js / NestJS | Preserved untouched | Node.js origin fallback | `backend/api` | `backend/api/dist` |

---

## 2. Completed Configuration vs. Pending Dashboard Actions

### Completed in Repository (Code & CI/CD Ready)
- **Website static export (`apps/website`):** `next.config.ts` configured with `output: 'export'`, `trailingSlash: true`, `images: { unoptimized: true }`, client-side live CMS hydration, security headers (`apps/website/public/_headers`), and `deploy-website.yml` targeting Cloudflare Pages project `lcw-website`.
- **CRM static export (`apps/crm`):** `next.config.ts` configured with `output: 'export'`, `trailingSlash: true`, `images: { unoptimized: true }`, production API default `https://api.liftcraftworks.in/api/v1`, security headers (`apps/crm/public/_headers`), and `deploy-crm.yml` targeting Cloudflare Pages project `lcw-crm`.
- **Worker API (`backend/worker`):** `wrangler.toml` configured for existing service `lcw-api` (top-level production) and `[env.staging]` (`lcw-api-worker-staging`), SQLite Durable Object `MongoPoolDO`, observability + trace sampling, and `deploy-worker.yml` (`deploy` for production, `deploy --env staging` for staging).
- **Manual-only deployments:** All three deploy workflows use `on: workflow_dispatch` (never deploy automatically on push) and validate required secrets + localhost URL absence before deploying.

### Pending Manual Actions (Cloudflare, GitHub & Atlas Dashboards)
1. **Cloudflare Pages projects:** Create (or verify existence of) Pages projects **`lcw-website`** and **`lcw-crm`** with **Production branch** set to `main`.
2. **Cloudflare Custom Domains & DNS:** Attach `liftcraftworks.in` (and `www.liftcraftworks.in`) to `lcw-website`, `crm.liftcraftworks.in` to `lcw-crm`, and `api.liftcraftworks.in` to Worker `lcw-api`.
3. **Cloudflare R2 Activation:** Enable R2 in Cloudflare Dashboard, create all three buckets (`lcw-public-website`, `lcw-operations-media`, `lcw-private-kyc`), keep all three private by default (especially `lcw-private-kyc`), and uncomment `[[r2_buckets]]` in `backend/worker/wrangler.toml`.
4. **Worker Secrets:** Set production secrets on `lcw-api` and separate staging secrets on `lcw-api-worker-staging` via `wrangler secret put`.
5. **GitHub Actions Secrets & Variables:** Add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `STAGING_API_BASE_URL` (plus optional `STAGING_SITE_URL` / `STAGING_CRM_URL`).
6. **MongoDB Atlas M0 Security:** Create least-privilege `lcw_app_user` (`readWrite@lcw_production` only), remove any `atlasAdmin` privilege from runtime credentials, and explicitly approve/configure Atlas network access for Worker egress IPs before live cutover.

---

## 3. Cloudflare DNS & Custom Domain Setup (`liftcraftworks.in`)

Ensure `liftcraftworks.in` is an active zone in your Cloudflare account with Cloudflare nameservers active and **SSL/TLS encryption mode = Full (strict)** (**Always Use HTTPS: On**).

### A. Public Website → Cloudflare Pages (`lcw-website`)
1. In Cloudflare Dashboard → **Workers & Pages → `lcw-website` → Custom domains**, add:
   - `liftcraftworks.in`
   - `www.liftcraftworks.in`
2. Cloudflare automatically creates the proxied DNS records pointing to `lcw-website.pages.dev` and provisions Universal SSL certificates.
3. Confirm there are no conflicting external `A` or `CNAME` records (such as old GitHub Pages IPs) on `@` or `www`.

### B. CRM Application → Cloudflare Pages (`lcw-crm`)
1. In Cloudflare Dashboard → **Workers & Pages → `lcw-crm` → Custom domains**, add **`crm.liftcraftworks.in`**.
2. Cloudflare automatically creates the proxied `CNAME` record (`crm` → `lcw-crm.pages.dev`) and provisions Universal SSL.

### C. Backend API → Cloudflare Workers (`lcw-api`)
1. Confirm the existing production Worker service **`lcw-api`** exists in your Cloudflare account so `wrangler deploy` updates it without creating a duplicate service.
2. In Cloudflare Dashboard → **Workers & Pages → `lcw-api` → Settings → Domains & Routes → Add Custom Domain**, add **`api.liftcraftworks.in`** (or uncomment `routes = [{ pattern = "api.liftcraftworks.in", custom_domain = true }]` in `backend/worker/wrangler.toml`).
3. Confirm no conflicting DNS record exists on `api.liftcraftworks.in`, wait for certificate activation, and verify HTTPS before switching clients.

---

## 4. Production & Staging Secrets Configuration

Never commit `.env`, `.dev.vars`, or raw credentials to Git.

### A. Cloudflare Worker Secrets (`backend/worker`)
Run once for **production** (`lcw-api`):
```powershell
cd backend/worker
pnpm exec wrangler secret put MONGODB_URI
pnpm exec wrangler secret put JWT_ACCESS_SECRET
pnpm exec wrangler secret put JWT_REFRESH_SECRET
pnpm exec wrangler secret put KYC_ENCRYPTION_KEY
```

Run separately for **staging** (`lcw-api-worker-staging`):
```powershell
cd backend/worker
pnpm exec wrangler secret put MONGODB_URI --env staging
pnpm exec wrangler secret put JWT_ACCESS_SECRET --env staging
pnpm exec wrangler secret put JWT_REFRESH_SECRET --env staging
pnpm exec wrangler secret put KYC_ENCRYPTION_KEY --env staging
```
- Production `MONGODB_URI` must use a restricted `lcw_app_user` scoped strictly to `readWrite@lcw_production`.
- Staging `MONGODB_URI` must target `lcw_staging` with a separate staging DB user and distinct JWT/KYC secrets.

### B. GitHub Actions Secrets & Variables
Under **GitHub Repository → Settings → Secrets and variables → Actions** (and GitHub Environments `production` / `staging`):
- **Secrets (required):**
  - `CLOUDFLARE_API_TOKEN` — permissions: **Workers Scripts: Edit**, **Cloudflare Pages: Edit**, **Account Settings: Read**
  - `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare Account ID
- **Variables (required for `staging` workflow runs):**
  - `STAGING_API_BASE_URL` — `https://<staging-worker-host>/api/v1` (both `deploy-website.yml` and `deploy-crm.yml` fail fast on staging if missing)
  - Optional: `STAGING_SITE_URL` (defaults to `https://staging.lcw-website.pages.dev`), `STAGING_CRM_URL` (defaults to `https://staging.lcw-crm.pages.dev`)

---

## 5. Cloudflare R2 Buckets & MongoDB Atlas Security

### Cloudflare R2 (`₹0/month` within 10 GB Free Tier)
1. Enable R2 in Cloudflare Dashboard and create:
   - `lcw-public-website`
   - `lcw-operations-media`
   - `lcw-private-kyc`
2. **Keep `lcw-private-kyc` strictly private.** Never enable `r2.dev` public URLs or custom public domains on `lcw-private-kyc`. All KYC access stays behind authenticated Worker RBAC + AES-256-GCM encryption (`KYC_ENCRYPTION_KEY`).
3. Once created, uncomment the three `[[r2_buckets]]` blocks (`R2_PUBLIC`, `R2_MEDIA`, `R2_KYC`) in `backend/worker/wrangler.toml`.

### MongoDB Atlas M0 (`lcw_production`)
- Do not weaken MongoDB authentication or use `atlasAdmin` credentials in `MONGODB_URI`.
- Because Cloudflare Workers Free edge isolates use dynamic outbound IPs, do **not** add `0.0.0.0/0` unless explicitly approved by the project owner with `lcw_app_user` (`readWrite@lcw_production` only) and TLS enabled.

---

## 6. Free-Tier Compatibility Reminders Before Go-Live

1. **Password Hashing vs. Workers Free `10 ms` CPU Cap:** Legacy `$2b$12$` `bcryptjs` hashes (~376 ms CPU) and high-iteration PBKDF2 (~93–222 ms) exceed Cloudflare Workers Free's `10 ms` CPU limit (`Error 1102`) on deployed edge isolates. Verify auth strategy before enabling high-volume password logins on Free-tier Workers.
2. **PDF Generation:** Server-side `pdfkit` (`backend/api`) is incompatible with Workers (`fs`/streams). Keep multi-page A4 PDF rendering on CRM client (`apps/crm`) or rollback NestJS `backend/api`.
3. **API Parity:** `backend/worker` Stage 3A implements Health, Auth (`crm/login`, `crm/mfa-verify`, `refresh`, `logout`, `me`), Public Website CMS (`/public/cms/*`), CRM CMS (`/cms/*`), Media/R2 (`/media*`, `/public/media/:id/file`, `/public/uploads/enquiry-image`), and Enquiries (`/public/enquiries`, `/enquiries*`). Remaining operational CRM routes remain in `backend/api` until Stage 3B parity is added.

---

## 7. Controlled Deployment & Rollback Procedures

### Controlled Deployment Order (`workflow_dispatch` only)
1. **Worker API (`lcw-api`):** Trigger **Deploy API to Cloudflare Workers** (`staging` first, then `production`) and verify `https://api.liftcraftworks.in/api/v1/health/ready` returns `{"success":true,"data":{"status":"ready","checks":{"database":"up"}}}`.
2. **CRM (`lcw-crm`):** Trigger **Deploy CRM to Cloudflare Pages** (`staging` first, then `production`) and verify login + CORS from `https://crm.liftcraftworks.in`.
3. **Website (`lcw-website`):** Trigger **Deploy Website to Cloudflare Pages** (`staging` first, then `production`) and verify `https://liftcraftworks.in` live CMS hydration and enquiry submission.

### Instant Rollback Procedure
- **Website (`lcw-website`) & CRM (`lcw-crm`) on Cloudflare Pages:**
  - Open **Cloudflare Dashboard → Workers & Pages → `<project>` → Deployments**, select the previous known-good deployment, and click **Rollback to this deployment** (or re-run the workflow on the prior known-good commit).
- **API (`lcw-api`) on Cloudflare Workers:**
  - **Worker rollback:** Open **Cloudflare Dashboard → Workers & Pages → `lcw-api` → Deployments → Rollback**, or run `pnpm exec wrangler rollback` inside `backend/worker`.
  - **Full NestJS fallback (`backend/api`):** `backend/api` is completely preserved. Start `pnpm run build:shared && pnpm run build:api && pnpm --filter @lcw/api run start` on a Node `>=22.11.0` host connected to `lcw_production`, and point `api.liftcraftworks.in` DNS to the Node origin. No MongoDB schema migration is required.
