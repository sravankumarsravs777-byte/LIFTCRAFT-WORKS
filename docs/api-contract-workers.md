# LIFTCRAFT WORKS â€” Cloudflare Workers API Contract (`backend/worker`)

**Target Production Base URL:** `https://api.liftcraftworks.in/api/v1`
**Local Worker Dev URL:** `http://127.0.0.1:8787/api/v1`
**Rollback Origin (`backend/api`, NestJS preserved untouched):** `http://localhost:4000/api/v1`
**Production database:** MongoDB Atlas M0 (`lcw_production`) via a least-privilege production user (`readWrite@lcw_production` only)
**Staging Worker/database:** `lcw-api-worker-staging` / `lcw_staging`, using separate credentials restricted to `readWrite@lcw_staging`.

---

## 1. Response & Error Envelope Contract

All endpoints preserve the exact JSON envelope produced by `backend/api`'s `ResponseInterceptor` and `GlobalExceptionFilter`:

### Success Envelope
```json
{
  "success": true,
  "data": {},
  "timestamp": "2026-12-10T06:30:00.000Z"
}
```

### Error Envelope
```json
{
  "success": false,
  "statusCode": 400,
  "error": "BadRequestException",
  "message": "Descriptive validation or domain error message",
  "path": "/api/v1/...",
  "timestamp": "2026-12-10T06:30:00.000Z"
}
```

---

## 2. Authentication, RBAC & Workers Free (`10 ms` CPU) Contract

### Tokens & Session Flow
- **Header:** `Authorization: Bearer <accessToken>`
- **Access JWT payload:** `{ "sub": "<userId>", "userType": "CRM_STAFF" | "TECHNICIAN", "iat": ..., "exp": ... }` (`HS256` signed via WebCrypto `crypto.subtle` with `JWT_ACCESS_SECRET`)
- **Refresh JWT payload:** `{ "sub": "<userId>", "userType": "...", "jti": "<uuid>", "iat": ..., "exp": ... }` (`HS256` with `JWT_REFRESH_SECRET`), SHA-256 hashed in `users.refreshTokenHashes` (max 5 device entries).
- **Refresh rotation:** Refresh verifies the stored token hash and atomically removes it while storing its replacement; concurrent reuse of the same refresh token is rejected. `POST /auth/refresh` is rate-limited.
- **RBAC:** Loads the user and `roles` document from the environment-selected database (`lcw_production` in production; `lcw_staging` in staging), then combines `role.permissionKeys` and `user.extraPermissions`; `SUPER_ADMIN` or `*` bypasses granular checks.

### Password Hashing Strategy & Workers Free `10 ms` CPU Constraint
Local Node.js v26.14.0 benchmark on Windows (median of three runs; CPU / wall elapsed):
- `bcryptjs` cost `10` compare: `187 ms` / `201 ms`.
- `bcryptjs` cost `12` compare: `703 ms` / `788 ms`.
- WebCrypto `PBKDF2-SHA256`: `94 ms` / `155 ms` (`100,000` iterations); `360 ms` / `438 ms` (`310,000` iterations).

These are local Node process CPU and elapsed-time measurements, not Cloudflare `workerd` active CPU measurements; they do not prove Free Tier compatibility. A local `wrangler dev` run cannot validate the deployed 10 ms limit. Benchmark on the actual target plan before enabling production password login.

**Contract implemented in `backend/worker`:**
1. Supports **dual password verification**:
   - Existing `$2a$` / `$2b$` bcrypt hashes stored by NestJS (`bcryptjs`) for compatibility in local `wrangler dev` and higher-CPU Worker tiers.
   - `pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>` via WebCrypto `crypto.subtle`.
2. **Production Cloudflare Workers Free Warning:** Cloudflare Workers Free enforces a strict **10 ms active CPU time limit** (`Error 1102`). Pure-JavaScript bcrypt may exceed this limit; local wall-time measurements are not a substitute for active CPU benchmarks. Do not reduce password-hash strength to fit the limit. Confirm a supported auth strategy or use a plan/runtime that can safely perform password verification before production login is enabled.

---

## 3. CORS, Security & Rate Limiting Contract

- **Allowed Origins (`CORS_ORIGINS`):**
  - Production: `https://liftcraftworks.in`, `https://crm.liftcraftworks.in`
  - Staging/local development: `http://localhost:3000`, `http://localhost:3001` only
- **Allowed Methods:** `GET, POST, PATCH, PUT, DELETE, OPTIONS`
- **Allowed Headers:** `Content-Type, Authorization`
- **Security Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
- **Rate Limiting:** Durable-Object SQLite-backed fixed-window limiter (`10 req/min` on `POST /public/enquiries` and `POST /public/uploads/enquiry-image`; `20 req/min` on CRM login, MFA verification, and refresh). The current Worker does not apply the documented `120 req/min` general API limit.

---

## 4. MongoDB Atlas & R2 Storage Strategy

### Persistent Connection Pooling (`MongoPoolDO`)
- Backed by a **SQLite-enabled Durable Object** (`new_sqlite_classes = ["MongoPoolDO"]`), supported on **Cloudflare Workers Free**.
- Maintains a single persistent `MongoClient` (`mongodb` driver `^6.20.0`, `nodejs_compat`, `maxPoolSize: 3`) across Worker invocations.
- Uses 8-second connect and server-selection timeouts. Driver retryable reads/writes use the MongoDB driver's defaults; failed operations reset the cached client for a later reconnect.
- Production and staging select their database through separate `MONGODB_DB_NAME` values (`lcw_production` and `lcw_staging`). Missing database configuration fails closed.
- **Measured latency in `workerd`:** cold connect `498 ms`, **warm reused queries `30â€“33 ms`** (vs `3852 ms` without pooling).
- **Atlas Network Access Warning:** Cloudflare Workers Free egress IPs are dynamic. Local `wrangler dev` uses your allowlisted dev IP; production Workers require explicit Atlas IP configuration or a static-IP tunnel/proxy.

### Cloudflare R2 Buckets (`STORAGE_DRIVER=r2` on Workers, `local`/`s3` on NestJS)
- `R2_PUBLIC` (`lcw-public-website`) â€” CMS images/videos, portfolio media, testimonials, blog assets (`public/media/:id/file`, `public/uploads/enquiry-image`).
- `R2_MEDIA` (`lcw-operations-media`) â€” intended for CRM and technician operations media.
- `R2_KYC` (`lcw-private-kyc`) â€” intended for private KYC documents; no KYC object routes/bindings are enabled in the current Worker.
- **Provisioning status:** Cloudflare reports that R2 must first be enabled for the account; bucket existence could not be verified. No bucket bindings are enabled. Create and verify buckets before adding bindings. Until then, storage calls fail with a clear `503`.
- The public media endpoint only serves assets recorded in `lcw-public-website`; unknown or non-public bucket names are rejected. File content is checked by magic bytes and `File.size` before the explicit full-file `arrayBuffer()` copy; multipart parsing itself may already buffer the request body.
- AES-256-GCM in the current Worker is used for NestJS-compatible decryption of stored MFA secrets; a complete encrypted KYC file upload/download flow is not implemented.

---

## 5. Endpoint Coverage Matrix (`238` NestJS Routes â†’ Stage 3A & Stage 3B)

### Implemented in Stage 3A (`backend/worker` Core + Public Website + CMS + Enquiries + Media)
| Group | Method & Path (`/api/v1/...`) | Auth / Permission |
|---|---|---|
| **Health** | `GET /health`, `GET /health/live`, `GET /health/ready` | Public |
| **Auth** | `POST /auth/crm/login`, `POST /auth/crm/mfa-verify`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Public / Bearer |
| **Public CMS** | `GET /public/cms/pages/:slug`, `GET /public/cms/portfolio`, `GET /public/cms/testimonials`, `GET /public/cms/blog-categories`, `GET /public/cms/blog-authors`, `GET /public/cms/blog`, `GET /public/cms/blog/:slug`, `POST /public/cms/blog/:slug/view`, `GET /public/cms/seo` | Public |
| **Public Enquiries & Media** | `POST /public/enquiries`, `POST /public/uploads/enquiry-image`, `GET /public/media/:id/file` | Public (throttled) |
| **CRM CMS** | `GET /cms/stats`, `GET/POST/PATCH/DELETE /cms/pages*`, `GET/POST/PATCH/DELETE /cms/portfolio*`, `GET/POST/PATCH/DELETE /cms/testimonials*`, `GET/POST/PATCH /cms/blog*`, `GET/POST /cms/seo` | Bearer + `*.read/write/publish/delete` |
| **CRM Media Library** | `GET /media`, `POST /media/upload`, `PATCH /media/:id`, `DELETE /media/:id` | Bearer + `media.*` |
| **CRM Enquiries** | `GET /enquiries`, `POST /enquiries`, `PATCH /enquiries/:id/assign`, `PATCH /enquiries/:id/status`, `POST /enquiries/:id/follow-ups` | Bearer + `enquiries.*` |

### Scheduled for Stage 3B (CRM Operations, Agreements, Finance, Field Sync)
- `auth/mfa/*`, `auth/technician/*`, `auth/password-reset/*`, `auth/super-admin/*`
- `users/employees` (`roles`, `permissions`, `employees`, `attendance`, `leaves`)
- `customers`, `quotations`, `projects`, `sites`, `jobs`, `gps`, `materials`, `technicians`, `verification`, `amc`, `finance`, `reports`, `settings`, `notifications`, `audit-logs`, `sync`, `uploads/signed/:token`
- `agreements` & `documents` (with **browser-side `pdf-lib` rendering** in `apps/crm` so Workers Free never hits the `10 ms` PDFKit/CPU limit)
