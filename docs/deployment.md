# Production Deployment, Backups, Costs & Signed APK Runbook

> **Policy:** No paid external services or live deployments are provisioned without explicit project owner approval. Use this runbook when the owner approves staging or production rollout.

---

## 1. Domain & Subdomain Architecture

| Surface | Target Domain | Recommended Production Hosting | SSL / DNS |
| :--- | :--- | :--- | :--- |
| **Public Website** | `https://liftcraftworks.com` | Cloudflare Pages (`apps/website`) | Cloudflare DNS + Universal SSL (HTTPS everywhere) |
| **CRM Web App** | `https://crm.liftcraftworks.com` | Always-on Node.js / Next.js host (`apps/crm`) | Cloudflare proxy + Full (Strict) TLS |
| **Central API** | `https://api.liftcraftworks.com` | Always-on Node.js host (`backend/api`) | Cloudflare proxy + Full (Strict) TLS |
| **Database** | Internal private connection | MongoDB Atlas (Replica Set) | TLS + IP allowlist / VPC peering |
| **Media Storage** | Private & public buckets | Cloudflare R2 or AWS S3 | Private bucket policy for `lcw-private-kyc` |
| **Android App** | Direct `.apk` download | Hosted signed release APK (`liftcraftworks.com` / CRM link) | SHA-256 checksum published alongside APK |

---

## 2. Free Dev vs. Production Hosting Costs, Limits & Backups

| Component | Development / Testing (Free Tier) | Production Requirement & Risks | Approximate Cost & Renewal |
| :--- | :--- | :--- | :--- |
| **Domain (`liftcraftworks.com`)** | — | Auto-renew enabled + registrar lock | ~\$10–\$15 / year |
| **Website (Cloudflare Pages)** | Free (500 builds/mo, unlimited static bandwidth) | Suitable for static/edge marketing website; monitor worker limits if SSR added | \$0 (Free) or \$20/mo Pro |
| **CRM & Central API** | Free hobby tiers sleep after inactivity & have low upload/RAM limits | **Do not use sleeping free tiers in production.** Requires always-on Node instances (min 1 GB RAM API, 512 MB–1 GB CRM) for file uploads, cron/retention, and mobile sync | ~\$10–\$30 / month total |
| **MongoDB Atlas** | M0 Free Tier (512 MB, shared CPU, **no automated continuous backups**) | **Production requires M10+ (or managed backups)** for automated daily snapshots, point-in-time recovery, and ACID transactions | ~\$57+/month (M10) or managed VPS with automated `mongodump` to encrypted R2/S3 |
| **Object Storage (R2/S3)** | R2 Free Tier: 10 GB/mo storage, zero egress fees | Enforce client/server image compression; configure lifecycle purge rule for 90-day rejected KYC docs | \$0 up to 10 GB, then \$0.015/GB/mo |
| **Uptime & Monitoring** | Free UptimeRobot / BetterStack checks on `/api/v1/health` | Alerting on 5xx spikes, disk usage, and TLS expiry | \$0–\$15 / month |

---

## 3. Environment Secrets Checklist (Production)

Before starting `backend/api`, `apps/website`, or `apps/crm`, set unique strong secrets outside Git (see [.env.example](../.env.example)):
- `NODE_ENV=production`
- `MONGODB_URI` (Atlas SRV URI with replica set)
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (64+ random bytes each)
- `KYC_ENCRYPTION_KEY` (32-byte / 64-hex-char secret — **back up securely in a password manager; losing it prevents decrypting stored KYC docs**)
- `CORS_ORIGINS` must include the deployed CRM origin (for Railway, `https://lcwcrm-production.up.railway.app`) while preserving any other required origins. The API also adds this exact production CRM origin to its allowlist; it does not enable wildcard CORS.
- On the CRM Railway service, set `NEXT_PUBLIC_API_BASE_URL=https://lcwapi-production.up.railway.app/api/v1` before building. The production client falls back to this API URL if the variable is absent; local development continues to default to localhost.
- For one-time initial account creation only when the database has no Super Admin, configure all four variables on the API service: `INITIAL_SUPER_ADMIN_NAME`, `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_EMAIL`, and `INITIAL_SUPER_ADMIN_PASSWORD`. Mobile must be a valid Indian mobile number, email must be valid, and password must contain at least 8 characters (the value is not trimmed). If a Super Admin already exists, remove all four bootstrap variables from the API service; bootstrap stays disabled and does not change existing users. Never set only a subset or leave empty-valued placeholders in the API service.
- Railway injects `PORT`; do not set a fixed production port. The API defaults to `4000` only for local development and serves the `/api/v1` prefix by default.

### Railway workspace deployment commands

For the API service, use the repository root as the Railway **Root Directory** (not `backend/api`), allowing pnpm to resolve the workspace and shared package:

| Railway setting | Value |
| --- | --- |
| Install Command (if configured manually) | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm run build:shared && pnpm run build:api` |
| Start Command | `pnpm --filter @lcw/api run start` |

Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `KYC_ENCRYPTION_KEY` on the **API service** in the correct Railway environment. Verify every value is non-empty in the deployed service environment, then redeploy. If no first-admin bootstrap is required, unset all four `INITIAL_SUPER_ADMIN_*` variables there. A successful image build alone does not establish that the API started; verify `/api/v1/health`, `/api/v1/health/live`, and `/api/v1/health/ready` after deployment.

For the CRM service, set `NEXT_PUBLIC_API_BASE_URL=https://lcwapi-production.up.railway.app/api/v1` on the **CRM service before its build**, then rebuild and deploy that service. The variable is embedded at build time by Next.js.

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

## 4. Backup & Disaster Recovery Procedure

1. **Database Backups:** Daily automated snapshots + weekly restore drill into an isolated staging cluster.
2. **Object Storage Versioning:** Enable bucket versioning on `lcw-private-kyc` and `lcw-operations-media`; enforce 90-day purge only on rejected/abandoned KYC documents (`retentionExpiresAt`).
3. **Pre-Release Smoke Verification:** Verify `/api/v1/health`, CRM login, Website enquiry submission (`LCW-ENQ-*`), and Technician APK sync before promoting DNS.

---

## 5. Building & Distributing the Signed Release Android APK

> Never commit production `.keystore` files or passwords to Git.

1. **Generate Release Keystore (one-time, stored offline in secure vault):**
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore lcw-release.keystore -alias lcw-technician -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Configure Release Signing** via environment variables (`LCW_UPLOAD_STORE_FILE`, `LCW_UPLOAD_KEY_ALIAS`, `LCW_UPLOAD_STORE_PASSWORD`, `LCW_UPLOAD_KEY_PASSWORD`) or an untracked `apps/technician-android/android/keystore.properties` file containing those four keys (do not place release passwords in tracked `gradle.properties`), and point `apps/technician-android/src/services/api-client.ts` (or Profile settings) to `https://api.liftcraftworks.com/api/v1`. Release builds refuse to proceed without explicit release signing credentials and never fall back to `debug.keystore`.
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
