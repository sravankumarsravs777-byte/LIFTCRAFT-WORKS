# LIFTCRAFT WORKS — Cloudflare Workers API (`@lcw/worker`)

Edge REST API targeting `https://api.liftcraftworks.in/api/v1` using **Hono**, **TypeScript**, **MongoDB (`mongodb` + `MongoPoolDO` SQLite-backed Durable Object)**, and **Supabase Storage**.

> The existing NestJS backend (`backend/api`) is preserved untouched as the full-feature Node.js rollback target.

## Local Development
1. Copy `.dev.vars.example` to `.dev.vars` (gitignored) and populate real secrets.
2. Run:
   ```powershell
   pnpm --filter @lcw/worker run dev
   ```
3. Probe readiness:
   ```powershell
   curl.exe -s http://127.0.0.1:8787/api/v1/health/ready
   ```

## Production Secrets (Wrangler)
Never store secrets in `wrangler.toml`. Set via Wrangler CLI:
```powershell
cd backend/worker
pnpm exec wrangler secret put MONGODB_URI
pnpm exec wrangler secret put JWT_ACCESS_SECRET
pnpm exec wrangler secret put JWT_REFRESH_SECRET
pnpm exec wrangler secret put KYC_ENCRYPTION_KEY
pnpm exec wrangler secret put SUPABASE_URL
pnpm exec wrangler secret put SUPABASE_SECRET_KEY
```
Set all six secrets separately for `lcw-api` and `lcw-api-worker-staging`; staging secrets must use a distinct Atlas user restricted to `lcw_staging` and independent signing/encryption keys. Use `--env staging` for each staging secret. Do not copy production secrets into staging.

Local `.dev.vars.example` is configured for `lcw_staging` only. Create a staging-scoped Atlas user before supplying its placeholder URI.

## Important Cloudflare Workers Free Notes
- **Durable Objects (`MongoPoolDO`)** use `new_sqlite_classes` (supported on Workers Free) to hold a warm persistent `MongoClient` and SQLite rate-limit state.
- **CPU Limit (`10 ms`):** Workers Free enforces a `10 ms` active CPU limit. Password-hash timings measured as local elapsed time do not establish active CPU usage on a deployed Free Worker. Do not weaken password hashing; verify a production-safe authentication path or use a plan/runtime that supports the required work. See [docs/api-contract-workers.md](../../docs/api-contract-workers.md).
- **Supabase Storage:** The Worker uses `SUPABASE_URL` and `SUPABASE_SECRET_KEY` server-side. Public website/media files use `lcw-public-media`; private technician KYC documents use `lcw-private-documents`. Never expose the secret key in `NEXT_PUBLIC_*` variables or mobile builds. The public bucket must allow the CMS MIME types configured in `packages/shared/src/constants/upload.ts`; the private bucket must remain private.
- **Staging:** The `lcw-api-worker-staging` environment targets `lcw_staging`, uses staging Cloudflare Pages CORS origins (`https://staging.lcw-website.pages.dev,https://staging.lcw-crm.pages.dev`), and has its own MongoPoolDO namespace. Confirm the staging Atlas user and secrets before deploying staging.
- **MongoDB Atlas Network Access:** Deployed Cloudflare Workers use dynamic outbound IPs. Do not enable `0.0.0.0/0` without owner approval and least-privilege `lcw_app_user` (`readWrite@lcw_production` only).
