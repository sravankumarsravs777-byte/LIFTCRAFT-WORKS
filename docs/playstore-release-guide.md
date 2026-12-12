# LIFTCRAFT WORKS — Google Play Store Release Guide

**App Name:** LIFTCRAFT WORKS  
**Package Name (`applicationId`):** `com.liftcraftworks.technician`  
**Target SDK / Min SDK:** `targetSdk 36` / `minSdk 24`  
**Version:** `versionCode 1` (`versionName "1.0"`)  

---

## 1. Ready Build & Store Asset Locations

| Item | Requirement | File Path |
|---|---|---|
| **Testing APK (Standalone)** | Install directly on Android phone (JS bundled; no Metro needed) | `apps/technician-android/android/app/build/outputs/apk/release/app-release.apk` |
| **Play Store App Bundle (`.aab`)** | Signed upload bundle required by Google Play Console | `apps/technician-android/android/app/build/outputs/bundle/release/app-release.aab` |
| **App Icon (Hi-Res)** | `512 x 512 px`, 32-bit PNG (no black border artifacts) | `apps/technician-android/playstore-assets/app-icon-512x512.png` |
| **Feature Graphic** | `1024 x 500 px`, PNG | `apps/technician-android/playstore-assets/feature-graphic-1024x500.png` |
| **Phone Screenshots (8 files)** | `1080 x 1920 px` portrait PNG (`2` minimum, `8` max recommended) | `apps/technician-android/playstore-assets/screenshots/01-login.png` … `08-offline-sync.png` |
| **Privacy Policy Page** | Public HTTPS URL required in Play Console | `https://liftcraftworks.in/privacy-policy` ([apps/website/app/privacy-policy/page.tsx](../apps/website/app/privacy-policy/page.tsx)) |
| **Upload Keystore (PRIVATE)** | Required for all future Play Store `.aab` updates (gitignored!) | `apps/technician-android/android/lcw-upload-keystore.jks` + `apps/technician-android/android/keystore.properties` |

> **CRITICAL BACKUP WARNING:**  
> `lcw-upload-keystore.jks` and `keystore.properties` are gitignored so credentials are never leaked to Git. **Copy both files to an encrypted password manager / offline backup immediately.** If lost, Google Play rejects future `.aab` updates until you request an Upload Key Reset through Play Console Support.

---

## 2. What You Must Prepare Before Publishing on Google Play Console

### A. Production Backend Readiness (`https://api.liftcraftworks.in/api/v1`)
- Release `.aab` builds default to `https://api.liftcraftworks.in/api/v1` ([apps/technician-android/src/services/api-client.ts](../apps/technician-android/src/services/api-client.ts)).
- **Do NOT submit the `.aab` to Production review until `https://api.liftcraftworks.in/api/v1` is deployed and live**, because Google Play reviewers test login using the default production URL (`https://api.liftcraftworks.in/api/v1`).
- *(For testing before production DNS is live, open **Server Settings (Staging / Custom API)** on the APK Login screen and tap **Use Staging API**.)*

### B. Store Listing Text
- **App name (30 chars max):** `LIFTCRAFT WORKS`
- **Short description (80 chars max):**  
  `Field technician portal for elevator, CCTV & electrical jobs, GPS & checklists.`
- **Full description:**  
  > LIFTCRAFT WORKS Technician Portal equips authorized field engineers across Lifts & Elevators, CCTV & Security Systems, and Electrical Services with a unified mobile workflow.
  >
  > Key capabilities:
  > • View assigned installation, service, troubleshooting, and AMC jobs  
  > • Verified foreground GPS site check-in and check-out  
  > • Complete maintenance checklists and capture site inspection photos  
  > • Submit work progress updates, site reports, and spare material requests  
  > • Secure KYC onboarding and verification tracking  
  > • Offline-first SQLite caching with automatic background synchronization when online  
  >
  > Access is restricted to registered LIFTCRAFT WORKS field technicians and onboarding applicants.

### C. Privacy Policy & App Content Declarations
1. **Privacy Policy URL:** Deploy the updated website (`apps/website`) so `https://liftcraftworks.in/privacy-policy` is publicly reachable (`HTTP 200`, no login wall).
2. **App Access (Play Console → App content → App access):**
   - Select **"All or some functionality is restricted"** (login required).
   - Provide **dedicated Google Play reviewer test credentials** (mobile number + password for an active, `VERIFIED` technician account with at least 1 sample assigned job in the production database once live — never delete this account while review is active).
   - Explain clearly: *"This is an enterprise field operations app for LIFTCRAFT WORKS technicians. Sign in with the reviewer mobile number and password provided above."*
3. **Data Safety (Play Console → App content → Data safety):**
   Match exact permissions in [AndroidManifest.xml](../apps/technician-android/android/app/src/main/AndroidManifest.xml):
   - **Data collected & sent over HTTPS (encrypted in transit):**
     - **Personal info:** Name, Phone number, Email address (Account management, App functionality)
     - **Personal info / User IDs / Government ID & KYC docs (Verification):** Photos / files uploaded during KYC onboarding (Account management, Fraud prevention & compliance)
     - **Location (Approximate & Precise — Foreground only):** Captured strictly on technician-initiated Check-In / Check-Out (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`)
     - **Photos (`CAMERA`, `READ_MEDIA_IMAGES`):** Site work photos & verification uploads
   - **Data shared with third parties:** `No` (data stays on LIFTCRAFT WORKS backend/storage)
   - **Data deletion:** Supported via request to `LCW_CONTACT.email` (documented on `/privacy-policy`).
4. **Target Audience & Ads:**
   - **Ads:** `No, my app does not contain ads.`
   - **Target age group:** `18 and over` (enterprise workforce app; not directed at children).
   - **Government apps / Financial features / Health:** `No`.

### D. Closed Testing Requirement (New Personal Google Play Console Accounts)
- If your Google Play Developer account is a **Personal** account created after Nov 2023, Google Play requires **at least 12 opted-in testers running a Closed Test continuously for 14 days** before applying for Production access (Organization accounts with verified D-U-N-S bypass this 12-tester requirement).
- Upload `app-release.aab` to **Internal testing** first (instant distribution link for your team), then **Closed testing** (if personal account), then **Production**.

---

## 3. Rebuild Commands (When Incrementing `versionCode`)

Before every new Play Store release upload, increment `versionCode` (e.g. `1` → `2`) and `versionName` in [build.gradle](../apps/technician-android/android/app/build.gradle#L82-L83), then run from `apps/technician-android/android`:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'C:\Users\LENOVO\AppData\Local\Android\Sdk'
.\gradlew.bat assembleRelease bundleRelease --no-daemon
```
