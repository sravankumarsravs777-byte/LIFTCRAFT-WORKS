# 01. System Architecture & Monorepo Structure

## 1. High-Level Technology Architecture

LIFTCRAFT WORKS uses a **single-monorepo, multi-application architecture** backed by one centralized NestJS API and one centralized MongoDB database.

```text
+-----------------------------------------------------------------------------------+
|                              CLIENT APPLICATIONS                                  |
|                                                                                   |
|  +---------------------------+  +-----------------------+  +-------------------+  |
|  | Public Website            |  | CRM Web Application   |  | Technician App    |  |
|  | https://liftcraftworks.in |  | https://crm.          |  | Android APK       |  |
|  | Next.js + TS + Tailwind   |  | liftcraftworks.in     |  | React Native CLI  |  |
|  | (Public + Quote Form)     |  | Next.js + TS+Tailwind |  | TS + SQLite       |  |
|  +-------------+-------------+  +-----------+-----------+  +---------+---------+  |
|                |                            |                        |            |
+----------------|----------------------------|------------------------|------------+
                 | HTTPS (REST / JSON)        | HTTPS (JWT + RBAC)     | HTTPS (JWT + Idempotent Sync)
                 v                            v                        v
+-----------------------------------------------------------------------------------+
|                   CENTRAL BACKEND: Cloudflare Worker (https://api.liftcraftworks.in) |
|  - Prefix: /api/v1/                                                               |
|  - Centralized Auth (JWT + Refresh Rotation) & RBAC Guards                        |
|  - Rate Limiting, DTO Validation, Audit Logging, Idempotency Interceptor          |
|  - Business Logic (ID Generators, Transactions, Notifications, Signed Media URLs) |
+------------------------------------+----------------------------------------------+
                                     |
                 +-------------------+-------------------+
                 |                                       |
                 v                                       v
+---------------------------------+     +-------------------------------------------+
| Central Database: MongoDB Atlas |     | Supabase Storage (private/public buckets) |
| - 17+ Mongoose Collections      |     | - Public/App Bucket: Website & Site Media |
| - Multi-document Transactions   |     | - Private Bucket: KYC / Identity Proofs   |
| - Atomic Business ID Counters   |     | - Pre-signed Time-Limited Access URLs     |
+---------------------------------+     +-------------------------------------------+
```

### Architectural Principles
1. **Single Source of Truth:** Only `backend/api` mutates MongoDB data or issues business IDs (`LCW-CUS-0001`, etc.). Frontends and mobile clients never connect directly to MongoDB or object storage credentials.
2. **Strict Separation of Concerns:** Website, CRM, and Android Technician App are independently buildable and deployable units sharing contracts, types, enums, and brand tokens via `packages/shared`.
3. **Offline-First Mobile Core:** The Android app treats local SQLite as its immediate UI data source and synchronizes through idempotent `/api/v1/sync/*` endpoints via Android `WorkManager`.
4. **Centralized Identity, Segregated Surfaces:** CRM Admin/Employee login and Technician login use separate UIs and token scopes, enforced by one centralized NestJS Auth/RBAC module.

---

## 2. Proposed Monorepo Folder Structure

Workspace management: **`pnpm` workspaces** (with `package.json` `"workspaces"` compatibility and optional `turbo.json` task orchestration).

```text
LIFTCRAFT-WORKS/
├── .github/
│   └── workflows/                     # CI pipelines (lint, typecheck, test, build checks)
├── apps/
│   ├── website/                       # Public marketing & enquiry website (Next.js)
│   │   ├── public/
│   │   │   ├── brand/                 # Original LCW logo & favicons
│   │   │   └── images/                # Service & project showcase assets
│   │   ├── src/
│   │   │   ├── app/                   # Next.js App Router pages (13 required routes)
│   │   │   │   ├── page.tsx           # 1. Home
│   │   │   │   ├── about/             # 2. About Us
│   │   │   │   ├── services/
│   │   │   │   │   ├── passenger-elevators/    # 3. Passenger Elevators
│   │   │   │   │   ├── home-elevators/         # 4. Home Elevators
│   │   │   │   │   ├── hospital-elevators/     # 5. Hospital Elevators
│   │   │   │   │   ├── goods-elevators/        # 6. Goods Elevators
│   │   │   │   │   ├── elevator-installation/  # 7. Elevator Installation
│   │   │   │   │   ├── elevator-maintenance/   # 8. Elevator Maintenance
│   │   │   │   │   ├── cctv-security/          # 9. CCTV & Security
│   │   │   │   │   └── electrical-services/    # 10. Electrical Services
│   │   │   │   ├── projects/          # 11. Projects / Portfolio
│   │   │   │   ├── contact/           # 12. Contact Us
│   │   │   │   └── quote/             # 13. Get a Quote
│   │   │   ├── components/            # Navbar, Footer, Hero, ServiceCard, QuoteForm
│   │   │   ├── lib/                   # API client for /api/v1/public/*, SEO helpers
│   │   │   └── styles/                # Tailwind & brand CSS variables
│   │   ├── next.config.ts
│   │   ├── tailwind.config.ts
│   │   └── package.json
│   │
│   ├── crm/                           # Internal CRM Web Dashboard (Next.js)
│   │   ├── public/
│   │   │   └── brand/                 # Original LCW logo
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/login/      # CRM login & password recovery
│   │   │   │   └── (dashboard)/       # Protected layout with RBAC sidebar & topbar
│   │   │   │       ├── page.tsx       # A. Dashboard KPIs & recent activity
│   │   │   │       ├── enquiries/     # B. Enquiry Management
│   │   │   │       ├── customers/     # C. Customer Management
│   │   │   │       ├── projects/      # D. Project Management
│   │   │   │       ├── sites/         # E. Site Management & Map View
│   │   │   │       ├── technicians/   # F. Technician KYC Review & Profiles
│   │   │   │       ├── jobs/          # G. Job Cards & Multi-Tech Assignment
│   │   │   │       ├── materials/     # H. Material Requests, Dispatch & Inventory
│   │   │   │       ├── reports/       # I. Site, Technician, Job, Material Reports
│   │   │   │       ├── employees/     # J. Employee Accounts, Roles & Permissions
│   │   │   │       ├── notifications/ # K. Notification Center
│   │   │   │       └── audit-logs/    # L. Immutable Audit Trail
│   │   │   ├── components/            # Reusable DataTable, StatusBadge, Modals, Maps
│   │   │   ├── hooks/                 # Auth session, RBAC `usePermission`, polling/queries
│   │   │   ├── lib/                   # Authenticated API client, token refresh handler
│   │   │   └── styles/
│   │   ├── next.config.ts
│   │   ├── tailwind.config.ts
│   │   └── package.json
│   │
│   └── technician-android/            # React Native CLI Android App (NO Expo)
│       ├── android/                   # Native Gradle Android project
│       │   ├── app/
│       │   │   ├── src/main/
│       │   │   │   ├── java/com/liftcraftworks/technician/
│       │   │   │   │   ├── MainActivity.kt
│       │   │   │   │   ├── MainApplication.kt
│       │   │   │   │   └── sync/      # Native WorkManager SyncWorker & Bridge Module
│       │   │   │   ├── res/           # App icons, splash, LCW logo drawables
│       │   │   │   └── AndroidManifest.xml
│       │   │   └── build.gradle
│       │   ├── build.gradle
│       │   ├── gradle.properties
│       │   └── settings.gradle
│       ├── src/
│       │   ├── app/                   # Root Navigator, Auth Gate, Sync Provider
│       │   ├── assets/                # Original LCW logo & offline icons
│       │   ├── components/            # LCW branded buttons, cards, status pills
│       │   ├── db/                    # SQLite connection, migrations, DAOs/repositories
│       │   ├── screens/               # All 20 required Technician screens
│       │   │   ├── auth/              # Splash, Login, Registration, ProfileDetails, DocumentUpload, VerificationStatus
│       │   │   ├── jobs/              # Dashboard, MyAssignedJobs, JobDetails, SiteDetails
│       │   │   ├── field/             # GpsCheckIn, GpsCheckOut, WorkProgress, MaintenanceChecklist, PhotoUpload, SiteReport
│       │   │   ├── materials/         # MaterialRequest
│       │   │   └── account/           # Notifications, Profile, OfflineSyncStatus
│       │   ├── services/              # API client, Encrypted session cache, GPS, Camera, SyncEngine
│       │   ├── store/                 # Local reactive state synced with SQLite
│       │   └── theme/                 # Brand color constants matching website & CRM
│       ├── __tests__/                 # Jest & React Native Testing Library specs
│       ├── metro.config.js
│       ├── tsconfig.json
│       └── package.json
│
├── backend/
│   └── api/                           # Central NestJS REST API
│       ├── src/
│       │   ├── common/                # Decorators, Guards, Interceptors, Filters, Pipes, ID Counter
│       │   ├── config/                # Typed env validation (Joi/Zod), Mongo, Storage, JWT config
│       │   ├── database/              # Mongoose module setup, counter schema, seed scripts
│       │   ├── modules/
│       │   │   ├── auth/              # Login, refresh, logout, password reset, session cache
│       │   │   ├── users/             # Base user accounts (Admin, Employee, Technician)
│       │   │   ├── roles/             # Role definitions & permission seeding
│       │   │   ├── permissions/       # Granular RBAC permission catalog
│       │   │   ├── technicians/       # Technician profiles, availability, status
│       │   │   ├── verification/      # KYC submission, review workflow, document access logs
│       │   │   ├── customers/         # Customer CRUD & service history
│       │   │   ├── enquiries/         # Public website & CRM manual enquiry intake
│       │   │   ├── projects/          # Project lifecycle & document linking
│       │   │   ├── sites/             # Multi-site management, coordinates, contacts
│       │   │   ├── jobs/              # Job cards, priorities, statuses, checklists
│       │   │   ├── assignments/       # Multi-tech assignment & non-destructive reassignment history
│       │   │   ├── materials/         # Material catalog, requests, approvals, dispatch, receipt
│       │   │   ├── inventory/         # Stock levels & atomic inventoryTransactions
│       │   │   ├── reports/           # Site progress timeline, site reports, CRM analytics
│       │   │   ├── gps/               # Check-in/check-out records & permission failure logs
│       │   │   ├── notifications/     # In-app CRM & Technician notifications
│       │   │   ├── uploads/           # File validation, private/public object storage, signed URLs
│       │   │   ├── sync/              # Idempotent batch sync endpoint for offline Android queue
│       │   │   └── audit-logs/        # Immutable audit & document-access log service
│       │   ├── app.module.ts
│       │   └── main.ts                # Global prefix /api/v1, Swagger, Helmet, ValidationPipe
│       ├── test/                      # Unit & e2e test suites
│       ├── nest-cli.json
│       ├── tsconfig.json
│       └── package.json
│
├── packages/
│   └── shared/                        # Cross-platform TypeScript contracts & design tokens
│       ├── src/
│       │   ├── constants/             # Brand colors, ID prefixes, file upload limits
│       │   ├── enums/                 # Roles, EnquiryStatus, JobStatus, VerificationStatus, ProgressStatus, SyncStatus
│       │   ├── types/                 # Shared API DTO interfaces & pagination envelopes
│       │   ├── validation/            # Shared regex/validation rules (Indian mobile, email, formats)
│       │   └── index.ts
│       ├── assets/                    # Master copy of original LIFTCRAFT WORKS logo
│       ├── tsconfig.json
│       └── package.json
│
├── docs/                              # Architecture, database, API, security & roadmap documentation
├── .env.example                       # Non-secret template of required environment variables
├── .gitignore
├── package.json                       # Monorepo root scripts & workspace config
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. Explanation of Each Folder

### `apps/website` — Public Website
- **Purpose:** Customer-facing presence for LIFTCRAFT WORKS across all 3 divisions, SEO landing pages for every elevator/security/electrical service, project portfolio, and quote intake.
- **Key Integration:** Submits enquiries (`POST /api/v1/public/enquiries`) directly to the central NestJS backend with server-side validation, spam protection (rate limiting + honeypot/Turnstile-ready hook), and optional image uploads.

### `apps/crm` — CRM Web Application
- **Purpose:** Internal operations portal for Super Admin, Admin, and Employees.
- **Key Integration:** Manages the complete lifecycle from enquiry conversion -> customer -> project -> multiple sites -> job cards -> multi-technician assignments -> material approvals/dispatch -> reports and audit logs. Uses role-based UI guards backed by strict API RBAC enforcement.

### `apps/technician-android` — Android Technician App
- **Purpose:** Native-wrapped React Native CLI Android app distributed directly via signed APK (no Expo, no Play Store dependency).
- **Key Integration:** Supports technician onboarding (KYC document upload & status tracking), job execution, GPS check-in/out, partial progress updates, maintenance checklists, photo capture, site reports, and material requests — all backed by local SQLite and automatic WorkManager background synchronization.

### `backend/api` — Central NestJS Backend
- **Purpose:** Single authoritative business logic, security, validation, and integration layer.
- **Folder Breakdown:**
  - `common/`: Cross-cutting concerns (JWT guard, `@RequirePermissions()` guard, audit interceptor, idempotency key handler, global exception filter, atomic `LCW-*` sequence generator).
  - `config/`: Strongly typed environment loader ensuring zero hardcoded credentials.
  - `database/`: Mongoose connection, schema registrations, and initial Super Admin / Role / Material unit seeders.
  - `modules/*`: 20 cohesive domain modules matching the platform's operational boundaries (Auth, Users, Roles, Permissions, Technicians, Verification, Customers, Enquiries, Projects, Sites, Jobs, Assignments, Materials, Inventory, Reports, GPS, Notifications, Uploads, Sync, AuditLogs).

### `packages/shared` — Shared Business Logic & Contracts
- **Purpose:** Eliminates enum/type drift across Website, CRM, Android App, and Backend.
- **Contents:** All status enums (verification, job, progress, material, sync), RBAC permission keys, response envelopes, ID formatting rules, and official LCW brand color tokens (`#1A2C43`, `#1E95D0`, `#FFFFFF`, `#F5F7FA`).

---

## 4. Brand Design System Tokens (Shared)

All UI tokens strictly enforce [00-brand-identity.md](./00-brand-identity.md) across `apps/website`, `apps/crm`, and `apps/technician-android` — **no unrelated brand colors**:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `brand.navy` | `#1A2C43` | Navigation bars, headings, primary buttons, CRM sidebar, splash & app headers |
| `brand.blue` | `#1E95D0` | Interactive elements, links, active states, highlights, progress indicators, focus rings |
| `brand.white` | `#FFFFFF` | Cards, forms, modals, input backgrounds, data tables |
| `brand.bgLight` | `#F5F7FA` | Page canvases, app screen backgrounds, subtle section dividers |

---

## 5. Approved Technology Stack & Tooling Policy

| Layer | Approved Stack | Strict Rules / Notes |
| :--- | :--- | :--- |
| **Public Website** | Next.js, TypeScript, Tailwind CSS | Independent Next.js app in `apps/website` |
| **CRM Web App** | Next.js, TypeScript, Tailwind CSS, reusable component library | Independent Next.js app in `apps/crm` |
| **Android Technician App** | React Native CLI, TypeScript, Native Android (`android/`), SQLite, Gradle | **NO Expo, NO Expo Router, NO Expo managed workflow** |
| **Central Backend** | Node.js, NestJS, TypeScript, REST APIs (`/api/v1/`) | Single authoritative business logic & auth layer |
| **Central Database** | MongoDB, Mongoose | Schema validation, indexes, ACID transactions |
| **Mobile Offline Storage** | SQLite | Local offline mirror + persistent sync outbox |
| **Development Tools** | VS Code, Google Antigravity, Git, GitHub | Monorepo version control & phase-by-phase commits |
| **Testing** | Postman, Jest, React Native Testing Library | Unit, integration, API regression, and offline tests |
| **Android Build** | Android Studio, Android SDK, Gradle | Direct signed `.apk` distribution (no Play Store required) |

### Licensing & Cost Policy
- **Free & Open-Source First:** Prefer FOSS libraries and tools across every layer.
- **Zero Unauthorized Paid Services:** Never purchase or provision paid services without explicit project owner approval.
