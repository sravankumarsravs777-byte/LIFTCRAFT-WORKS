# 08. Android Technician Application & Field Workflows (`apps/technician-android`)

- **Platform:** React Native CLI + TypeScript + Native Android (`android/`, Gradle) — **NO Expo, NO Expo Router**
- **Distribution:** Direct signed `.apk` distribution (no Google Play Store dependency)
- **Offline Engine:** Local SQLite + Android `WorkManager` background sync
- **Branding:** Strictly follows [00-brand-identity.md](./00-brand-identity.md) (`#1A2C43` Navy, `#1E95D0` Blue, `#FFFFFF` White, `#F5F7FA` Light Background, original LCW logo)

---

## 0. Windows Android Development Environment

Install the JDK version required by the Android Gradle Plugin (JDK 17 for the validated toolchain), Android SDK Platform 37, Android Build Tools 37.0.0, and the NDK version pinned in `apps/technician-android/android/build.gradle`.

In PowerShell, point `JAVA_HOME` to the installed JDK directory and `ANDROID_HOME` to the Android SDK directory. For example:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:Path"
java -version
adb version
sdkmanager --list
```

Replace the example JDK path with the actual installation path. Persist these variables in Windows Environment Variables if required across shells. The Android Gradle wrapper is at `apps/technician-android/android/gradlew.bat`.

---

## 1. Technician Registration, KYC & Approval Workflow

1. **Mandatory Registration Fields:**
   - First Name, Last Name, Mobile Number, Profile Photo, Identity Proof, Address Proof (Email is optional).
2. **Accepted Identity Proofs (No Aadhaar-Only Lock-In):**
   - Aadhaar, PAN Card, Voter ID, Driving Licence, or Passport.
   - If the selected identity document does not contain a valid residential address (e.g., PAN Card), the app enforces a separate acceptable Address Proof upload.
3. **Informed Consent & Security:**
   - Explicit consent screen prior to document upload; documents uploaded directly to private Supabase storage (`lcw-private-documents`), never exposed via public URLs, with masked/encrypted identifiers and audit-logged admin review.
4. **Verification Lifecycle:**
   - `PENDING` -> `UNDER_REVIEW` -> `VERIFIED` / `REJECTED` / `RESUBMIT_REQUIRED`
   - Unique **Technician ID** (`LCW-TECH-0001`) assigned on registration.
   - **Hard Gate:** Unapproved technicians (`verificationStatus !== 'VERIFIED'` or `isActive === false`) can view `Verification Status` and resubmit documents if requested, but **cannot receive or access jobs**.

---

## 2. Required Screens (All 20)

| # | Screen | Category | Core Responsibility |
| :---: | :--- | :--- | :--- |
| 1 | **Splash Screen** | Auth | Original LCW logo on Navy/White identity; validates cached offline/online session |
| 2 | **Login** | Auth | Mobile + Password login; offline encrypted session unlock when offline |
| 3 | **Registration** | Onboarding | First/Last Name, Mobile, Email (opt), Password, Specializations, Informed Consent |
| 4 | **Profile Details** | Onboarding | Profile photo capture/crop & address/contact verification details |
| 5 | **Document Upload** | Onboarding | Identity Proof (5 accepted types) + conditional/separate Address Proof upload |
| 6 | **Verification Status** | Onboarding | Live status (`Pending`, `Under Review`, `Verified`, `Rejected`, `Resubmit Required`) & remarks |
| 7 | **Dashboard** | Core | Counts for Assigned, Pending, In-Progress, Completed jobs, Material Requests, and Pending Sync items |
| 8 | **My Assigned Jobs** | Jobs | Strictly scoped to authorized assigned jobs (`activeTechnicianIds`), filterable by status/priority |
| 9 | **Job Details** | Jobs | Job card (`LCW-JOB-XXXX`), scope, priority, checklist preview, actions (Check-in, Progress, Report, Materials) |
| 10 | **Site Details** | Jobs | Site (`LCW-SITE-XXXX`), registered address, site contact call link, registered coordinates, activity timeline |
| 11 | **GPS Check-in** | Field | Captures lat, lng, accuracy, timestamp, Job/Site/Tech IDs; supports GPS failure reporting |
| 12 | **GPS Check-out** | Field | Captures checkout coordinates, accuracy, timestamp (queued offline if needed) |
| 13 | **Work Progress** | Field | Non-blocking partial or completion status updates (9 statuses) + notes + optional GPS |
| 14 | **Maintenance Checklist** | Field | Division-specific inspection items with pass/fail & remarks (saved offline in SQLite) |
| 15 | **Photo Upload** | Field | Camera/gallery capture tagged as `SITE`, `BEFORE`, or `AFTER`, compressed locally & queued |
| 16 | **Material Request** | Materials | Stock status report + request (`materialName`, `qty`, `unit`, `description`, optional photo) + receipt/usage confirmation |
| 17 | **Site Report** | Field | Structured progress, completion, or additional work request report |
| 18 | **Notifications** | Account | Job assignments, KYC updates, material dispatch alerts |
| 19 | **Profile** | Account | Technician ID (`LCW-TECH-XXXX`), read-only verification badge, logout, app version |
| 20 | **Offline Sync Status** | Account | Per-item queue statuses (`Synced`, `Pending`, `Uploading`, `Failed`, `Retry Required`), last sync timestamp, **"Sync Now"** button |

---

## 3. Field Execution Rules (GPS, Progress & Materials)

- **GPS Check-In / Check-Out:** Captured strictly on explicit technician check-in/check-out or progress action — **no continuous background location tracking** by default. Authorized reporting of `PERMISSION_DENIED`, `GPS_DISABLED`, or low-accuracy errors is built in.
- **Partial Progress Allowed:** Technicians can submit partial progress (`WORK_NOT_STARTED`, `WORK_STARTED`, `WORK_IN_PROGRESS`, `WORK_PAUSED`, `MATERIAL_REQUIRED`, `MATERIAL_EXHAUSTED`, `WAITING_FOR_MATERIAL`, `WORK_COMPLETED`, `FOLLOW_UP_REQUIRED`) across multiple visits without forced single-visit completion.
- **Material Workflow on Mobile:**
  - Report stock state (`AVAILABLE`, `LOW`, `EXHAUSTED`, `REQUIRED`, `ADDITIONAL_NEEDED`).
  - Submit request (`LCW-MAT-XXXX`) -> Admin approves & dispatches in CRM -> Technician confirms `receivedQty` -> logs `usedQty` -> system tracks `remainingQty`.
- **Access Isolation:** Technicians cannot access other technicians' profiles, KYC documents, unassigned jobs, CRM admin functions, or inventory admin controls.
