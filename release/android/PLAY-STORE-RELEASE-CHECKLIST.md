# LCW Technician — Google Play Console Release Checklist

## 1. Release Identity & Artifacts
- **App Name:** `LCW Technician`
- **Brand:** `LIFTCRAFTWORKS`
- **Package ID (`applicationId`):** `com.liftcraftworks.technician`
- **Version Name:** `1.0.0`
- **Version Code:** `2`
- **Signed APK:** `release/android/apk/LCW-Technician-v1.0.0-release.apk`
- **Signed Play Store AAB:** `release/android/aab/LCW-Technician-v1.0.0-release.aab`
- **Hi-Res App Icon (512 × 512 PNG):** `release/android/icons/play-store-icon-512.png`
- **Phone Screenshots (1080 × 1920 PNG):** `release/android/screenshots/01-login.png` – `08-reports.png`
- **Store Listing Text:** `release/android/store-listing/short-description.txt` and `full-description.txt`

---

## 2. Store Listing & Metadata
- **App Category:** `Business` (or `Productivity`)
- **Tags:** Field Service Management, Workforce Operations, Maintenance
- **Default Language:** English (India / United States)
- **Short Description (69 / 80 chars):** See `release/android/store-listing/short-description.txt`
- **Full Description (1581 / 4000 chars):** See `release/android/store-listing/full-description.txt`
- **Contact Details (Store Listing & Support):**
  - **Support / Privacy Email:** `info@liftcraftworks.com` (or verified `@liftcraftworks.in` support mailbox once DNS MX is active)
  - **Phone:** `+91 94404 09484`
  - **Website:** `https://liftcraftworks.in`
  - **Privacy Policy URL:** `https://liftcraftworks.in/privacy-policy`
  > **Release Blocker Note:** Verify `https://liftcraftworks.in/privacy-policy` returns HTTP `200` on production Cloudflare Pages before clicking **Submit for Review** (staging is live at `https://staging.lcw-website.pages.dev/privacy-policy`, while production `liftcraftworks.in` currently awaits production deployment).

---

## 3. Target Audience & Content Rating
- **Target Age Group:** `18 and over` (Internal enterprise field-service application for authorized adult technicians; not directed at children under 13).
- **Content Rating (IARC Questionnaire):** Expected `Everyone` / `3+` (no violence, mature content, gambling, or user-generated public social feed).
- **Ads Declaration:** `No, my app does not contain ads.`

---

## 4. App Access (Google Play Review Instructions)
Because `LCW Technician` requires an authenticated technician session (`MOBILE NUMBER + PASSWORD`):
1. In **Play Console → App Content → App Access**, select **"All or some functionality is restricted"**.
2. Create or assign a dedicated **Play Review Technician account** in the production database (`lcw_production` via CRM Employee/User management) before submission.
3. Enter the reviewer mobile number and password in Google Play Console App Access instructions (never store or commit credentials inside the repository or APK).
4. Ensure production API (`https://api.liftcraftworks.in/api/v1`) is deployed and healthy (`GET /api/v1/health/ready` → HTTP `200`) before submitting.

---

## 5. Permissions Declaration (`AndroidManifest.xml`)

| Permission | Justification for Play Console |
|---|---|
| `CAMERA` | Used exclusively when a technician taps camera capture on Service Reports, Site Visits, or Document Uploads to photograph equipment installations, safety checks, or breakdown evidence. |
| `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE` (maxSdkVersion 32) | Used when a technician explicitly picks existing site photos from device storage to attach to an assigned service job or customer sign-off record. Consider using Android Photo Picker in a future update if gallery access is ever replaced. |
| `ACCESS_FINE_LOCATION` & `ACCESS_COARSE_LOCATION` | Foreground-only explicit check-in/check-out coordinate capture on Site Visits (`Capture GPS & Check In`) to verify technician presence at the customer's site address. **No background location (`ACCESS_BACKGROUND_LOCATION`) is requested or used.** |
| `POST_NOTIFICATIONS` | Used to alert technicians about newly assigned service jobs, breakdown calls, and sync status updates. |
| `INTERNET` & `ACCESS_NETWORK_STATE` | Required for HTTPS synchronization with `https://api.liftcraftworks.in/api/v1` and online/offline queue status detection. |

---

## 6. Data Safety Declaration Summary

- **Does the app collect or share any required user data types?** `Yes` (collected for authenticated app functionality, account management, and field service audit records; **not sold or shared for advertising**).
- **Is all collected data encrypted in transit?** `Yes` (`https://api.liftcraftworks.in`, TLS/HTTPS enforced; `android:usesCleartextTraffic="false"` in release builds).
- **Do you provide a way for users to request data/account deletion?** `Yes` — documented on `/privacy-policy` via `info@liftcraftworks.com` and `+91 94404 09484`.

| Data Category | Collected | Shared | Purpose | Ephemeral / Optional |
|---|---|---|---|---|
| **Personal info** (Name, Mobile Number, Email / Employee ID) | Yes | No | App functionality, Account management | Required for technician login |
| **Location** (Approximate / Precise location) | Yes | No | App functionality (explicit foreground Site Visit GPS check-in) | Optional / triggered by check-in action |
| **Photos and videos** (Site photos & upload evidence) | Yes | No | App functionality (job completion reports & asset documentation) | Optional / user-initiated capture |
| **Files and docs** (Service PDFs, customer sign-off signatures) | Yes | No | App functionality | Optional / user-initiated upload |
| **App info & performance** (Sync queue diagnostics) | Yes (Minimal) | No | App functionality & reliability | Processed securely |

---

## 7. Pre-Submission Operational Checklist
- [ ] Deploy production website (`apps/website`) so `https://liftcraftworks.in/privacy-policy` returns HTTP `200`.
- [ ] Deploy production API (`backend/worker` `lcw-api`) so `https://api.liftcraftworks.in/api/v1/health/ready` returns HTTP `200`.
- [ ] Verify technician login end-to-end against `https://api.liftcraftworks.in/api/v1` using a dedicated test/review technician account.
- [ ] Opt in to **Play App Signing** in Google Play Console and upload `release/android/aab/LCW-Technician-v1.0.0-release.aab` signed by the existing upload keystore (`lcw-upload-keystore.jks`).
- [ ] Upload `release/android/icons/play-store-icon-512.png`, a `1024 × 500` Play Store Feature Graphic (create if required by Play Console Marketing section), and `release/android/screenshots/01-login.png` – `08-reports.png`.
