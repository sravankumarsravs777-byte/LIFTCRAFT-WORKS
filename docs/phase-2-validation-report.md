# LIFTCRAFT WORKS - Phase 2 Project Validation Report

**Validation date:** 2026-12-04  
**Scope:** Existing monorepo configuration, workspace dependencies, builds, tests, Android debug APK buildability, Git ignore/tracking status, and dependency/security checks.  
**Changes:** No application, dependency, or configuration fixes were made. Build and test commands generated ignored build artifacts.

## Executive summary

The workspace passes TypeScript checks, all configured builds, all configured unit tests, backend end-to-end tests, and an offline Android debug APK build. No missing installed dependencies or TypeScript/build/test errors were found.

The project is **not ready for production release without security follow-up**: `pnpm audit` reports 40 advisories, including 17 high severity, and the Android release variant currently uses the tracked debug keystore. Environment-variable documentation also does not fully reflect variables consumed by the backend.

## 1. Passed checks

- Root, application, shared-package, TypeScript, Next.js, NestJS, React Native, and Android Gradle configuration files were inspected.
- `pnpm list -r --depth 0` resolved all five workspace packages; `@lcw/shared` links correctly into the API, website, CRM, and technician app.
- Shared package imports type-check and build across consumers.
- `pnpm run typecheck` — **passed** for all five packages with configured typecheck scripts.
- `pnpm run build` — **passed** for shared, backend API, website, and CRM.
- `pnpm test` — **passed**: 5 suites and 10 tests across shared, technician app, and backend unit tests.
- `pnpm --filter @lcw/api run test:e2e` — **passed**: 2 suites and 2 tests.
- `:app:assembleDebug` using the Android Gradle wrapper in offline mode — **passed**. A debug APK was produced at `apps/technician-android/android/app/build/outputs/apk/debug/app-debug.apk`.
- Android SDK components for API 37/build-tools 37.0.0 and the configured NDK were available for the successful build.
- `.gitignore` excludes `.env`, `.env.*` (while allowing `.env.example`), Android local properties, APK/AAB outputs, and other build artifacts.
- `.env`, backend `.env`, and both web `.env.local` files are ignored and are not tracked by Git.
- A source scan found test-only credential-like fixture strings, but no recognizable AWS access key, GitHub token, or private-key block. Local environment values were not included in this report.

## 2. Failed checks

- `pnpm audit --json` — **failed with advisories** (command exit code 1). The audit summary is 40 findings: **17 high, 18 moderate, 5 low, 0 critical**. Findings span runtime and development dependency paths.
- No TypeScript, application build, unit-test, backend end-to-end-test, or Android debug APK build failures were observed.

## 3. Warnings and validation gaps

- The root package accepts Node `>=20`, while the technician app declares Node `>=22.11`. The current Node `v26.14.0` satisfies both, but the root range does not communicate the mobile package's minimum requirement.
- The Gradle build emitted deprecation warnings for `android.builtInKotlin=false`, `android.newDsl=false`, and legacy Android variant APIs. The build also warns about deprecated Gradle features that will not be compatible with Gradle 10.
- Java 17 is present under `JAVA_HOME`, although `java` is not available on the shell `PATH`. Gradle used the configured Java installation and the build succeeded.
- Website and CRM package manifests do not define test scripts, so no application-specific tests were run for those two apps.
- `.env.example` and `AppConfig` do not document/type the `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_PASSWORD`, `INITIAL_SUPER_ADMIN_NAME`, and `INITIAL_SUPER_ADMIN_EMAIL` variables consumed by the backend. The backend's production startup check currently requires only MongoDB URI, JWT access/refresh secrets, and the KYC encryption key.
- The template includes `S3_*` settings, but no backend source references to those names were found in this validation. Confirm whether S3 support is intended to be implemented or whether those template entries are future configuration.
- Android is configured for four ABIs; the generated debug APK is approximately 154.5 MB. This is not a build failure, but release artifact size should be assessed.

## 4. Missing dependencies

- **None identified.** Workspace packages and their installed dependencies resolved, and the checks that exercise them completed successfully.

## 5. TypeScript errors

- **None.** All configured workspace typechecks passed.

## 6. Build errors

- **None.** Shared package, NestJS API, Next.js website, Next.js CRM, and Android debug APK builds passed.

## 7. Security issues

### Dependency advisories

The dependency audit reports the severity totals above. Affected paths include, among others:

- Backend/runtime dependency tree: `body-parser` 1.20.4, `multer` 2.0.2 (transitive), `js-yaml` 4.1.0, and `lodash` 4.17.21.
- Web build dependency tree: `postcss` 8.4.31.
- Backend development/build tooling: `glob` 10.4.5, `picomatch` 4.0.1, and `tmp` 0.0.33.

The audit includes multiple advisories and dependency paths; review the lockfile/audit output before choosing updates. No automated dependency changes were made.

### Android signing

- `apps/technician-android/android/app/debug.keystore` is tracked by Git.
- The Android release build type uses the debug signing configuration, which uses the default debug keystore credentials.
- This is unsuitable for production distribution. A release-signing setup should use a separately managed signing key that is not committed to the repository.

### Environment files and source scan

- The checked `.env` files are ignored and untracked; the values were deliberately withheld from the report.
- Credential-like matches in source were limited to backend test fixtures. No actual provider/private-key-shaped secret was identified by the heuristic scan.

## 8. Recommended corrections

1. Review and resolve the high-severity dependency advisories first, then rerun the audit and all affected checks.
2. Do not use the debug keystore for release signing; arrange an out-of-repository release-key workflow before publishing.
3. Align the root Node engine range with the technician application's requirement, or document the package-specific constraint clearly.
4. Reconcile backend-consumed bootstrap variables and the documented S3 settings with `.env.example` and startup validation.
5. Address Gradle/Android plugin deprecations before upgrading to Gradle 10 or a newer Android Gradle Plugin.
6. Add website/CRM test scripts only if tests for those applications are part of the project's approved validation criteria.

**No recommended correction above has been applied. Awaiting approval before making changes.**
