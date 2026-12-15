# Production Deployment, Backups, Costs & Signed APK Runbook

> **Policy:** No paid external services or live deployments are provisioned without explicit project owner approval. Use this runbook when the owner approves staging or production rollout.

---

## 1. Domain & Subdomain Architecture

| Surface | Target Domain | Recommended Production Hosting | SSL / DNS |
| :--- | :--- | :--- | :--- |
| **Public Website** | `https://liftcraftworks.in` | Cloudflare Pages (`apps/website`) | Cloudflare DNS + Universal SSL (HTTPS everywhere) |
| **CRM Web App** | `https://crm.liftcraftworks.in` | Cloudflare Pages (`apps/crm`) | Cloudflare proxy + Full (Strict) TLS |
| **Central API** | `https://api.liftcraftworks.in` | Cloudflare Workers (`backend/worker`) | Cloudflare Worker custom domain |
| **Database** | Internal private connection | MongoDB Atlas (Replica Set) | TLS + IP allowlist / VPC peering |
| **Media Storage** | Private & public buckets | Cloudflare R2 or AWS S3 | Private bucket policy for `lcw-private-kyc` |
| **Android App** | Direct `.apk` download | Hosted signed release APK (`liftcraftworks.in` / CRM link) | SHA-256 checksum published alongside APK |

---

## 2. Free Dev vs. Production Hosting Costs, Limits & Backups

| Component | Development / Testing (Free Tier) | Production Requirement & Risks | Approximate Cost & Renewal |
| :--- | :--- | :--- | :--- |
| **Domain (`liftcraftworks.in`)** | — | Auto-renew enabled + registrar lock | ~\$10–\$15 / year |
| **Website (Cloudflare Pages)** | Free (500 builds/mo, unlimited static bandwidth) | Suitable for static/edge marketing website; monitor worker limits if SSR added | \$0 (Free) or \$20/mo Pro |
| **CRM & Central API** | Cloudflare Pages/Workers free tiers | Workers Free has a 10 ms CPU limit; paid Workers provide up to 5 minutes of CPU time. Verify authentication CPU usage before production. | \$0 Free or paid Workers usage |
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
- `CORS_ORIGINS` must include `https://crm.liftcraftworks.in`; the Worker also adds approved production origins to its allowlist and does not enable wildcard CORS.
- Build the CRM with `NEXT_PUBLIC_API_BASE_URL=https://api.liftcraftworks.in/api/v1`.
- For one-time initial account creation only when the database has no Super Admin, configure all four variables on the API service: `INITIAL_SUPER_ADMIN_NAME`, `INITIAL_SUPER_ADMIN_MOBILE`, `INITIAL_SUPER_ADMIN_EMAIL`, and `INITIAL_SUPER_ADMIN_PASSWORD`. Mobile must be a valid Indian mobile number, email must be valid, and password must contain at least 8 characters (the value is not trimmed). If a Super Admin already exists, remove all four bootstrap variables from the API service; bootstrap stays disabled and does not change existing users. Never set only a subset or leave empty-valued placeholders in the API service.
- The Worker does not use `PORT`; it is deployed through Wrangler.

### Cloudflare Worker deployment commands

```powershell
pnpm install --frozen-lockfile
pnpm run build:shared
pnpm --filter @lcw/worker run typecheck
pnpm --filter @lcw/worker run test
pnpm --filter @lcw/worker exec wrangler deploy --env staging --dry-run
pnpm --filter @lcw/worker exec wrangler deploy --env staging
pnpm --filter @lcw/worker exec wrangler deploy
```

Production deployment is manual and restricted to `main` by `.github/workflows/deploy-worker.yml`. Configure the four application secrets for `lcw-api` before deploying production. Verify `/api/v1/health`, `/api/v1/health/live`, and `/api/v1/health/ready` after deployment.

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
2. **Configure Release Signing** via environment variables (`LCW_UPLOAD_STORE_FILE`, `LCW_UPLOAD_KEY_ALIAS`, `LCW_UPLOAD_STORE_PASSWORD`, `LCW_UPLOAD_KEY_PASSWORD`) or an untracked `apps/technician-android/android/keystore.properties` file containing those four keys (do not place release passwords in tracked `gradle.properties`), and point `apps/technician-android/src/services/api-client.ts` (or Profile settings) to `https://api.liftcraftworks.in/api/v1`. Release builds refuse to proceed without explicit release signing credentials and never fall back to `debug.keystore`.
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
