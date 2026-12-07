# Testing, Security Verification & QA Guide

## 1. Automated Test & Build Suites

| Check | Command | Coverage |
| :--- | :--- | :--- |
| **Monorepo Build** | `pnpm run build` | Builds `@lcw/shared`, `@lcw/api`, `@lcw/website` (`20` static routes), and `@lcw/crm` (`19` static routes) |
| **TypeScript Check** | `pnpm run typecheck` | Runs `tsc --noEmit` across all 5 workspaces |
| **Shared Unit Tests** | `pnpm --filter @lcw/shared run test` | `1` suite (`4` tests): brand tokens, `LCW-*` codes, Indian mobile/email validation, KYC masking |
| **Backend Unit Tests** | `pnpm --filter @lcw/api run test` | `6` suites (`16` tests): `totp.spec.ts`, `env.config.spec.ts`, `pricing.util.spec.ts`, `simple-pdf.util.spec.ts`, `encryption.service.spec.ts`, `health.controller.spec.ts` |
| **Backend E2E Suites** | `pnpm --filter @lcw/api run test:e2e` | `7` suites (`15` tests) against isolated `mongodb-memory-server`: `platform`, `security`, `remediation`, `phase2-rbac-mfa`, `phase3-quotations-finance`, `phase4-amc-hr-projects`, `phase6-mobile-parity` |
| **Android Unit & Lint** | `pnpm --filter @lcw/technician-android run test` & `lint` | `2` suites (`3` tests: `App.test.tsx`, `syncEngine.test.ts`) + ESLint (`0` errors) |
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
