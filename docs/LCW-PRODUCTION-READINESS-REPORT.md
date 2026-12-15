# LCW Production Readiness Report

## Current architecture

- Public website: Cloudflare Pages static export.
- CRM: Cloudflare Pages static export.
- API: Cloudflare Workers (`lcw-api` production, `lcw-api-worker-staging`
  staging).
- Database: MongoDB Atlas (`lcw_production`, `lcw_staging`).
- Media: Cloudflare R2, not currently bound.
- Android: React Native CLI with SQLite/WorkManager offline synchronization.
- CI/CD: GitHub Actions with manual environment selection.

## Completed fixes

- Made technician emergency contact optional in Worker and Android flows.
- Added regression tests for optional emergency contact.
- Made database readiness fail when index initialization fails.
- Replaced active production `.com`/localhost fallbacks with approved `.in`
  endpoints.
- Updated legacy NestJS CORS configuration to the approved CRM origin.
- Added Worker application-secret name validation to deployment CI.
- Added a safe staging `.dev.vars.example` configuration.
- Updated key architecture, deployment, API, testing, and domain documentation.

## Validation results

| Area | Result |
| --- | --- |
| Frozen dependency install | Pass |
| Shared build | Pass |
| Full workspace build | Pass |
| Full workspace typecheck | Pass |
| Full workspace tests | Pass |
| Worker build | Pass |
| Staging Worker dry-run | Pass |
| Android lint | Pass, 13 warnings |
| Android debug APK | Blocked: Gradle wrapper missing |

## Remaining blockers

- Production Worker `lcw-api` does not exist.
- Production application secrets are unverified.
- Production MongoDB connectivity, permissions, network access, and recovery
  are unverified.
- Authentication CPU usage on the selected Workers plan is not measured.
- R2 buckets/bindings are not provisioned.
- Android debug APK and release APK have not been produced and verified.
- Production API domain and DNS are not verified from this repository.
- Real-device CRM/technician flows and production API integration are not
  verified.

## Security risks

- A missing or incorrectly scoped MongoDB user could expose or prevent access to
  production data.
- A production Worker with missing JWT secrets would fail authentication.
- Workers Free may terminate CPU-heavy authentication requests.
- Private KYC content remains inaccessible until R2 bindings and bucket policies
  are verified.
- Release APK signing cannot be certified without an external keystore and
  device-level signature verification.

## Readiness by area

| Area | Status | Rationale |
| --- | --- | --- |
| Website | Ready for deployment, pending live verification | Build/export passes; approved URLs are configured |
| CRM | Ready for deployment, pending live verification | Build/tests pass; auth refresh and API client are implemented |
| Worker code | Ready for deployment, pending production infrastructure | Build/tests/dry-run pass; production Worker/secrets absent |
| Database | Not ready | Atlas configuration, permissions, network access, backup, and restore not verified |
| Authentication | Partially ready | Implementation/tests pass; real CPU compatibility not measured |
| R2 | Not ready | Buckets/bindings absent |
| Android | Partially ready | Tests/typecheck/lint pass; wrapper, APK, signing, and device verification absent |
| CI/CD | Partially ready | Workflows are present and safe; production infrastructure/secrets remain blockers |

## Production readiness percentage

**55%**

This score is based on 17 acceptance areas: 9 are verified or implemented,
4 require external infrastructure/credential verification, and 4 require
real-device or live-service verification. The score is intentionally
conservative because production database, secrets, Worker existence, R2,
authentication CPU, and APK signing are unresolved.

## Owner action required

Before production deployment:

1. Approve creation/deployment of `lcw-api`.
2. Configure and verify all four production Worker secrets.
3. Verify MongoDB Atlas least privilege, network access, backup, and restore.
4. Decide on Workers Paid if staging CPU measurements show the Free limit is
   incompatible.
5. Approve R2 bucket creation/bindings.
6. Restore the Android Gradle wrapper and provide an external release keystore.
7. Approve production DNS/custom-domain changes and deployment.
