# LIFTCRAFT WORKS — Phase 3: Backend Foundation Readiness Audit Report

**Audit Date:** 2026-12-04  
**Target Directory:** `backend/api` (`@lcw/api`)  
**Audit Mode:** Read-only code, configuration, local connectivity, and test inspection. No application files were modified, deleted, or generated.  
**Security Redaction:** No passwords, JWT secrets, encryption keys, private keys, or raw `.env` secret values are exposed in this report.

---

## 1. Executive Summary

The `backend/api` codebase already contains a substantial NestJS + Mongoose modular foundation: global `Helmet`, `ValidationPipe`, `ThrottlerGuard`, `JwtAuthGuard`, `PermissionsGuard`, `VerifiedTechnicianGuard`, `ResponseInterceptor`, `GlobalExceptionFilter`, AES-256-GCM KYC encryption, HMAC signed download tokens, RBAC seeding, technician KYC workflow, and two passing `mongodb-memory-server` E2E test suites (`pnpm run typecheck`, `pnpm run build`, `pnpm --filter @lcw/api run test`, and `pnpm --filter @lcw/api run test:e2e` all pass).

However, **blockers prevent certifying the backend as ready without remediation**:
1. **Configured Local MongoDB Unreachable:** TCP connection to the configured `backend/api/.env` target (`mongodb://127.0.0.1:27017/liftcraft_works`) is actively refused, and the URI omits `?replicaSet=rs0`. Live runtime startup against the configured database is **Not Tested**.
2. **Environment Load Ordering & Bootstrap Config Gaps:** `main.ts` reads `getAppConfig()` before `NestFactory.create(AppModule)` initializes `ConfigModule.forRoot()`, causing `.env`-defined `PORT`, `API_PREFIX`, `CORS_ORIGINS`, and `NODE_ENV` to be bypassed unless exported in the host shell. Additionally, `backend/api/.env` does not set `INITIAL_SUPER_ADMIN_MOBILE` / `INITIAL_SUPER_ADMIN_PASSWORD`.
3. **Authorization Gaps on Operational Endpoints & Token Refresh:** `POST /api/v1/mobile/uploads/media` and `POST /api/v1/material-requests{,/:id/receive,/:id/usage}` lack `@RequireVerifiedTechnician()` / permission guards, and `AuthService.refresh()` does not reject `INACTIVE` or `SUSPENDED` accounts.

**Verdict:** `NOT READY — BLOCKERS FOUND`

---

## 2. Backend Architecture Status

| Area | Status | Evidence & Notes |
| :--- | :--- | :--- |
| NestJS Startup & Security Middleware | **Partially Implemented** | `backend/api/src/main.ts` configures `helmet()`, `setGlobalPrefix(cfg.apiPrefix)`, `enableCors`, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, and non-prod Swagger (`api/docs`). **Gap:** `getAppConfig()` is called on line 9 before `NestFactory.create(AppModule)` runs `ConfigModule.forRoot()`. |
| Global Guards, Interceptors & Filter | **Implemented** | `AppModule` registers `APP_GUARD` in order: `ThrottlerGuard` (`120` req / `60s`), `JwtAuthGuard`, `PermissionsGuard`, `VerifiedTechnicianGuard`; plus `ResponseInterceptor` (`APP_INTERCEPTOR`) and `GlobalExceptionFilter` (`APP_FILTER`). |
| Module Registration | **Implemented** | All domain modules are registered in `AppModule`: `ConfigModule`, `ThrottlerModule`, `MongooseModule`, `CommonModule`, `DatabaseModule`, `AuditLogsModule`, `UsersModule`, `NotificationsModule`, `UploadsModule`, `TechniciansModule`, `VerificationModule`, `AuthModule`, `CustomersModule`, `EnquiriesModule`, `ProjectsModule`, `SitesModule`, `JobsModule`, `GpsModule`, `MaterialsModule`, `ReportsModule`, `SyncModule`. |
| Environment Validation (`env.config.ts`) | **Partially Implemented** | Production check (`NODE_ENV === 'production'`) throws if `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, or `KYC_ENCRYPTION_KEY` are empty. **Gaps:** No format/length validation (e.g., 64-hex `KYC_ENCRYPTION_KEY`, valid `PORT`), silent ephemeral random secrets in non-production, no `INITIAL_SUPER_ADMIN_*` validation, and no `S3_*` config parsing. |
| Health Endpoint (`/api/v1/health`) | **Partially Implemented** | `HealthController` (`@Public()`) returns `{ success: true, data: { service, company, shortName, status: 'ok' }, timestamp }` without double-wrapping. **Gap:** Does not verify live MongoDB `connection.readyState` or ping the database. |
| Error Handling (`GlobalExceptionFilter`) | **Implemented** | Normalizes `HttpException` and generic `Error` responses into `{ success: false, statusCode, error, message, path, timestamp }` and masks non-HTTP error messages when `NODE_ENV === 'production'`. |
| MongoDB ACID Transactions | **Missing** | `docs/02-database-schema.md` specifies multi-document transactions for inventory and technician reassignment, but `0` calls to `startSession` / `withTransaction` exist in `backend/api/src`. |
| Scheduled KYC Retention Purge | **Partially Implemented** | `VerificationService` stores and indexes `retentionExpiresAt` (90 days) on rejected KYC documents, but no `@Cron` / scheduled cleanup job deletes expired local files or records. |

---

## 3. MongoDB Connection Status

- **Configured Target (`backend/api/.env`):** `mongodb://127.0.0.1:27017/liftcraft_works` (all 12 core variables in `backend/api/.env` are populated with non-empty values; `JWT_*` and `KYC_ENCRYPTION_KEY` are 64-character strings; no secrets printed).
- **Live Reachability Check (`127.0.0.1:27017`):** **Failed** — host TCP connection check returned `No connection could be made because the target machine actively refused it 127.0.0.1:27017`.
- **Replica Set Configuration:** **Missing** in `backend/api/.env` (`?replicaSet=rs0` is absent from `MONGODB_URI`), which would prevent multi-document ACID transactions once implemented.
- **Verification Scope:** Mongoose schema registration, indexing, and queries executed **only against ephemeral `mongodb-memory-server`** inside the Jest E2E suite. Live connection to the configured local MongoDB server is **Not Tested**.

---

## 4. Authentication and Super Admin Status

| Capability | Status | Details |
| :--- | :--- | :--- |
| User Schema (`users/schemas/user.schema.ts`) | **Implemented** | Unique sparse lowercase `email`, unique `mobile`, `passwordHash` (`select: false`), `userType`, `roleId` ref, `extraPermissions`, `status`, `lastLoginAt`, bounded `refreshTokenHashes` (max 5 entries stored per user, `select: false`), and `resetTokenHash`/`resetTokenExpiresAt` (`select: false`). |
| Password Hashing | **Implemented** | `bcryptjs` with cost factor `12` in `UsersService.createEmployee`, `UsersService.seedDefaults`, `AuthService.registerTechnician`, and `AuthService.confirmPasswordReset`. |
| CRM & Technician Login Separation | **Implemented** | `crmLogin` enforces `UserType.CRM_STAFF` and `UserStatus.ACTIVE`; `technicianLogin` enforces `UserType.TECHNICIAN` and blocks `INACTIVE`/`SUSPENDED` while allowing `PENDING_VERIFICATION` technicians to access KYC status/uploads. |
| JWT Strategy (`auth/jwt.strategy.ts`) | **Implemented** | Uses `ExtractJwt.fromAuthHeaderAsBearerToken()`, `ignoreExpiration: false`, re-queries `User` + `Role` + `Technician` from MongoDB per request, and blocks `INACTIVE`/`SUSPENDED` accounts on protected routes. |
| Refresh Token Rotation & Logout | **Partially Implemented** | Refresh tokens include random `jti`, are SHA-256 hashed (`EncryptionService.hashToken`), stored with `deviceId` and 30-day `expiresAt`, and rotated cleanly on `POST /auth/refresh` (reused old tokens fail with `401`). `POST /auth/logout` revokes one or all refresh tokens. **Security Gap:** `AuthService.refresh()` does not check whether `user.status` is `INACTIVE` or `SUSPENDED` before issuing fresh access/refresh tokens. |
| Password Reset Flow | **Implemented** | `requestPasswordReset` generates a 6-digit CSPRNG OTP (`crypto.randomInt`), stores its SHA-256 hash with 15-minute expiry, returns non-enumerating `{ accepted: true }` (exposing `devResetOtp` only when `NODE_ENV === 'test'`), logs audit entry, and revokes all refresh tokens on confirm. Delivery via SMS/email provider is not wired (out of scope for local dev). |
| Initial Super Admin Creation (`INITIAL_SUPER_ADMIN_*`) | **Partially Implemented** | Code in `UsersService.onModuleInit` / `seedDefaults()` reads `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_PASSWORD`, `INITIAL_SUPER_ADMIN_NAME`, and `INITIAL_SUPER_ADMIN_EMAIL` cleanly and hashes the password (verified in both E2E suites). **Blocker:** `backend/api/.env` currently defines none of those four variables, so starting against a fresh local DB will not create an initial Super Admin account. |

---

## 5. RBAC and Permissions Status

| Role / Guard Mechanism | Status | Details |
| :--- | :--- | :--- |
| Role & Permission Seeding | **Implemented** | `UsersService.seedDefaults()` idempotently upserts 20 `DEFAULT_PERMISSIONS` keys (`dashboard.read`, `enquiries.*`, `customers.*`, `projects.*`, `sites.*`, `jobs.*`, `technicians.*`, `materials.*`, `reports.read`, `employees.*`, `audit.read`) and 4 system roles: `SUPER_ADMIN` (`['*']`), `ADMIN` (all except `employees.write`), `EMPLOYEE` (read-focused + `enquiries.write`), `TECHNICIAN` (`['mobile.self']`). |
| Permission Enforcement (`PermissionsGuard`) | **Implemented** | Grants full access to `SUPER_ADMIN` or `'*'`; otherwise verifies every `@RequirePermissions(...)` key against combined `role.permissionKeys` + `user.extraPermissions`. Verified in `security.e2e-spec.ts` (standard `EMPLOYEE` receives `403` on `/verification/pending`, `/employees`, `/audit-logs`). |
| Employee RBAC Management (`EmployeesController`) | **Implemented** | `GET /roles`, `GET /permissions`, `GET /employees` require `employees.read`; `POST /employees` and `PATCH /employees/:id/permissions` require `employees.write` and write full before/after `auditLogs`. |
| Route-Level Permission Gaps | **Partially Implemented** | See Section 8 (`UploadsController` and `MaterialsController` routes missing `@RequireVerifiedTechnician()` / permission checks). |

---

## 6. Technician Workflow Status

| Workflow Stage | Status | Details |
| :--- | :--- | :--- |
| Registration (`POST /auth/technician/register`) | **Implemented** | Validates `consentAccepted`, Indian mobile normalization (`@lcw/shared`), optional email, unique conflict check, `TECH` sequential ID (`LCW-TECH-XXXX`), initializes `UserStatus.PENDING_VERIFICATION` / `VerificationStatus.PENDING` / `isActive: false`, logs `TECHNICIAN_REGISTERED`, and notifies CRM admins. |
| Profile Photo & Encrypted KYC Upload | **Implemented** | `VerificationController` enforces `user.technicianId` (`403` for non-technicians), validates file magic bytes & limits (`UPLOAD_LIMITS`), stores profile photo in `lcw-operations-media`, and stores AES-256-GCM encrypted KYC files in `lcw-private-kyc` with masked `documentNumber`, encrypted metadata, and SHA-256 checksum. Resets `RESUBMIT_REQUIRED` / `REJECTED` back to `PENDING` on new upload. |
| Approval / Rejection (`POST /verification/:technicianId/decision`) | **Implemented** | Guarded by `@RequirePermissions('technicians.verify')`. Blocks `VERIFIED` if profile photo, `IDENTITY_PROOF`, or address proof is missing. Updates `UserStatus.ACTIVE` + `Technician.isActive = true` on `VERIFIED`, sets 90-day `retentionExpiresAt` on `REJECTED`, writes `TECHNICIAN_VERIFICATION_DECISION` audit log, and notifies technician. |
| Verified-Only Access Enforcement | **Partially Implemented** | `@RequireVerifiedTechnician()` (`VerifiedTechnicianGuard`) correctly protects `/mobile/dashboard`, `/mobile/jobs*`, `/mobile/progress`, `/mobile/reports`, `/mobile/gps/*`, and `/sync/*` (verified in E2E). **Gap:** `POST /mobile/uploads/media` and `/material-requests*` omit this guard. |
| Active Status Toggle (`PATCH /technicians/:id/status`) | **Implemented** | Guarded by `technicians.verify`; prevents activating unverified technicians and immediately blocks subsequent `@RequireVerifiedTechnician()` calls (tested in `security.e2e-spec.ts`). |

---

## 7. API Endpoint Verification

| Controller & Endpoints | Access Control Observed | Verification Status |
| :--- | :--- | :--- |
| `HealthController` (`GET /api/v1/health`) | `@Public()` | **Verified** via unit spec + E2E (`200`). |
| `AuthController` (`/auth/crm/login`, `/technician/register`, `/technician/login`, `/refresh`, `/logout`, `/password-reset/*`, `/me`) | `@Public()` on login/register/refresh/reset; JWT on `/logout`, `/me` | **Partially Verified** — `crm/login`, `technician/register`, `refresh` rotation tested in E2E; `technician/login`, `logout`, `password-reset/*`, `/me` **Not Tested** by E2E. |
| `EmployeesController` (`/roles`, `/permissions`, `/employees*`) | `employees.read` / `employees.write` | **Partially Verified** — `POST /employees`, `GET /employees` (`403` for Employee) tested in E2E; `/roles`, `/permissions`, `PATCH .../permissions` **Not Tested**. |
| `AuditLogsController` (`GET /audit-logs`) | `audit.read` | **Partially Verified** — `403` RBAC check in E2E; query filtering (`action`, `entityType`, `actorUserId`) **Not Tested**. |
| `VerificationController` (`/verification/*`) | Technician identity or `technicians.verify` | **Verified (Core Flow)** — `profile-photo`, `documents`, `signed-url`, `decision`, `403` RBAC tested in E2E; `my-status` & `pending` **Not Tested**. |
| `TechniciansController` (`/technicians*`) | `technicians.read` / `technicians.verify` | **Verified** — list `403` check & `PATCH /:id/status` tested in E2E. |
| `UploadsController` (`POST /public/uploads/enquiry-image`, `POST /mobile/uploads/media`, `GET /uploads/signed/:token`) | Public on enquiry upload & signed token; JWT-only on `/mobile/uploads/media` | **Partially Verified** — enquiry image invalid/valid magic-byte check & invalid signed token `401` tested in E2E; `/mobile/uploads/media` **Missing `@RequireVerifiedTechnician()`**. |
| `MaterialsController` (`/materials*`, `/material-requests*`, `/inventory/transactions`) | `materials.read` / `materials.approve`; JWT-only on `POST /material-requests`, `/receive`, `/usage` | **Partially Verified** — happy path in `platform.e2e-spec.ts`; authorization negative tests **Not Tested**. |
| `EnquiriesController`, `CustomersController`, `ProjectsController`, `SitesController`, `JobsController`, `GpsController`, `ReportsController`, `SyncController` | `@RequirePermissions(...)` or `@RequireVerifiedTechnician()` | **Verified (Happy Paths & Cross-Tech Isolation)** in `platform.e2e-spec.ts` and `security.e2e-spec.ts`; `POST /enquiries` (internal) & `/notifications` **Not Directly Tested**. |
| `NotificationsController` (`GET /notifications`, `PATCH /notifications/:id/read`) | JWT (`userId` scoped) | **Implemented; Not Tested** in automated suite. |

---

## 8. Security Findings

1. **[HIGH] Unverified Access to Field Media Upload (`uploads.controller.ts:47`):** `POST /api/v1/mobile/uploads/media` has only `JwtAuthGuard` (no `@RequireVerifiedTechnician()` or permission guard), allowing unverified/pending technicians or non-technicians to upload into `lcw-operations-media`.
2. **[HIGH] Unprotected Material Request Lifecycle Actions (`materials.controller.ts:152,209,218`):** `POST /material-requests`, `POST /material-requests/:id/receive`, and `POST /material-requests/:id/usage` have only `JwtAuthGuard` (no `@RequireVerifiedTechnician()` or `@RequirePermissions(...)`), and `confirmReceipt`/`logUsage` (`materials.service.ts:351-420`) do not verify that the caller is assigned to the target job/site.
3. **[HIGH] Local MongoDB Offline / Missing Replica Set (`backend/api/.env`):** `127.0.0.1:27017` refuses connections, and `MONGODB_URI` lacks `?replicaSet=rs0`, blocking live integration and transactional safety.
4. **[MEDIUM] Refresh Token Issued to Suspended/Inactive Users (`auth.service.ts:310-342`):** `AuthService.refresh()` rotates and returns new tokens without checking `user.status === UserStatus.INACTIVE || UserStatus.SUSPENDED` (though `JwtStrategy` blocks subsequent access-token calls).
5. **[MEDIUM] Bootstrap Env Load Ordering (`main.ts:9`):** Calling `getAppConfig()` before `NestFactory.create(AppModule)` causes `.env`-configured `PORT`, `API_PREFIX`, `CORS_ORIGINS`, and `NODE_ENV` to be read before `ConfigModule.forRoot()` populates `process.env`.
6. **[LOW] Upload & Storage Hardening (`uploads.service.ts`, `uploads.controller.ts`):**
   - `STORAGE_DRIVER=s3` (`S3_*` env keys) is **not implemented**; `UploadsService` writes exclusively to `LOCAL_STORAGE_ROOT`.
   - Path-boundary check `if (!resolved.startsWith(bucketRoot))` (line 176) lacks trailing `path.sep` (`bucketRoot + path.sep`).
   - `EncryptionService` (`common.module.ts`) does not throw on short `KYC_ENCRYPTION_KEY` in dev (hashes arbitrary length via SHA-256 and falls back to ephemeral key if unset).
7. **[POSITIVE] Verified Controls:** `bcrypt` cost 12; `select: false` on secrets/hashes; `SENSITIVE_KEYS` redaction in `AuditLogsService`; magic-byte file verification; AES-256-GCM KYC encryption at rest; HMAC-SHA256 `timingSafeEqual` short-lived signed download tokens (`90s` TTL) with `KYC_DOCUMENT_ACCESSED` audit logs; strict `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`).

---

## 9. Test Results

Observed in the validated workspace state (no source changes made during Phase 3):

| Suite | Command | Result | Coverage Summary |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `pnpm --filter @lcw/api run typecheck` | **Passed** | `tsc -p tsconfig.json --noEmit` (`0` errors) |
| Build | `pnpm --filter @lcw/api run build` | **Passed** | `nest build` (`0` errors) |
| Unit Tests | `pnpm --filter @lcw/api run test` | **Passed (`2` suites, `3` tests)** | `encryption.service.spec.ts` (AES-256-GCM + signed token), `health.controller.spec.ts` (`/health` metadata) — minimal coverage of domain services |
| E2E Tests | `pnpm --filter @lcw/api run test:e2e` | **Passed (`2` suites, `2` tests)** | `platform.e2e-spec.ts` (full workflow happy paths) & `security.e2e-spec.ts` (Employee `403`, cross-technician isolation, `isActive=false`, tampered signed token `401`) on `mongodb-memory-server` |

**Unverified / Missing Automated Tests:** Real MongoDB instance connection, `AuthService.technicianLogin` / `logout` / `password-reset`, `EmployeesController` (`PATCH /employees/:id/permissions`), `VerificationController` rejection/resubmit flows, `NotificationsController`, `UploadsService` local file cleanup/S3 failure paths, and negative auth tests for `POST /mobile/uploads/media` & `/material-requests*`.

---

## 10. Missing Features and Blockers

### Blockers (Must Fix Before Proceeding)
1. Provision and start a local MongoDB **single-node replica set** (or authorized dev cluster) reachable on the configured `MONGODB_URI` with `?replicaSet=rs0` and verify `nest start` + `UsersService.onModuleInit` against it.
2. Add temporary `INITIAL_SUPER_ADMIN_MOBILE` and `INITIAL_SUPER_ADMIN_PASSWORD` values to untracked `backend/api/.env` for initial seeding (and remove/unset after verification).
3. Load environment variables before `getAppConfig()` executes in `main.ts` (`import 'dotenv/config'` or reading config after `AppModule` creation / via `ConfigService`).
4. Enforce `@RequireVerifiedTechnician()` on `POST /api/v1/mobile/uploads/media` and appropriate `@RequireVerifiedTechnician()` / `@RequirePermissions(...)` + job-assignment checks on `POST /api/v1/material-requests`, `/receive`, and `/usage`.
5. Reject `INACTIVE`/`SUSPENDED` users inside `AuthService.refresh()`.

### Missing / Deferred Backend Features
- Multi-document Mongoose `ClientSession` transactions (`startSession`/`withTransaction`) for inventory dispatch/receipt/usage and technician reassignment.
- `STORAGE_DRIVER=s3` implementation in `UploadsService` (currently local filesystem only).
- Scheduled cleanup/purge job for rejected KYC documents past `retentionExpiresAt`.
- Live database readiness check inside `GET /api/v1/health`.
- Expanded Jest unit test coverage for services (`AuthService`, `UsersService`, `VerificationService`, `MaterialsService`, `JobsService`).

---

## 11. Recommended Implementation Order

1. **Fix Local Runtime & Database Readiness:** Start local MongoDB as a replica set (`rs0`), update `backend/api/.env` `MONGODB_URI` to include `?replicaSet=rs0` plus temporary `INITIAL_SUPER_ADMIN_*` credentials, and fix `main.ts` env-loading order (`ConfigService` / pre-loaded `.env`).
2. **Close Auth & Route Guard Security Gaps:** Add status checks to `AuthService.refresh()`, add `@RequireVerifiedTechnician()` to `POST /mobile/uploads/media`, and secure `/material-requests`, `/receive`, and `/usage` with verified-technician/permission and assignment checks + strict `path.sep` boundary check in `UploadsService`.
3. **Enhance Startup Validation & Health Check:** Strengthen `env.config.ts` validation (`KYC_ENCRYPTION_KEY` hex length, `PORT`) and add live MongoDB `readyState` check to `HealthController`.
4. **Implement ACID Transactions & Scheduled KYC Purge:** Wrap inventory mutations and technician reassignment in Mongoose transactions and add a scheduler for `retentionExpiresAt` cleanup.
5. **Expand Backend Tests & Re-Verify Live:** Add unit + E2E regression tests covering every finding above and run against both `mongodb-memory-server` and live local MongoDB (then implement `STORAGE_DRIVER=s3` when owner approves staging/production storage).

---

## Final Verdict

**NOT READY — BLOCKERS FOUND**
