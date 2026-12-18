# 05. Development Tools, Missing Requirements, Technical Risks & Implementation Sequence

## 1. Development Tools Audit (Current Workstation)

| Tool / Runtime | Required For | Status on Machine | Action Needed in Phase 2 |
| :--- | :--- | :--- | :--- |
| **Node.js** | Backend, Next.js, RN Metro | Installed (`v26.14.0`) | Standardize on **Node.js 24 LTS** (`.nvmrc`); root `engines.node` requires `>=22.11.0` matching React Native 0.88 |
| **npm** | Package management | Installed (`11.21.3`) | Available |
| **pnpm** | Monorepo workspace manager | **Not in PATH** | Install via `npm install -g pnpm` |
| **Git** | Version control & commits | Installed (`2.56.0`) | Initialize repo & configure remote |
| **JDK 17** | Android Gradle builds | Folder exists (`C:\Users\LENOVO\AppData\Local\Android\jdk-17`), `java` not in PATH | Add `%JAVA_HOME%\bin` to Windows `PATH` |
| **Android SDK** | React Native CLI & APK build | Folder exists (`C:\Users\LENOVO\AppData\Local\Android\Sdk`), `adb` not in PATH | Add `platform-tools` & `cmdline-tools` to `PATH`; verify SDK 34/35 & NDK |
| **Android Studio** | Emulator & SDK manager | Installed SDK detected | Verify emulator AVD or physical test device with USB debugging |
| **MongoDB** | Local/dev central DB | Not installed locally (`docker` not found) | Use free MongoDB Atlas M0 dev cluster **or** install MongoDB Community Server locally (replica set needed for transactions) |
| **Docker** | Optional local services | Not installed | Optional (not required if using Atlas M0 + local Node) |
| **Postman / Jest** | API & unit testing | To be configured | Install Jest in monorepo; export OpenAPI collection for Postman |

---

## 2. Identified Missing Requirements & Owner Decisions Needed

Before writing application code in Phases 3–10, the project owner should confirm:

1. **Technician Authentication Method:** Should technicians log in using **Mobile + Password**, **Mobile + OTP (SMS)**, or **Mobile + Password with OTP recovery**? *(SMS OTP requires an SMS gateway like MSG91/Twilio, which is a paid service — Password + local PIN/biometric offline unlock avoids per-SMS costs during development.)*
2. **Public Website Content & Assets:** Exact company address, phone numbers, official contact email, GST/registration details (if shown), project portfolio photos/descriptions, and copy for the 8 service pages.
3. **Maintenance Checklists:** Standardized checklist templates per division (Passenger/Home/Hospital/Goods Elevator, CCTV, Electrical) — or generic configurable checklist templates managed in CRM.
4. **Object Storage Provider:** Supabase Storage (public and private buckets). Keep privileged keys server-side; verify the configured plan limits.
5. **Website Spam Protection:** Server-side rate limiting + honeypot is free and built-in; confirm whether to also add free **Cloudflare Turnstile** on the Quote Enquiry form.
6. **CRM Map Provider:** OpenStreetMap / Leaflet (100% free, no billing key) vs. Google Maps API (paid beyond free credit). *(Recommend Leaflet + OpenStreetMap for CRM site & GPS visualization unless satellite/places autocomplete is required.)*
7. **Technician APK Distribution & Auto-Update:** Direct download link hosted on `liftcraftworks.in/downloads/technician.apk` (or private CRM link); check version only on explicit user request.

---

## 3. Technical Risks & Mitigations

| Risk | Severity | Impact | Mitigation |
| :--- | :---: | :--- | :--- |
| **Node.js v26 Compatibility** | High | React Native CLI, Gradle native plugins, or NestJS dependencies may fail on bleeding-edge Node v26 | Test toolchain in Phase 2; standardize on **Node.js 24 LTS** (`.nvmrc`, minimum `>=22.11.0`) if any native package fails to compile |
| **Offline Sync Partial Failures & Photo Bandwidth** | High | Field technicians on weak 2G/3G networks fail large photo uploads and lose data or create duplicates | Compress photos on-device before queueing, upload media separately from JSON, enforce UUID `operationId` idempotency, never delete local rows before server ACK |
| **Android OEM Background Restrictions** | Medium | Xiaomi/Samsung/Vivo battery savers kill background sync | Use an explicit **"Sync Now"** button and `"Last Synced"` indicator; preserve queued operations until acknowledgement. No background sync or automatic retry loops. |
| **MongoDB Transactions Requirement** | Medium | Standalone local MongoDB does not support multi-document transactions | Configure local MongoDB as a 1-node replica set (`rs.initiate()`) or use MongoDB Atlas M0 free tier |
| **UIDAI / PII Exposure** | Critical | Storing raw Aadhaar numbers or exposing KYC photos via public URLs creates legal liability | Accept 5 ID types, mask ID numbers, private bucket + 60s signed URLs + audit logs on every view |
| **Monorepo Shared Package Resolution in Metro** | Medium | React Native Metro bundler historically struggles with `pnpm` symlinks | Configure `metro.config.js` (`unstable_enableSymlinks: true` + `watchFolders`) and test Android bundling in Phase 2 |
| **Free-Tier Hosting Limitations in Production** | High | Free tiers sleep/throttle, lack automated daily backups, and have low storage/bandwidth caps | Use free plans only for dev/staging; review production SLA, backups, and renewal costs before Phase 10 go-live |

---

## 4. Production Hosting Cost, Limits & Operational Considerations (Preview for Phase 10)

> **No external accounts or paid services will be created without owner approval.**

- **Website and CRM:** Cloudflare Pages static exports at `liftcraftworks.in` and `crm.liftcraftworks.in`.
- **Backend API:** Cloudflare Workers (`backend/worker`); the staging Worker is the current verification target. Confirm the production Worker and custom domain before launch.
- **Database:** MongoDB Atlas, with separate staging and production databases and restricted credentials. Verify plan capacity, backup coverage and restore testing.
- **Media Storage:** Supabase Storage, with public/private access separation; compress technician photos and keep only records allowed by an approved retention policy.
- **Usage:** No background API polling, automatic retry loops, routine uptime pings or speculative prefetch. Do not upgrade plans without owner approval.

---

## 5. Exact Implementation Sequence (Phases 1–10)

1. **Phase 1 (Current — Awaiting Review):** Workspace inspection, architecture, folder structure, DB schema, API contracts, risk register, and `docs/`.
2. **Phase 2 — Environment & Monorepo Setup:** Verify/fix `PATH` for JDK 17 & Android SDK, install `pnpm`, verify Node LTS, initialize Git + GitHub repo, scaffold workspace config (`pnpm-workspace.yaml`), `packages/shared` (brand tokens, enums, logo asset), and verify Metro/Next/Nest builds.
3. **Phase 3 — Central NestJS Backend, MongoDB & Auth:** Implement Mongoose schemas, atomic `LCW-*` counters, centralized Auth + RBAC guards, Audit Logs, Private/Public Upload module, and Swagger docs + unit tests.
4. **Phase 4 — Public Website & Enquiry Integration:** Build all 13 Next.js pages with LCW branding, wire Quote Enquiry form + image upload to `POST /api/v1/public/enquiries`, verify enquiries appear in DB.
5. **Phase 5 — CRM Web Application:** Build RBAC-protected CRM layout and all 12 modules (Dashboard, Enquiries, Customers, Projects, Sites + Map, Technician Verification + KYC Viewer, Jobs + Multi-Tech Reassignment, Materials/Inventory, Reports, Employees, Notifications, Audit Logs).
6. **Phase 6 — React Native CLI Android App (Core & Auth):** Initialize native RN CLI project (no Expo), build Splash, Login, Registration, Profile, KYC Document Upload, Verification Status, and Dashboard screens.
7. **Phase 7 — SQLite Offline Storage & Manual Sync:** Implement SQLite mirror + `sync_operations` / `sync_media_queue`, encrypted offline session cache, user-triggered sync, `/api/v1/sync/push` & `/pull`, and `Offline Sync Status` screen.
8. **Phase 8 — Field Workflows (GPS, Progress, Reports, Photos, Materials):** Implement GPS Check-In/Out + failure reporting, partial work progress, maintenance checklists, photo capture/compression, site reports, and end-to-end Material Request -> Admin Dispatch -> Technician Receipt/Usage flow.
9. **Phase 9 — Integration, Security & End-to-End Testing:** Jest unit/integration tests, Postman API regression suite, React Native component/offline tests, security review (UIDAI/KYC access controls, RBAC bypass tests), and physical Android device APK testing.
10. **Phase 10 — Production Deployment & Signed APK Release:** Review production hosting costs/SLAs with owner, provision production DB/backups/SSL/DNS, deploy API/CRM/Website, generate signed release APK (`assembleRelease`), and document operations/runbooks.
