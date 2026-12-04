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
- `CORS_ORIGINS=https://liftcraftworks.com,https://crm.liftcraftworks.com`
- `INITIAL_SUPER_ADMIN_*` (remove after initial Super Admin account is seeded and verified)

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
