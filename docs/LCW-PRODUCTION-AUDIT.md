# LCW Production Audit

## Scope and evidence

Audit date: 2026-12-15

This report reflects the repository at branch `audit/production-readiness`, commit
`aa00af2`, and read-only Cloudflare account checks. No production deployment,
database write, DNS change, secret rotation, or infrastructure creation was
performed.

## Findings

| Finding | Severity | Affected file | Root cause | Business impact | Recommended fix | Status | Verification evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Production Worker `lcw-api` does not exist | Critical | `backend/worker/wrangler.toml` | No successful production deployment has created the configured Worker | The production API domain cannot serve the Worker | Configure production secrets, then deploy only after owner approval | Open external blocker | Wrangler returned `Worker "lcw-api" not found`; deployment listing returned Cloudflare error 10007 |
| Production application secrets cannot be verified | Critical | `backend/worker/wrangler.toml`, `.github/workflows/deploy-worker.yml` | Worker is absent; workflow validates only Cloudflare credentials | Deployment may create a broken Worker or fail at runtime | Configure `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `KYC_ENCRYPTION_KEY` for `lcw-api` | Open external blocker | Secret-list check failed because `lcw-api` is absent; workflow now checks names without exposing values |
| Production MongoDB connectivity, permissions, network access, backup, and restore are unverified | Critical | `backend/worker/src/do/mongo-pool.do.ts`, `backend/worker/wrangler.toml` | External Atlas configuration and credentials are not available in repository evidence | Data access, availability, and recovery may fail | Verify least-privilege `readWrite` access to `lcw_production`, approved network strategy, backup retention, and restore drill | Open external blocker | Repository config selects `lcw_production`; no Atlas API evidence is stored locally |
| Workers Free authentication CPU compatibility is not proven | High | `backend/worker/src/lib/crypto.ts` | `bcryptjs` and PBKDF2 are CPU-intensive; Worker plan is not established from repository | Login or technician setup may terminate with CPU-limit error 1102 | Measure actual CPU usage in deployed staging; use Workers Paid or offload authentication if measured usage is incompatible | Open verification blocker | Official Cloudflare limits document a 10 ms CPU limit on Workers Free; source comment identifies the risk |
| R2 bindings are not configured | High | `backend/worker/wrangler.toml`, `backend/worker/src/lib/r2-storage.ts` | Three R2 bindings are commented out because buckets are not confirmed | Uploads and KYC/media operations return 503 | Create/verify buckets and add bindings only with owner approval | Open external blocker | Wrangler output shows no R2 bindings; runtime explicitly returns 503 when absent |
| Technician emergency contact was incorrectly mandatory | High | `backend/worker/src/routes/technician-onboarding.ts`, Android auth flow/UI | Schema and UI enforced a required value despite the stated optional requirement | Valid technician registrations were rejected | Made the field optional end-to-end and added regression tests | Fixed | Worker tests: 20/20 pass; Android tests: 27/27 pass; Android typecheck passes |
| Readiness silently ignored index creation failures | High | `backend/worker/src/routes/health.ts` | `/ready` caught and discarded `ensureCoreIndexes()` errors | Readiness could report healthy while database indexes were not available | Let index initialization failures fail readiness | Fixed | Worker tests and typecheck pass; staging dry-run passes |
| Production fallback URLs used obsolete `.com` domains or localhost | High | Website and CRM API clients, contact configuration | Legacy defaults were retained after domain migration | Production bundles could call wrong APIs or expose obsolete domains | Replaced production fallbacks with `https://api.liftcraftworks.in/api/v1` and `https://liftcraftworks.in` | Fixed | Full builds pass; deployment workflow checks reject localhost and environment leakage |
| Legacy NestJS configuration referenced Railway | Medium | `backend/api/src/config/env.config.ts`, `.env.example` | Rollback configuration retained old hosting assumptions | Operators could configure the wrong production origin | Updated production CRM origin to `https://crm.liftcraftworks.in` and updated examples | Fixed | Backend tests: 37/37 pass; backend typecheck passes |
| Worker workflow did not validate application secret names | High | `.github/workflows/deploy-worker.yml` | Workflow checked only Cloudflare credentials | Deployment could proceed to a Worker with missing runtime secrets | Added a preflight that lists secret names only and fails on missing required names | Fixed | Workflow syntax reviewed; local staging secret inventory contains all four required names |
| Android debug APK could not be built from the repository | Medium | `apps/technician-android/android` | The repository does not contain `gradlew.bat` or `gradlew` | Debug APK acceptance cannot be demonstrated from this checkout | Restore/add the standard Gradle wrapper and run `assembleDebug` | Open | Android lint/typecheck/tests pass; build failed because the wrapper is absent |
| Production release APK signing is not verifiable | Critical | `apps/technician-android/android/app/build.gradle` | No release keystore is present or permitted to be inspected | A production APK cannot be certified as correctly signed | Owner supplies an external release keystore and verifies signature on a real device | Open external blocker | Build logic rejects release signing without external credentials and never falls back to debug signing |
| Documentation retained obsolete domains and Railway architecture | Medium | `docs/*.md` | Documentation was not updated during platform migration | Operators could deploy or troubleshoot the wrong architecture | Updated key architecture, deployment, API, testing, and domain references | Fixed | Repository-wide old-domain scan now shows only historical reports and test fixtures |

## Architecture validation

The approved architecture is correctly represented in the primary application:

- Website: static Next.js export for Cloudflare Pages.
- CRM: static Next.js export for Cloudflare Pages.
- API: Cloudflare Worker with Hono and MongoDB.
- Database: MongoDB Atlas.
- Media: Cloudflare R2, currently unbound.
- Android: React Native CLI.

Production and staging database names are isolated in Wrangler:

- Production: `lcw_api`, `NODE_ENV=production`, `lcw_production`.
- Staging: `lcw-api-worker-staging`, `NODE_ENV=staging`, `lcw_staging`.

## Authentication and security

- JWT access and refresh tokens are separately signed and refresh rotation is
  implemented.
- MFA challenge, TOTP, recovery-code consumption, and KYC AES-GCM compatibility
  are implemented.
- Password verification supports existing NestJS bcrypt hashes and PBKDF2
  hashes.
- The code does not weaken password cost or iteration counts.
- Workers Free officially limits CPU time to 10 ms per HTTP request; network wait
  does not count, but password hashing CPU does.
- Actual production or staging CPU measurements are not available because no
  production Worker exists and staging credentials were not used to test a real
  password login.

## Database and recovery

The Worker uses a Durable Object-backed MongoDB client with:

- 8-second connect/server-selection timeout.
- Pool size 3.
- Lazy connection and reset on network/topology failures.
- Database selection from `MONGODB_DB_NAME`.
- Core and onboarding index initialization.

The following require external verification:

- Atlas user permissions.
- Atlas network access strategy.
- Database-specific least privilege.
- M0/M10 backup limitations and restore procedure.
- A tested restore drill.

## API and application coverage

Worker routes cover authentication, public enquiries, CMS, media, technician
onboarding, core CRM operations, dashboard/reporting, finance, and mobile
operations. Route authorization uses bearer authentication and permission
guards. The worker test suite covers CORS, JWT, refresh, authorization,
technician onboarding, R2 safety, pagination, and MIME validation.

No endpoint was changed to return fake success responses.

## Verification evidence

All commands passed:

- `pnpm install --frozen-lockfile`
- `pnpm run build:shared`
- `pnpm run build`
- `pnpm run typecheck`
- `pnpm -r --workspace-concurrency=1 --if-present run test`
- `pnpm --filter @lcw/worker run build`
- `pnpm --filter @lcw/worker exec wrangler deploy --env staging --dry-run`
- `pnpm --filter @lcw/technician-android run lint` (0 errors, 13 warnings)

Test totals:

- Shared: 9/9
- CRM: 16/16
- Android: 27/27
- NestJS API: 37/37
- Worker: 20/20

The Android debug APK command failed because `gradlew.bat` is absent.

## Remaining owner actions

1. Create or approve the production `lcw-api` Worker deployment.
2. Configure the four production application secrets without exposing values.
3. Verify MongoDB Atlas least privilege, network access, backups, and restore.
4. Decide whether Workers Paid is required based on real authentication CPU
   measurements.
5. Provision and bind the three R2 buckets with owner approval.
6. Restore the Android Gradle wrapper and produce a debug APK.
7. Supply an external production signing keystore and verify a release APK on a
   real device.
8. Approve production deployment and any DNS/custom-domain changes.
