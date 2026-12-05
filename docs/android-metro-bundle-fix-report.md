# LIFTCRAFT WORKS — Android Technician APK Metro Bundle Fix Report

**Date:** 2026-12-05  
**Application:** `apps/technician-android` (`@lcw/technician-android`, React Native `0.88.1` CLI)  
**Scope:** Diagnosed the Metro bundle error, fixed hoisted Hermes compiler resolution and production API URL defaults, executed clean debug and release APK builds, and verified embedded `index.android.bundle` bytecode and external release signing without modifying app architecture, screens, navigation, authentication, or offline sync.

---

## 1. Root Cause Analysis

1. **Installed Debug APK Without Metro Running:**  
   Only `apps/technician-android/android/app/build/outputs/apk/debug/app-debug.apk` had been built previously. Inspecting the ZIP entries of `app-debug.apk` showed zero files under `assets/` (`assets/index.android.bundle` is intentionally omitted by React Native's default `debuggableVariants = ["debug", "debugOptimized"]` so debug builds connect to Metro over port `8081` via `adb reverse`). Installing `app-debug.apk` standalone without a connected Metro server causes the red-screen error:
   > `"Unable to load script. Make sure you're running Metro or that your bundle index.android.bundle is packaged correctly for release."`

2. **Monorepo Hoisted `hermesc` Blocking `:app:createBundleReleaseJsAndAssets`:**  
   When running a standalone release build (`:app:createBundleReleaseJsAndAssets`), `@react-native/gradle-plugin` looked for `hermesc` relative to `react.root` (`apps/technician-android/node_modules/hermes-compiler/hermesc/%OS-BIN%/hermesc.exe` and legacy `node_modules/react-native/sdks/hermesc/%OS-BIN%/hermesc`). Because `pnpm-workspace.yaml` uses `nodeLinker: hoisted`, `hermes-compiler` is hoisted to root `node_modules/hermes-compiler`, causing `:app:createBundleReleaseJsAndAssets` to fail with:
   > `Couldn't determine Hermesc location. Please set react.hermesCommand to the path of the hermesc binary file.`

3. **Non-Production Default API URL in Release Builds:**  
   `apps/technician-android/src/services/api-client.ts` defaulted `DEFAULT_API_BASE` unconditionally to `'http://10.0.2.2:4000/api/v1'`, even when `__DEV__` is `false` (production release builds).

---

## 2. Files Changed & Fixes Applied

1. **`apps/technician-android/android/app/build.gradle`**  
   Set `react.hermesCommand` explicitly to the hoisted root compiler path while preserving `%OS-BIN%` OS detection:
   ```groovy
   def hermesBinName = System.getProperty("os.name").toLowerCase().contains("windows") ? "hermesc.exe" : "hermesc"
   hermesCommand = file("../../../../node_modules/hermes-compiler/hermesc/%OS-BIN%/${hermesBinName}").absolutePath
   ```
   Debug and release `signingConfigs` remain strictly separated (`debug.keystore` for `debug`; external `LCW_UPLOAD_*` credentials required for `release`, zero passwords in Git).

2. **`apps/technician-android/src/services/api-client.ts`**  
   Scoped `DEFAULT_API_BASE` by `__DEV__`:
   - `__DEV__ === true` (debug): `http://10.0.2.2:4000/api/v1`
   - `__DEV__ === false` (release): `https://api.liftcraftworks.com/api/v1`
   (User-configured overrides in Profile settings via `setMobileApiBaseUrl` continue to work.)

3. **`docs/android-metro-bundle-fix-report.md`**  
   Added this report.

---

## 3. APK Paths & Build Outputs

| Variant | Build Command | Output Path | File Size |
| :--- | :--- | :--- | ---: |
| **Debug APK** | `gradlew.bat -p apps\technician-android\android clean assembleDebug` | `apps/technician-android/android/app/build/outputs/apk/debug/app-debug.apk` | `153,247,618` bytes |
| **Release APK** | `gradlew.bat -p apps\technician-android\android assembleRelease --no-daemon --max-workers=1 --offline` | `apps/technician-android/android/app/build/outputs/apk/release/app-release.apk` | `67,228,383` bytes |

---

## 4. Release Bundle & API URL Verification

Inspected the generated `app-release.apk` archive directly:

- **Embedded JS Bundle Present:** `assets/index.android.bundle` (`1,497,788` bytes)
- **Compiled Hermes Bytecode Header:** `C6 1F BC 03 C1 03 19 1F` (compiled offline; release APK does not connect to or depend on Metro)
- **Additional Release Assets:** `assets/dexopt/baseline.prof` (`2,199` bytes), `assets/dexopt/baseline.profm` (`224` bytes)
- **API URL Check Inside `assets/index.android.bundle`:**
  - Contains `https://api.liftcraftworks.com/api/v1`: **`True`**
  - Contains `http://localhost`: **`False`**
  - Contains `10.0.2.2`: **`False`** (eliminated during production `__DEV__ = false` bundling)

---

## 5. Signing Verification

Verified both APKs independently with `C:\Users\LENOVO\AppData\Local\Android\Sdk\build-tools\37.0.0\apksigner.bat verify --verbose --print-certs` (no passwords printed):

| Variant | Verified | Scheme | Signer DN | Certificate SHA-256 Digest |
| :--- | :--- | :--- | :--- | :--- |
| **Debug APK** | `true` | APK Signature Scheme v2 | `CN=Android Debug, OU=Android, O=Unknown, L=Unknown, ST=Unknown, C=US` | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` |
| **Release APK** | `true` | APK Signature Scheme v2 | `CN=LiftCraft Works, OU=Field Engineering, O=LiftCraft Works, L=Hyderabad, ST=Telangana, C=IN` | `b02db35008159dda53293ced3b8773bf4f5222986eb5ef440f24ac4feabf01c4` |

Release APK is confirmed signed with the external `C:\Users\LENOVO\.android\lcw-release.keystore` (`lcw-technician-release`) certificate and not the debug keystore.

---

## 6. Test & Toolchain Results

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| Frozen Lockfile Install | `pnpm install --frozen-lockfile` | **Passed** | `Lockfile passes supply-chain policies` (`916ms`) |
| TypeScript Check | `pnpm --filter @lcw/technician-android run typecheck` | **Passed** | `tsc --noEmit` (`0` errors) |
| ESLint Check | `pnpm --filter @lcw/technician-android run lint` | **Passed** | `eslint .` (`0` errors, `0` warnings) |
| Jest Unit Tests | `pnpm --filter @lcw/technician-android run test` | **Passed** | `2` suites, `3` tests (`__tests__/syncEngine.test.ts`, `__tests__/App.test.tsx`) |
| Android Clean & Debug APK | `gradlew.bat clean assembleDebug` | **Passed** | Produced `app-debug.apk` (`153,247,618` bytes) |
| Android Release APK | `gradlew.bat assembleRelease --no-daemon --max-workers=1 --offline` | **Passed** | `BUILD SUCCESSFUL` (`294` tasks; produced signed `app-release.apk` with embedded `assets/index.android.bundle`) |

---

## 7. Remaining Issues / Notes

1. **Install `app-release.apk` for Standalone Phone Usage:** Distribute/install `apps/technician-android/android/app/build/outputs/apk/release/app-release.apk` (not `app-debug.apk`) whenever testing without a running Metro server; uninstall any prior debug APK with mismatched signature before installing `app-release.apk`.
2. **Production API Endpoint & Cleartext Traffic:** Release builds default to `https://api.liftcraftworks.com/api/v1` (HTTPS). Note that `AndroidManifest.xml` disables cleartext HTTP (`usesCleartextTraffic`) in release builds by default; if testing the release APK against a local HTTP server via `ProfileScreen`, HTTPS/tunneling is required unless cleartext is explicitly used only in debug builds.
3. **AGP 9 / Upstream Variant Deprecations:** Upstream `@react-native/gradle-plugin` and `react-native-safe-area-context` continue to emit non-blocking AGP 9 legacy variant API warnings.
