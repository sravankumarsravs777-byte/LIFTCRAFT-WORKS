# 04. Security, Privacy Compliance & Offline-First Synchronization

## 1. Indian Privacy & UIDAI Compliance (Technician Verification)

### Regulatory & Design Controls
1. **No Aadhaar-Only Lock-In:** Registration explicitly accepts **Aadhaar, PAN Card, Voter ID, Driving Licence, or Passport** as Identity Proof. If the chosen document lacks a current residential address (e.g., PAN Card), the UI requires a separate Address Proof upload.
2. **Informed Consent:** Before document capture, the Android app displays a clear consent notice explaining purpose, authorized admin access, and retention period; `consentAccepted = true`, `consentVersion`, and `consentAcceptedAt` are persisted server-side.
3. **Data Minimization & Masking:**
   - Do **not** store full Aadhaar numbers in plaintext fields or logs. Store only masked digits (`XXXX-XXXX-1234`) when needed for display, or envelope-encrypted (`AES-256-GCM`) references.
   - Encourage/support masked Aadhaar uploads (VID / last-4-digits visible).
4. **Private Storage, Encryption at Rest & Zero Public URLs:**
   - Identity proofs and address proofs are encrypted at rest (`AES-256-GCM` application-level envelope encryption plus private storage SSE-S3/KMS) inside a **private bucket** (`lcw-private-kyc`) with public access blocked at policy level.
   - Authorized Admins view KYC documents strictly through authenticated, short-lived (60–120 sec) signed/streamed responses via `/api/v1/verification/documents/:docId/signed-url` (never exposed via public URLs).
5. **Mandatory Document Access Audit Logs:**
   - Every KYC document view, download link generation, approval, or rejection writes an immutable record to `auditLogs` (`actorUserId`, `documentId`, `ipAddress`, `timestamp`).
6. **Defined Retention & Deletion Policy:**
   - Rejected/abandoned onboarding documents: purged after **90 days** unless resubmitted.
   - Offboarded technician KYC documents: archived for statutory audit period, then purged on schedule via `retentionExpiresAt`.

---

## 2. File & Media Storage Security

- **Buckets:**
  - `lcw-private-kyc`: Technician identity/address proofs (strictly private, server-encrypted SSE-S3/KMS).
  - `lcw-operations-media`: Site photos, work reports, material photos, project docs (private by default, served via signed URLs to authenticated CRM/assigned technicians).
  - `lcw-public-website`: Approved portfolio images only.
- **Upload Validation Rules (NestJS):**
  - Validate **magic bytes** (`file-type`), not just file extension or `Content-Type` header.
  - Allowed MIME types: `image/jpeg`, `image/png`, `image/webp` (photos); `application/pdf` (project/KYC docs).
  - Max file size: `5 MB` per image, `10 MB` per PDF; server-side EXIF stripping / re-encoding recommended for public images.

---

## 3. Offline-First Architecture & Automatic Synchronization (Android)

### Local Storage & Session Caching
- **Offline Auth:** After a successful online login, the app stores the refresh token inside Android Keystore-backed encrypted storage (`EncryptedSharedPreferences` / Keychain) and caches the user profile + verification state in SQLite. Offline launches validate cached session expiry and allow field work without internet.
- **Data Integrity Rule:** **Never delete unsynchronized local SQLite rows or local photo files** until the backend explicitly confirms receipt (`SYNCED`) for that `operationId`.

### Sync Status State Machine
Every queued record (`sync_operations` & `sync_media_queue`) displays one of 5 required statuses:
- `PENDING` — Created offline, awaiting connectivity/worker run.
- `UPLOADING` — Currently being transmitted by `SyncEngine` / `WorkManager`.
- `SYNCED` — Server confirmed receipt and returned authoritative server ID/timestamp.
- `FAILED` — Transient network/5xx failure; eligible for exponential backoff retry.
- `RETRY_REQUIRED` — Exhausted automatic retries or hit validation/auth issue requiring user attention (e.g., re-login after token expiry).

### Synchronization Execution Order
When connectivity is detected (`NetInfo` + Android `WorkManager` `NetworkType.CONNECTED` constraint):
1. **Auth Check:** Refresh JWT if expired (if offline or refresh rejected -> mark state `RETRY_REQUIRED` and prompt re-auth without wiping local data).
2. **Media Upload First (or Presign -> Upload -> Attach Key):** Upload pending photos in `sync_media_queue` and record returned `storageKey`s.
3. **Ordered Text & GPS Push (`POST /api/v1/sync/push`):** Send pending GPS check-ins/outs, progress updates, checklists, site reports, and material requests in chronological `created_at` order with their client-generated UUID `operationId`.
4. **Idempotency Guarantee:** Backend stores `operationId` with a unique sparse index on target collections; duplicate retries return the original success result without creating duplicate records.
5. **Conflict Detection & Preservation:**
   - Append-only logs (`siteProgress`, `gpsCheckins`, `siteReports`) never overwrite each other — all historical records are preserved chronologically.
   - If a technician was reassigned away from a job while offline, `POST /sync/push` flags the conflict on that operation, preserves the technician's submitted work in an audit/conflict log rather than silently discarding it, and notifies CRM Admin.
6. **Delta Pull (`GET /api/v1/sync/pull`):** Fetch updated job assignments, site details, and material dispatch statuses into SQLite.

### Android Background Execution Realism
- Uses Android **`WorkManager`** (`PeriodicWorkRequest` + `OneTimeWorkRequest` triggered on connectivity restoration) with `Constraints(requiredNetworkType = NetworkType.CONNECTED)`.
- Respects Android Doze mode, App Standby Buckets, and OEM battery savers; the UI displays **"Last Synced At"** and never falsely promises instantaneous background sync when Android OS defers background jobs. A manual **"Sync Now"** button on the `Offline Sync Status` screen triggers an immediate foreground sync.

---

## 4. Site Visit & GPS Capture Rules
- GPS (`latitude`, `longitude`, `accuracyMeters`, `capturedAt`) is captured **only on explicit Check-In, Check-Out, or Progress submission** — **no continuous background tracking** by default.
- CRM map UI renders two distinct markers/labels when available:
  1. **Registered Site Location** (from `sites.registeredAddress` / `registeredCoordinates`)
  2. **Technician GPS Check-In/Out** (from `gpsCheckins` with accuracy radius)
- If location permissions are denied or GPS signal fails, the technician can submit an explicit `GPS_FAILURE_REPORT` reason (`PERMISSION_DENIED`, `GPS_DISABLED`, `TIMEOUT`) which is logged transparently in CRM.
