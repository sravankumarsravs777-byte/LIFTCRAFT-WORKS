# Testing, Security Verification & QA Guide

## 1. Automated Test Suites

| Workspace | Command | Coverage |
| :--- | :--- | :--- |
| **Shared (`@lcw/shared`)** | `pnpm --filter @lcw/shared test` | Brand color constants, `LCW-*` ID formatting, Indian mobile normalization, email validation, KYC masking |
| **Backend Unit (`@lcw/api`)** | `pnpm --filter @lcw/api test` | `AES-256-GCM` encryption/decryption, short-lived signed tokens, health controller |
| **Backend E2E (`@lcw/api`)** | `pnpm --filter @lcw/api run test:e2e` | Full MongoDB (`mongodb-memory-server`) workflows (`platform.e2e-spec.ts`) & RBAC/KYC/cross-tech isolation (`security.e2e-spec.ts`) |
| **Android App (`@lcw/technician-android`)** | `pnpm --filter @lcw/technician-android test` | Root navigation render + `SyncEngine` offline preservation & server ACK sync tests |
| **TypeScript & Builds** | `pnpm run build && pnpm run typecheck` | Compiles `@lcw/shared`, `@lcw/api`, `@lcw/website`, `@lcw/crm`, and typechecks all 5 workspaces |

## 2. Postman API Regression

Import [LIFTCRAFT-WORKS.postman_collection.json](./postman/LIFTCRAFT-WORKS.postman_collection.json) into Postman and configure `baseUrl`, `adminToken`, and `techToken` variables.

## 3. Android APK Verification

- **Debug APK (Local Emulator / USB Device):**
  ```powershell
  cd apps/technician-android/android
  .\gradlew.bat assembleDebug
  ```
- **Physical Device Offline Testing Checklist:**
  1. Register technician -> upload Profile Photo, Identity Proof (test PAN requiring separate Address Proof), and Address Proof.
  2. Verify unapproved technician is blocked from jobs; approve in CRM (`apps/crm/technicians`).
  3. Pull assigned jobs while online -> turn on **Airplane Mode** -> perform GPS Check-In, partial Work Progress, Maintenance Checklist, Photo capture, and Material Request.
  4. Verify items show `PENDING` in **Offline Sync Status** and remain persisted across app restart.
  5. Restore internet -> confirm automatic `WorkManager` / `NetInfo` sync transitions items to `SYNCED` without duplicates (`operationId` idempotency) and updates CRM site timeline.
