# LCW Deployment, Backups & Signed APK Runbook

> Approved hosted stack: Cloudflare Pages and Workers, MongoDB Atlas and Supabase Storage. Do not provision additional hosting or paid services without owner approval. Production promotion is separate from staging verification.

## 1. Deployment architecture

| Surface | Production target | Staging / implementation |
| --- | --- | --- |
| Website | `https://liftcraftworks.in` | Cloudflare Pages `lcw-website`, `https://staging.lcw-website.pages.dev` |
| CRM | `https://crm.liftcraftworks.in` | Cloudflare Pages `lcw-crm`, `https://staging.lcw-crm.pages.dev` |
| Central API | `https://api.liftcraftworks.in/api/v1` (target, not yet verified live) | Cloudflare Worker `lcw-api-worker-staging`, `backend/worker` |
| Database | MongoDB Atlas `lcw_production` | Isolated `lcw_staging` database and restricted DB user |
| Media storage | Supabase Storage | `lcw-public-media` for public assets; `lcw-private-documents` for restricted files |
| Android | Owner-approved signed APK | Separate staging API URL and QA APK |

The NestJS workspace `backend/api` is retained for development/testing and contract compatibility, not an additional cloud deployment. No legacy VM or external application host is needed in the intended architecture.

## 2. Deployment and usage controls

- Build and validate the static Pages exports in GitHub Actions. The staging workflow sets the explicit staging Worker URL at build time and rejects local/legacy URLs.
- Deploy the Worker to the staging environment only via the explicit staging workflow marker; do not use production credentials in staging.
- Requests must be user-driven: sign-in, opening the required module, explicit refresh/search submission, upload or save. Do not enable periodic probes, background polling, automatic retry loops or speculative prefetch.
- Use paginated/scoped reads, cached local UI state where appropriate and compressed technician photos. Never delete business records or unsynced outbox items just to reduce usage.
- Review actual provider usage and storage limits in the dashboards. Do not assume free-tier capacity is unlimited, or upgrade a plan automatically.
- Before production release, verify Worker parity, permissions, database write/read, file upload/download, Android real-device behavior, manual-request network behavior, and rotate previously exposed credentials. Confirm the production Worker and custom domain are available before switching clients. Do not move DNS before verification.

## 3. Environment secrets checklist

Use the environment-specific bindings in `backend/worker/wrangler.toml`. Set secrets via Wrangler/Cloudflare, not Git or client builds. See the [Worker README](../backend/worker/README.md).

- `MONGODB_URI`: environment-specific least-privilege Atlas account.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `KYC_ENCRYPTION_KEY`: independent, strong secrets per environment. Securely preserve the encryption key required to decrypt retained documents.
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY`: environment-appropriate server-only storage access. Never embed the secret key in the CRM, website or APK.
- `CORS_ORIGINS`: exact deployed client origins only.
- `NEXT_PUBLIC_API_BASE_URL`: explicit correct Worker URL for each Pages build. No fallback to a different live host.
- `INITIAL_SUPER_ADMIN_*`: only for supported one-time initial setup in an empty environment; do not reset or recreate an existing account through bootstrap.

Validate the deployment by an explicit manual health/ready request, then the approved application smoke tests; do not schedule routine health pings.

### Super Admin credential recovery

An authenticated active CRM Super Admin can recover an existing Super Admin account through `POST /api/v1/auth/super-admin/credentials/recover` using a bearer access token:

```json
{
  "userId": "<existing Super Admin user ID>",
  "newPassword": "<new secret>"
}
```

The endpoint accepts only an existing `CRM_STAFF` user with the `SUPER_ADMIN` role, bcrypt-hashes the new password, revokes that account's refresh tokens and outstanding password-reset tokens, and writes a `SUPER_ADMIN_CREDENTIALS_RECOVERED` audit event. It does not expose a stored password or alter the target's identity, role, or status. Access JWTs already issued remain valid until their short expiry. Send the request only over HTTPS, and do not put the new password in tickets, chat, shell history, or request logs.

This action is not public and cannot be invoked by an employee or technician. If no authorized Super Admin session is available, do not use bootstrap to replace the account and do not enable an unauthenticated reset path. Obtain project-owner approval, verify the operator's identity, and have an authorized database operator make a reviewed, auditable password-hash-only update to the existing Super Admin record, revoke its refresh/reset tokens, and record the recovery in the audit log. Preserve the existing user ID, role, and all unrelated records. This application does not implement production OTP/email delivery or a self-service break-glass tool.

### Change an existing Super Admin mobile number

An active Super Admin can update their own mobile number through `POST /api/v1/auth/super-admin/mobile` with a bearer access token and a reauthentication password:

```json
{
  "currentPassword": "<current secret>",
  "newMobile": "<new Indian mobile number>"
}
```

The API normalizes the number using the shared Indian-mobile validator, checks for another user with that normalized number, and relies on the users collection's unique mobile index to reject concurrent conflicts. A conflict returns `409` without modifying the Super Admin. A successful update changes only the authenticated user's mobile and adds a `SUPER_ADMIN_MOBILE_UPDATED` audit event without recording the phone number. Verify the persisted number and test login by the new mobile before treating the operation as complete; the previous number should no longer match that account.

---

## 4. Backup & disaster recovery

1. Verify the backup and restore process available on the current Atlas plan; retain encrypted owner-approved backups of necessary business records, with an isolated restore test before production release.
2. Preserve required private/public Supabase objects and their metadata. Verify access control, backup coverage and tested restoration; do not purge KYC or customer files without an approved retention policy and dependency review.
3. Verify health, CRM login, website enquiry submission and APK sync with isolated staging data before production promotion.

---

## 5. Building & Distributing the Signed Release Android APK

> Never commit production `.keystore` files or passwords to Git.

1. **Generate Release Keystore (one-time, stored offline in secure vault):**
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore lcw-release.keystore -alias lcw-technician -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Configure Release Signing** via environment variables (`LCW_UPLOAD_STORE_FILE`, `LCW_UPLOAD_KEY_ALIAS`, `LCW_UPLOAD_STORE_PASSWORD`, `LCW_UPLOAD_KEY_PASSWORD`) or an untracked `apps/technician-android/android/keystore.properties` file containing those four keys (do not place release passwords in tracked `gradle.properties`), and point `apps/technician-android/src/services/api-client.ts` (or Profile settings) to the verified API URL for the intended environment. Use `https://api.liftcraftworks.in/api/v1` only after the production API is verified live. Release builds refuse to proceed without explicit release signing credentials and never fall back to `debug.keystore`.
3. **Build Signed Release APK:**
   ```powershell
   cd apps/technician-android/android
   .\gradlew.bat assembleRelease
   ```
4. **Verify & Distribute:**
   - Output APK: `apps/technician-android/android/app/build/outputs/apk/release/app-release.apk`
   - Verify signature with `apksigner verify --verbose app-release.apk`
   - Publish SHA-256 checksum and distribute directly to technicians (no Play Store required).

---

## 6. Reference Specifications
- [05-requirements-risks-and-roadmap.md](./05-requirements-risks-and-roadmap.md)
- [testing-and-qa.md](./testing-and-qa.md)
