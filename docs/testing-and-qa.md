# Testing, Security Verification & QA Guide

## 1. Automated Test & Build Suites

| Check | Command | Coverage |
| :--- | :--- | :--- |
| **Monorepo Build** | `pnpm run build` | Builds `@lcw/shared`, `@lcw/api`, `@lcw/website`, and `@lcw/crm` |
| **Worker Build** | `pnpm --filter @lcw/worker run build` | Builds the production Worker bundle with Wrangler |
| **TypeScript Check** | `pnpm run typecheck` | Runs `tsc --noEmit` across all workspaces |
| **Shared Unit Tests** | `pnpm --filter @lcw/shared run test` | `1` suite (`4` tests): brand tokens, `LCW-*` codes, Indian mobile/email validation, KYC masking |
| **Backend Unit Tests** | `pnpm --filter @lcw/api run test` | NestJS unit tests |
| **Worker Unit Tests** | `pnpm --filter @lcw/worker run test` | Worker auth, CORS, Supabase Storage, pagination, and technician onboarding tests |
| **Backend E2E Suites** | `pnpm --filter @lcw/api run test:e2e` | `7` suites (`15` tests) against isolated `mongodb-memory-server`: `platform`, `security`, `remediation`, `phase2-rbac-mfa`, `phase3-quotations-finance`, `phase4-amc-hr-projects`, `phase6-mobile-parity` |
| **Android Unit & Lint** | `pnpm --filter @lcw/technician-android run test` & `lint` | Jest suites plus ESLint (`0` errors) |
| **Full Verification** | `powershell -File infrastructure/scripts/verify-all.ps1` | Runs lint, build, typecheck, unit tests, and E2E suites sequentially |

## 2. Postman API Regression
Import [LIFTCRAFT-WORKS.postman_collection.json](./postman/LIFTCRAFT-WORKS.postman_collection.json) into Postman and set `baseUrl`, `adminToken`, and `techToken`.

## 3. Android APK Verification Checklist
1. Build release & debug APKs:
   ```powershell
   .\apps\technician-android\android\gradlew.bat -p apps\technician-android\android assembleDebug assembleRelease --no-daemon
   ```
2. Verify bundled JS (`assets/index.android.bundle`), app label (`LIFTCRAFT WORKS`), adaptive icons, and release certificate with `aapt2` and `apksigner`.
3. Device offline verification: test registration -> KYC approval -> assignment accept/decline -> offline GPS check-in, checklist, photos, material request, and completion report with customer sign-off -> verify idempotent sync recovery upon reconnect.
