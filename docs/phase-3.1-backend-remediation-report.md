# LIFTCRAFT WORKS — Phase 3.1 Approved Backend Remediation Report

**Date:** 2026-12-04  
**Pre-Modification Git Checkpoint:** `2f5ee31` (`chore: checkpoint Phase 2.1 corrections and Phase 3 readiness audit`)  
**Scope:** Controlled remediation in `backend/api` only. No edits were made to `apps/website`, `apps/crm`, `apps/technician-android`, NestJS `10.4.x` major version, LCW branding, or any production database. No secrets or credentials appear in this report.

---

## 1. Executive Summary & Final Verdict

All approved Phase 3.1 backend security, startup configuration, Super Admin bootstrap idempotency, database readiness, KYC rejected-document retention, and topology-aware transaction controls have been implemented and verified with unit, integration, and E2E suites.

**Final Verdict:** `PHASE 3.1 COMPLETE`

---

## 2. Changed Files

All source edits remain strictly inside `backend/api` (plus this report):

- `backend/api/src/uploads/uploads.controller.ts` — Added `@RequireVerifiedTechnician()` to `POST /api/v1/mobile/uploads/media` and organized uploads under `field/<technicianCode>`.
- `backend/api/src/uploads/uploads.service.ts` — Tightened signed-download/delete path traversal checks using trailing `path.sep` boundaries and explicitly rejected unimplemented `STORAGE_DRIVER !== 'local'`.
- `backend/api/src/materials/materials.controller.ts` — Added `@RequireVerifiedTechnician()` to `POST /api/v1/material-requests`, `POST /api/v1/material-requests/:id/receive`, and `POST /api/v1/material-requests/:id/usage`; passed `{ userId, technicianId }` actor context.
- `backend/api/src/materials/materials.service.ts` — Enforced `actor.technicianId` presence and active `Job.activeTechnicianIds` assignment checks in `createRequest`, `confirmReceipt`, and `logUsage`; wrapped multi-document `dispatchRequest`, `confirmReceipt`, and `logUsage` mutations with `TransactionService`.
- `backend/api/src/sync/sync.service.ts` — Updated `MATERIAL_RECEIPT` and `MATERIAL_USAGE` sync handlers to pass `{ userId, technicianId }` to `MaterialsService`.
- `backend/api/src/auth/auth.service.ts` — Updated `refresh()` to reject `UserStatus.INACTIVE` and `UserStatus.SUSPENDED` accounts with `ForbiddenException`.
- `backend/api/src/config/env.config.ts` — Added `validateEnv()` and integrated validation for `NODE_ENV`, `PORT`, `MONGODB_URI`, `STORAGE_DRIVER`, paired `INITIAL_SUPER_ADMIN_*` credentials, and production secret strength (`JWT_*`, 64-hex `KYC_ENCRYPTION_KEY`) without logging sensitive values.
- `backend/api/src/app.module.ts` — Wired `validate: validateEnv` into `ConfigModule.forRoot()`.
- `backend/api/src/main.ts` — Reordered `bootstrap()` so `NestFactory.create(AppModule)` loads `.env` via `ConfigModule.forRoot()` before `getAppConfig()` reads `PORT`, `API_PREFIX`, `CORS_ORIGINS`, and `NODE_ENV`.
- `backend/api/src/users/users.service.ts` — Hardened `seedDefaults()` Super Admin bootstrap: requires paired valid `INITIAL_SUPER_ADMIN_MOBILE` and `INITIAL_SUPER_ADMIN_PASSWORD` (`>=8` chars), checks both existing identity and existing `SUPER_ADMIN` role to prevent duplicate Super Admins on restart, handles duplicate-key concurrency idempotently, and logs `INITIAL_SUPER_ADMIN_BOOTSTRAPPED` without secrets.
- `backend/api/src/health.controller.ts` — Kept `/api/v1/health` (and added `/api/v1/health/live`) as process liveness (`200 ok`) and added database-aware `/api/v1/health/ready` (`200 ready` when connected & ping succeeds; `503 ServiceUnavailableException` with `{ status: 'not_ready', checks: { database: 'down' } }` when disconnected without exposing DB URIs/credentials).
- `backend/api/src/verification/verification-document.schema.ts` — Added `legalHold` boolean flag and compound `{ reviewStatus: 1, retentionExpiresAt: 1 }` index.
- `backend/api/src/verification/verification.service.ts` — Implemented scheduled 6-hour retention interval (`OnModuleInit` / `OnModuleDestroy`, `.unref()`) and `purgeExpiredRejectedDocuments()` to delete expired `REJECTED` KYC files + records (`retentionExpiresAt <= now`), while strictly protecting `APPROVED` documents, `VERIFIED` technicians, and `legalHold: true` documents, logging `KYC_DOCUMENT_RETENTION_PURGED` without sensitive fields, and clearing stale `retentionExpiresAt` on approval.
- `backend/api/src/database/transaction.service.ts` — Created topology-aware `TransactionService` (`supportsTransactions()` via admin `{ hello: 1 }` command, running `session.withTransaction()` when on a replica set / `mongos` and falling back cleanly on standalone MongoDB).
- `backend/api/src/database/database.module.ts` — Registered and exported `TransactionService`.
- `backend/api/src/jobs/jobs.service.ts` — Wrapped `reassignTechnician` multi-document updates (`Assignment` closure + new `Assignment` + `Job.activeTechnicianIds` + `AuditLog`) in `TransactionService` and dispatched notifications post-commit.
- `backend/api/src/health.controller.spec.ts` — Expanded unit tests for liveness, connected readiness, and `503` disconnected/failing-ping readiness without secret leakage.
- `backend/api/src/config/env.config.spec.ts` — Added unit tests for `validateEnv()` and `getAppConfig()`.
- `backend/api/test/remediation.e2e-spec.ts` — Added E2E regression tests for `.env` loading order, Super Admin bootstrap idempotency, upload/material RBAC + assignment enforcement, `INACTIVE`/`SUSPENDED` refresh rejection, 90-day rejected KYC purge + `legalHold` protection, `/health` vs `/health/ready` (`200`/`503`), and standalone vs replica-set transaction rollback.
- `docs/phase-3.1-backend-remediation-report.md` — This remediation report.

---

## 3. Security Issues Fixed

1. **Field Media Upload Authorization (`uploads.controller.ts`):** Restricted `POST /api/v1/mobile/uploads/media` with `@RequireVerifiedTechnician()`. Pending/unverified technicians and non-technician CRM users now receive `403 Forbidden`.
2. **Material Request Create/Receive/Usage Authorization (`materials.controller.ts`, `materials.service.ts`):** Added `@RequireVerifiedTechnician()` to all three technician lifecycle routes and enforced active `Job.activeTechnicianIds` assignment checks in `createRequest`, `confirmReceipt`, and `logUsage` (plus matching `{ userId, technicianId }` updates in `SyncService`). Unverified technicians, CRM staff, and unassigned technicians receive `403 Forbidden`.
3. **Suspended/Inactive Refresh Token Enforcement (`auth.service.ts`):** Updated `refresh()` to reject `UserStatus.INACTIVE` and `UserStatus.SUSPENDED` accounts with `403 Forbidden`, preventing deactivated accounts from minting new access tokens.
4. **Startup `.env` Ordering & Validation (`main.ts`, `app.module.ts`, `env.config.ts`):** Ensured `ConfigModule.forRoot({ validate: validateEnv })` loads and validates `.env` before `bootstrap()` reads `getAppConfig()`. Production startups reject weak/duplicate JWT secrets, non-64-hex `KYC_ENCRYPTION_KEY`, invalid ports, and malformed URIs without printing secret values.
5. **Upload Path Boundary & Storage Driver Guard (`uploads.service.ts`):** Enforced `path.sep`-suffixed root-prefix validation on signed reads/deletes and prevented silent fallback when `STORAGE_DRIVER !== 'local'`.

---

## 4. MongoDB, Super Admin & Transaction Verification

- **MongoDB Connectivity Verification:**
  - Verified against dedicated local ephemeral test databases (`MongoMemoryServer` standalone `mongod` and `MongoMemoryReplSet` 1-node replica set), covering startup, schema indexing, readiness (`200 ready`), disconnection (`503 not_ready`), and full CRUD/sync workflows.
  - Host observation: no persistent OS-level MongoDB Community Server service is installed on `127.0.0.1:27017` on this workstation (`Test-Path "C:\Program Files\MongoDB"` = `False`; port `27017` closed). Note that `?replicaSet=rs0` is **not** required for ordinary MongoDB connectivity; `TransactionService` detects replica-set support dynamically at runtime.
  - **Deployment Requirement for Transactions:** Standalone MongoDB operates cleanly without crashes; production/staging environments requiring atomic multi-document ACID guarantees (`dispatchRequest`, `confirmReceipt`, `logUsage`, `reassignTechnician`) must run MongoDB as a replica set (e.g., MongoDB Atlas M10+ or single-node `rs0`).
- **Super Admin Initialization Verification:**
  - `remediation.e2e-spec.ts` ran `UsersService.seedDefaults()` repeatedly (including after changing `INITIAL_SUPER_ADMIN_MOBILE` to simulate restart config drift) and confirmed exactly **1** `SUPER_ADMIN` account is created, `INITIAL_SUPER_ADMIN_BOOTSTRAPPED` is audited, and zero duplicate Super Admins or plaintext secrets are created or logged.

---

## 5. Test & Build Results

All required commands were executed cleanly after final code edits:

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| Frozen Lockfile Install | `pnpm install --frozen-lockfile` | **Passed** | Lockfile up to date (`335ms`) |
| Workspace Typecheck | `pnpm run typecheck` | **Passed** | All `5` workspace projects (`0` errors) |
| Production Builds | `pnpm run build` | **Passed** | `shared`, `api`, `website` (`16/16` pages), `crm` (`16/16` pages) |
| All Unit Tests | `pnpm test` | **Passed** | `shared`: `1` suite / `4` tests; `technician-android`: `2` suites / `3` tests; `backend/api`: `3` suites / `9` tests (`health.controller.spec.ts`, `env.config.spec.ts`, `encryption.service.spec.ts`) |
| Backend E2E Tests | `pnpm --filter @lcw/api run test:e2e` | **Passed** | **`3` suites, `8` tests passed** (`platform.e2e-spec.ts`, `remediation.e2e-spec.ts`, `security.e2e-spec.ts`) — note: first combined run hit a transient `10000ms` `MongoMemoryServer` startup timeout on `platform.e2e-spec.ts`, after which `pnpm --filter @lcw/api run test:e2e` passed all `3` suites cleanly (`31.82s`). |

---

## 6. Remaining Risks & Features Not Implemented

1. **No Host MongoDB Service Installed:** Port `27017` on localhost is inactive until MongoDB Community Server (or Atlas dev cluster URI in untracked `backend/api/.env`) is provisioned.
2. **KYC Retention Gaps Outside `REJECTED` (Intentional Stop — No Policy Invented):**
   - `UPLOAD_LIMITS.KYC_RETENTION_DAYS_REJECTED = 90` is enforced for `REJECTED` documents (with `legalHold` and `APPROVED`/`VERIFIED` protections).
   - Automatic deletion was **not** implemented for offboarded `APPROVED` technician KYC records (docs reference a `"statutory audit period"` without a concrete day count) or abandoned `PENDING` onboarding uploads (no numeric timeout documented).
3. **`STORAGE_DRIVER=s3` Not Implemented:** `UploadsService` supports `STORAGE_DRIVER=local` only; `S3_*` settings remain planned placeholders for future S3/R2 integration.
4. **Remaining `pnpm audit` Moderate Advisories:** Per Phase 2.1 and Phase 3.1 constraints (do not upgrade NestJS 10 to 11), the 4 moderate advisories on `@nestjs/core` `10.4.22` and `@nestjs/cli` (`glob`/`minimatch`) remain deferred.

---

## 7. Owner Decisions Required Next

1. Specify the exact retention periods (in days) for:
   - Offboarded/deactivated technician `APPROVED` KYC documents (statutory audit period), and
   - Abandoned `PENDING` onboarding uploads, before adding automated deletion rules for those statuses.
2. Confirm local/staging MongoDB setup (local replica-set service vs. MongoDB Atlas cluster URI in `backend/api/.env`) and one-time `INITIAL_SUPER_ADMIN_*` bootstrap values when starting the server persistently.
3. Approve when to begin **Phase 4** (or any follow-up verification on website/CRM/Android integrations against live local MongoDB).
