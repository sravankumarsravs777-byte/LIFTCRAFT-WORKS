# LCW Deployment Guide

## Approved architecture

| Surface | Production target | Deployment |
| --- | --- | --- |
| Website | `https://liftcraftworks.in` | Cloudflare Pages |
| CRM | `https://crm.liftcraftworks.in` | Cloudflare Pages |
| API | `https://api.liftcraftworks.in/api/v1` | Cloudflare Worker `lcw-api` |
| Staging API | Existing `lcw-api-worker-staging` Workers URL | Cloudflare Worker |
| Database | `lcw_production` / `lcw_staging` | MongoDB Atlas |
| Files | `lcw-public-media` / `lcw-private-documents` | Supabase Storage |

## Worker configuration

The production and staging environments are defined in
`backend/worker/wrangler.toml`.

Required Worker secrets:

- `MONGODB_URI`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `KYC_ENCRYPTION_KEY`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

Production and staging must use separate MongoDB users/databases and separate
JWT/KYC/Supabase credentials. Never expose a Supabase secret key to a frontend,
Android app, browser bundle, or APK.

## Deployment commands

```powershell
pnpm install --frozen-lockfile
pnpm run build:shared
pnpm --filter @lcw/worker run typecheck
pnpm --filter @lcw/worker run test
pnpm --filter @lcw/worker run build
pnpm --filter @lcw/worker exec wrangler deploy --env staging --dry-run
```

Deploy staging only when explicitly requested:

```powershell
pnpm --filter @lcw/worker exec wrangler deploy --env staging
```

Production deployment is manual, restricted to `main`, and requires explicit
owner approval:

```powershell
pnpm --filter @lcw/worker exec wrangler deploy
```

## Supabase Storage

- Public website assets: `lcw-public-media`
- Private operational/KYC documents: `lcw-private-documents`
- Upload validation occurs in the Worker using magic bytes and size limits.
- MongoDB stores object ownership and metadata.
- Private objects are accessed only through short-lived signed URLs.
- Public bucket policies must allow only explicitly public assets.
- Private bucket access must not allow anonymous reads or writes.

Do not create buckets, change policies, or migrate existing files without owner
approval.

## Pages deployment

GitHub Actions deploys the CRM and website with the environment-specific API
base URL. Production builds must contain `https://api.liftcraftworks.in/api/v1`
and must not contain localhost or staging Workers URLs.

## Verification

After deployment:

```powershell
curl.exe -fsS https://api.liftcraftworks.in/api/v1/health
curl.exe -fsS https://api.liftcraftworks.in/api/v1/health/live
curl.exe -fsS https://api.liftcraftworks.in/api/v1/health/ready
```

Verify CRM login, technician login, public enquiry submission, a synthetic
Supabase upload/download, signed private document access, and Android sync before
production release.
