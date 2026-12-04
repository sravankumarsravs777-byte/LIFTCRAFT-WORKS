# LIFTCRAFT WORKS — Phase 2.1 Correction Report

**Date:** 2026-12-04  
**Scope:** Approved Phase 2.1 controlled corrections only. No application features were deleted, architecture was not redesigned, and original LCW branding/colors (`#0A2540` navy, `#00B4D8` cyan) were preserved untouched.

---

## 1. Executive Summary

- **Security Audit (`pnpm audit`):** Reduced from **40 advisories (17 high, 18 moderate, 5 low)** to **4 moderate advisories (0 critical, 0 high, 0 low)** via compatible version updates and targeted `pnpm.overrides` in `pnpm-workspace.yaml` with regenerated `pnpm-lock.yaml`. The remaining 4 moderate advisories require breaking major upgrades (`@nestjs/core` 10 → 11 and `@nestjs/cli` `glob` 10 → 13 / `minimatch` 9 → 11) and are deferred pending owner decision.
- **Android Signing Security:** Removed `signingConfig signingConfigs.debug` from the `release` build type in `apps/technician-android/android/app/build.gradle`. Release signing now reads `LCW_UPLOAD_STORE_FILE`, `LCW_UPLOAD_STORE_PASSWORD`, `LCW_UPLOAD_KEY_ALIAS`, and `LCW_UPLOAD_KEY_PASSWORD` from environment variables, untracked `apps/technician-android/android/keystore.properties`, or external Gradle properties, and fails explicitly if release credentials are absent. Debug builds continue using the local untracked `debug.keystore`.
- **Node.js 24 LTS Alignment:** Aligned root `package.json` `engines.node` to `>=22.11.0` (matching `@lcw/technician-android`), added `.nvmrc` (`24`) setting **Node.js 24 LTS** as the project standard, and updated `docs/05-requirements-risks-and-roadmap.md`.
- **Environment & S3 Clarification:** Documented `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_PASSWORD`, `INITIAL_SUPER_ADMIN_NAME`, and `INITIAL_SUPER_ADMIN_EMAIL` in `.env.example`, and confirmed `STORAGE_DRIVER=s3` (`S3_*`) is **planned placeholder configuration** while `UploadsService` currently implements local filesystem storage (`STORAGE_DRIVER=local`) only.
- **Gradle Deprecation Review:** Documented upstream AGP 9 / React Native 0.88 deprecation warnings (`android.builtInKotlin=false`, `android.newDsl=false`, obsolete variant APIs) without forcing an unnecessary major Gradle or AGP upgrade.
- **All Validation Checks Passed** (except `pnpm audit` returning exit code `1` solely due to the 4 deferred moderate advisories).

---

## 2. Changed Files

- `.env.example` — Documented `INITIAL_SUPER_ADMIN_*` variables and clarified `STORAGE_DRIVER=local` (implemented) vs `S3_*` (planned placeholder).
- `.gitignore` — Added `keystore.properties` / `apps/technician-android/android/keystore.properties` and broadened `*.keystore` / `*.jks` ignore rules.
- `.nvmrc` — Added (`24`) to standardize on Node.js 24 LTS.
- `package.json` — Aligned `engines.node` from `>=20.0.0` to `>=22.11.0` (matching `@lcw/technician-android`, supporting Node.js 24 LTS).
- `pnpm-workspace.yaml` — Added targeted `overrides` for patched non-breaking security resolutions.
- `pnpm-lock.yaml` — Regenerated for dependency overrides and TypeScript `6.0.3` alignment.
- `tsconfig.base.json`, `packages/shared/tsconfig.json`, `apps/website/tsconfig.json`, `apps/crm/tsconfig.json`, `backend/api/tsconfig.json` — Aligned TypeScript `6.0.3` compiler options (`ignoreDeprecations: "6.0"`, explicit `types`, `noUncheckedSideEffectImports: false`, `rootDir`).
- `packages/shared/package.json`, `apps/website/package.json`, `apps/crm/package.json`, `backend/api/package.json` — Aligned `"typescript": "^6.0.3"` with `@lcw/technician-android`.
- `apps/crm/app/globals.css` — Moved `@import 'leaflet/dist/leaflet.css';` before `@tailwind` directives.
- `apps/technician-android/.gitignore` — Removed `!debug.keystore` exception and added `keystore.properties`.
- `apps/technician-android/android/app/debug.keystore` — Unstaged/removed from Git index while preserved locally on disk for development.
- `apps/technician-android/android/app/build.gradle` — Replaced `signingConfig signingConfigs.debug` in `buildTypes.release` with `LCW_UPLOAD_*` external/untracked release signing and a `gradle.taskGraph.whenReady` guard blocking unconfigured release builds.
- `apps/technician-android/src/components/LcwUi.tsx`, `VerificationStatusScreen.tsx`, `RegistrationScreen.tsx`, `DocumentUploadScreen.tsx`, `PhotoUploadScreen.tsx`, `SiteReportScreen.tsx`, `WorkProgressScreen.tsx`, `MaterialRequestScreen.tsx` — Fixed `react-hooks/exhaustive-deps` error (`useCallback`) and 9 inline-style ESLint warnings.
- `docs/02-database-schema.md`, `docs/05-requirements-risks-and-roadmap.md`, `docs/08-technician-android-spec.md`, `docs/deployment.md`, `docs/phase-2.1-correction-report.md` — Updated MongoDB replica-set notes, Node.js 24 LTS standard, Windows Android env setup, `keystore.properties` release signing instructions, and this correction report.

---

## 3. Dependency Versions Changed

| Package | Previous Version(s) | Updated Resolved Version | Mechanism / Scope |
| :--- | :--- | :--- | :--- |
| `multer` | `2.0.2` (transitive) | `2.5.0` | `pnpm.overrides` (patched `<2.1.0` & 2.0.x DoS advisories) |
| `postcss` | `8.4.31` | `8.5.34` | `pnpm.overrides` (`postcss@^8.0.0`) |
| `body-parser` | `1.20.4` | `1.20.9` | `pnpm.overrides` (`body-parser@^1.20.0`) |
| `qs` | `6.14.3` | `6.17.1` | `pnpm.overrides` (`qs@^6.0.0`) |
| `js-yaml` | `4.1.0` | `4.3.2` | `pnpm.overrides` (`js-yaml@^4.0.0`) |
| `lodash` | `4.17.21` | `4.18.1` | `pnpm.overrides` (`lodash@^4.0.0`) |
| `file-type` | `20.4.1` | `21.3.4` | `pnpm.overrides` (verified compatible with NestJS unit & E2E tests; `20.5.0` remained vulnerable) |
| `picomatch` | `4.0.1` | `4.0.7` | `pnpm.overrides` (`picomatch@^4.0.0`) |
| `ajv` | `8.12.0` | `8.20.0` | `pnpm.overrides` (`ajv@^8.0.0`) |
| `webpack` | `5.97.1` | `5.113.0` | `pnpm.overrides` (`webpack@^5.0.0`) |
| `glob` | `10.4.5` | `10.5.0` | `pnpm.overrides` (`glob@^10.0.0`; resolves high CLI `-c/--cmd` advisory without major v13 bump) |
| `tmp` | `0.0.33` | `0.2.7` | `pnpm.overrides` (patched `tmp` advisory) |
| `typescript` | `5.9.3` | `6.0.3` | Updated in `@lcw/shared`, `@lcw/website`, `@lcw/crm`, `@lcw/api` to match `@lcw/technician-android` |

---

## 4. Security Audit — Vulnerabilities Resolved & Remaining

### Vulnerabilities Resolved (36 of 40)

- **All 17 high-severity advisories resolved (17 → 0):**
  - `multer` (7 high), `js-yaml` (3 high), `postcss` (2 high), `body-parser` (1 high), `lodash` (1 high), `glob` (1 high, `<10.5.0`), `picomatch` (1 high), `tmp` (1 high).
- **14 of 18 moderate advisories resolved (18 → 4):**
  - `qs` (4 moderate), `file-type` (2 moderate), `js-yaml` (2 moderate), `postcss` (2 moderate), `multer` (1 moderate), `lodash` (1 moderate), `picomatch` (1 moderate), `ajv` (1 moderate).
- **All 5 low advisories resolved (5 → 0).**

### Vulnerabilities Remaining (4 Moderate — Deferred Major Upgrades)

Running `pnpm audit` exits with code `1` with **4 moderate** advisories (`0 critical | 0 high | 0 low`). Resolving these requires breaking major dependency upgrades that were intentionally not forced:

| Severity | Package | Installed | Patched | Dependency Path | Reason Deferred (Owner Decision Required) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Moderate | `@nestjs/core` (`GHSA-36xv-jgw5-4q75`) | `10.4.22` | `>=11.1.18` | `backend__api > @nestjs/{core,mongoose,swagger,throttler,platform-express}` | Requires major NestJS `10.x` → `11.x` upgrade across Nest modules. |
| Moderate | `glob` (`GHSA-3g3m-2fjr-6pw4`) | `10.5.0` | `>=13.0.7` | `backend__api > @nestjs/cli > glob` | Dev tooling only; requires major `glob` `10.x` → `13.x` / `@nestjs/cli` upgrade. |
| Moderate | `minimatch` (`GHSA-g3hv-75wg-m249`) | `9.0.9` | `>=11.0.1` | `backend__api > @nestjs/cli > glob > minimatch` | Dev tooling only; `glob@10` requires `minimatch@^9.0.0`, patched only in `>=11.0.1`. |
| Moderate | `minimatch` (`GHSA-c859-jr93-m5j4`) | `9.0.9` | `>=11.0.8` | `backend__api > @nestjs/cli > glob > minimatch` | Dev tooling only; same `minimatch` `9.x` → `11.x` constraint. |

---

## 5. Android Signing & Gradle Review

### Release Signing Verification

Verified separately via `:app:signingReport --offline`, `:app:assembleRelease --dry-run --offline`, and `:app:assembleDebug --offline` (`GRADLE`/`JDK 17`):

- **Debug Variants (`debug`, `debugOptimized`, `debugAndroidTest`):**
  - `Config: debug`
  - `Store: F:\LIFTCRAFT-WORKS\apps\technician-android\android\app\debug.keystore` (local dev file preserved on disk, untracked in Git)
  - `Alias: androiddebugkey`
- **Release Variant (`release`):**
  - `Config: release`
  - `Store: C:\Users\LENOVO\.android\lcw-release.keystore` (resolved from external `LCW_UPLOAD_*` configuration outside the repository)
  - `Alias: lcw-technician-release`
- **Negative Guard Verification (without `LCW_UPLOAD_*` credentials):**
  - Tested `:app:assembleRelease --dry-run --offline` with empty `LCW_UPLOAD_*` properties; Gradle failed cleanly (`BUILD FAILED in 8s`, exit `1`) at `apps/technician-android/android/app/build.gradle:165` with an explicit error requiring `LCW_UPLOAD_STORE_FILE`, `LCW_UPLOAD_STORE_PASSWORD`, `LCW_UPLOAD_KEY_ALIAS`, and `LCW_UPLOAD_KEY_PASSWORD`, guaranteeing debug signing is never used for release builds.

### Debug APK Build Result

- Command: `.\apps\technician-android\android\gradlew.bat -p apps\technician-android\android :app:assembleDebug --offline`
- Result: **PASSED** (`BUILD SUCCESSFUL in 41s`, `173 actionable tasks: 16 executed, 157 up-to-date`)
- Output Artifact: `apps/technician-android/android/app/build/outputs/apk/debug/app-debug.apk` (`154,507,532` bytes)

### Gradle Deprecation Review (No Major Upgrades Performed)

- `apps/technician-android/android/gradle.properties` sets `android.builtInKotlin=false` and `android.newDsl=false`, which remain required for compatibility with `@react-native/gradle-plugin` (RN `0.88.1`) under AGP 9.x.
- `:app` (`applicationVariants`, `testVariants`, `unitTestVariants`) and `:react-native-safe-area-context` (`libraryVariants`) emit legacy variant API deprecation warnings slated for removal in AGP `10.0` / Gradle `10`.
- Per Phase 2.1 constraints, no major Gradle or AGP upgrade was performed; the existing Gradle `9.4.1` / AGP toolchain and working debug build were preserved.

---

## 6. Node.js, Environment & S3 Review

- **Node.js Standard:** Root `package.json` `engines.node` updated to `>=22.11.0` matching `apps/technician-android/package.json`. `.nvmrc` created with `24` (Node.js 24 LTS standard). All workspace packages built, typechecked, and passed tests cleanly under installed Node `v26.14.0` (which satisfies `>=22.11.0`), with compatibility verified across Next.js `15.5.29`, NestJS `10.4.22`, and React Native `0.88.1`.
- **Bootstrap Admin Env Vars:** `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_PASSWORD`, `INITIAL_SUPER_ADMIN_NAME`, and `INITIAL_SUPER_ADMIN_EMAIL` (consumed in `backend/api/src/users/users.service.ts`) are documented as optional one-time bootstrap settings in `.env.example`.
- **S3 Configuration Status (`PLANNED`):** Code review of `backend/api/src/config/env.config.ts` and `backend/api/src/uploads/uploads.service.ts` confirms `UploadsService` currently implements **local filesystem storage (`STORAGE_DRIVER=local`) only** and has no AWS S3 / R2 client dependency (`@aws-sdk/client-s3`) or S3 upload path. All `S3_*` entries in `.env.example` are **planned staging/production configuration placeholders**, now explicitly marked as such in `.env.example`.

---

## 7. Final Validation Summary

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| Frozen Lockfile Install | `pnpm install --frozen-lockfile` | **Passed** | Lockfile up to date and passed supply-chain checks (`1.1s`) |
| Workspace Typecheck | `pnpm run typecheck` | **Passed** | All 5 workspaces (`shared`, `website`, `crm`, `api`, `technician-android`) `0` errors |
| Production Builds | `pnpm run build` | **Passed** | `shared`, `api`, `website` (16/16 static pages), `crm` (16/16 static pages) built cleanly |
| Unit Tests | `pnpm test` | **Passed** | **5 suites, 10 tests passed** (`shared`: 1/4, `technician-android`: 2/3, `api`: 2/3) |
| Backend E2E Tests | `pnpm --filter @lcw/api run test:e2e` | **Passed** | **2 suites, 2 tests passed** (`test/security.e2e-spec.ts`, `test/platform.e2e-spec.ts`) |
| Android ESLint | `pnpm --filter @lcw/technician-android run lint` | **Passed** | `eslint .` exited `0` (0 errors, 0 warnings) |
| Dependency Audit | `pnpm audit` | **4 Moderate Remain** | `0` critical, `0` high, `4` moderate, `0` low (down from `40`) |
| Android Debug APK | `gradlew.bat -p apps\technician-android\android :app:assembleDebug --offline` | **Passed** | Built `app-debug.apk` (`154,507,532` bytes) |
| Android Signing Verify | `:app:signingReport --offline` & empty-release guard | **Passed** | `debug` → `debug.keystore`; `release` → external `lcw-release.keystore`; missing creds fail build |

---

## 8. Owner Decisions Recommended Next

1. Approve whether to schedule a dedicated major upgrade milestone for **NestJS `10.x` → `11.x`** (`@nestjs/core`, `@nestjs/cli` / `glob` / `minimatch`) to clear the final 4 moderate audit advisories.
2. When ready to switch `STORAGE_DRIVER=s3` in staging/production, implement the S3/R2 driver in `UploadsService` (using `@aws-sdk/client-s3`) before setting `STORAGE_DRIVER=s3`.
