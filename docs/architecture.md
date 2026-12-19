# LIFTCRAFT WORKS — Implemented Architecture Overview

See also the foundational specifications in [00-brand-identity.md](./00-brand-identity.md) and [01-architecture-and-monorepo.md](./01-architecture-and-monorepo.md).

## 1. Monorepo Workspaces (`pnpm-workspace.yaml`)

| Workspace | Package | Stack | Purpose |
| :--- | :--- | :--- | :--- |
| Public Website | `@lcw/website` ([apps/website](../apps/website)) | Next.js 15, React 19, TypeScript, Tailwind CSS | 20 static routes covering corporate pages, 8 service divisions, `/products`, `/amc-services`, `/projects`, `/quote`, `/contact`, `/privacy-policy`, and `/terms-and-conditions`. Submits enquiries directly to `/api/v1/public/enquiries`. |
| CRM Web App | `@lcw/crm` ([apps/crm](../apps/crm)) | Next.js 15, React 19, TypeScript, Tailwind CSS, Leaflet | 19 authenticated operational routes across Dashboard analytics, Enquiries, Customers 360°, Quotations (+ PDF), Projects, AMC Contracts, Sites + Map, Technicians & KYC, Jobs, Materials/Inventory, Finance (+ PDF & GST), Reports, Employees (HR Attendance/Leaves & RBAC), Notifications, and Audit Logs. |
| Local compatibility API (not separately hosted) | `@lcw/api` ([backend/api](../backend/api)) | NestJS 10, Mongoose 8 (MongoDB), Swagger, Helmet, Throttler | Development/test `/api/v1/` REST API with JWT access/refresh rotation, optional RFC 6238 TOTP MFA, RBAC + verified-technician guards, AES-256-GCM KYC encryption, %PDF-1.4 document generation, and local or Supabase Storage. |
| Hosted Central API | `@lcw/worker` ([backend/worker](../backend/worker)) | Cloudflare Workers, Hono, MongoDB Atlas, Supabase Storage | Staging verification target for the single hosted `/api/v1` API; production promotion requires release validation. |
| Technician Android App | `@lcw/technician-android` ([apps/technician-android](../apps/technician-android)) | React Native CLI 0.88.1, TypeScript, Android SQLite, WorkManager | Offline-first field operations app (`18` screens) with KYC verification, assignment accept/decline, GPS check-in/out, maps navigation, checklist, before/after photos, customer sign-off reports, work history, material requests, and idempotent outbox sync. |
| Shared Package | `@lcw/shared` ([packages/shared](../packages/shared)) | TypeScript, Jest | Canonical enums (`UserRole`, `BusinessDivision`, `ServiceCategory`, `QuotationStatus`, `InvoiceStatus`, `AmcStatus`, etc.), `LCW_ID_PREFIXES` (`LCW-*`), validation helpers, and shared API types. |

## 2. Role-Based Access Control (RBAC)

Backend guards (`JwtAuthGuard`, `PermissionsGuard`, `VerifiedTechnicianGuard`) enforce every endpoint regardless of frontend visibility:
- **`SUPER_ADMIN`**: Unrestricted (`*`) platform and system governance, credential recovery, and mobile re-verification.
- **`ADMIN`**: Full operational, KYC verification, quotation, finance, AMC, inventory, and reporting access (`employees.write` reserved for Super Admin).
- **`MANAGER`**: Department operations manager (`enquiries.*`, `customers.*`, `quotations.{read,write,approve}`, `projects.*`, `sites.*`, `jobs.{read,write,assign}`, `technicians.read`, `materials.*`, `finance.read`, `reports.read`, `employees.read`).
- **`EMPLOYEE`**: Sales/operations CRM staff (`dashboard.read`, `enquiries.{read,write}`, `quotations.{read,write}`, `customers.read`, `projects.read`, `sites.read`, `jobs.read`, `materials.read`, `reports.read` + optional `extraPermissions`).
- **`TECHNICIAN`**: Field mobile operations (`mobile.self`); operational endpoints strictly gated by `VerifiedTechnicianGuard` and job/site ownership checks.

## 3. Core End-to-End Business Flow

1. **Public Enquiry** (`LCW-ENQ-*`) via website `/quote`, phone, WhatsApp, or manual CRM entry -> leads assigned (`PATCH /enquiries/:id/assign`) & tracked with follow-up reminders.
2. **Customer** (`LCW-CUS-*`) created manually or converted from enquiry, supporting multiple locations and unified 360° history.
3. **Commercial Quotation** (`LCW-QUO-*`) itemized by `SERVICE` / `MATERIAL` / `LABOUR`, server-computed GST & discount, downloadable `%PDF-1.4`, approval workflow, and conversion into a **Project** (`LCW-PRJ-*`).
4. **Site, Job & AMC Execution** (`LCW-SITE-*`, `LCW-JOB-*`, `LCW-AMC-*`) tracked across CRM and Android Technician App (accept/decline, maps nav, GPS, checklist, photos, materials, customer sign-off completion reports).
5. **Billing & Analytics** (`LCW-INV-*`, `LCW-PAY-*`, Expenses) with invoice PDFs, partial/full payment settlement, GST reporting, and 6-month revenue/expense dashboard analytics.
