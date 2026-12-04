# 07. CRM Web Application Specification (`apps/crm`)

- **Domain:** `https://crm.liftcraftworks.com`
- **Stack:** Next.js (App Router), TypeScript, Tailwind CSS, Reusable Component Library
- **Branding:** Strictly follows [00-brand-identity.md](./00-brand-identity.md) (Original LCW logo, `#1A2C43` Navy, `#1E95D0` Blue, `#FFFFFF` White, `#F5F7FA` Light Background)

---

## 1. CRM User Roles & Role-Based Permissions

| Role | Scope & Authority |
| :--- | :--- |
| **1. Super Admin** | Full unrestricted system control: manages Admins, Employees, Roles & granular Permissions, audit logs, system settings, and all operational modules. |
| **2. Admin** | Full operational control: enquiries, customers, projects, sites, technician KYC verification/approval, job assignments/reassignments, material approvals/dispatch, and reports. |
| **3. Employees** | Least-privilege operational access scoped by assigned department and explicit permission keys (e.g., Sales/Coordinator handles Enquiries & Customers; Site Engineer views Projects/Sites/Reports without KYC or Inventory approval unless granted). |

- Every route, navigation item, and action button in `apps/crm` uses a shared RBAC permission guard (`usePermission(key)`), backed by strict NestJS `@RequirePermissions()` enforcement on the API.

---

## 2. CRM Modules (A–L)

### A. Dashboard (`/`)
Real-time KPI cards & activity stream from `GET /api/v1/dashboard/summary`:
- Total Customers
- New Enquiries
- Active Projects
- Total Sites
- Active Technicians
- Assigned Jobs
- Pending Material Requests
- Completed Jobs
- Recent Activities feed (clickable deep-links to enquiry/site/job/material records)

### B. Enquiry Management (`/enquiries`)
- Unified inbox showing **Website enquiries** (`source = WEBSITE`) and **Manual enquiries** (`source = MANUAL_CRM`)
- Lead status workflow (`NEW` -> `CONTACTED` -> `SITE_SURVEY` -> `QUOTED` -> `CONVERTED` / `LOST`)
- Customer follow-ups log with scheduled next follow-up date & assignee
- Full enquiry history + one-click **"Convert to Customer & Project"** (`LCW-ENQ-XXXX` -> `LCW-CUS-XXXX`)

### C. Customer Management (`/customers`)
- Customer profiles (`LCW-CUS-XXXX`) and contact details (primary/alternate mobile, email, billing address, GST)
- Linked multiple project records per customer
- Complete customer service & job history across all divisions

### D. Project Management (`/projects`)
- Create and manage projects (`LCW-PRJ-XXXX`) across divisions (`Lifts & Elevators`, `CCTV & Security`, `Electrical Services`)
- Project status tracking (`PLANNED`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED`, `CANCELLED`)
- Customer linking
- Secure project document attachments (drawings, BOQs, contracts)

### E. Site Management (`/sites`)
- Multiple independent sites (`LCW-SITE-XXXX`) per project
- Registered site address & registered coordinates
- Site contact person (name & mobile)
- Interactive map view distinguishing **Registered Site Address** vs. **Technician GPS Check-in/Check-out Coordinates**
- Independent site progress percentage, assigned technicians list, and chronological site reports/timeline

### F. Technician Management (`/technicians`)
- Incoming registration applications (`PENDING`, `UNDER_REVIEW`, `RESUBMIT_REQUIRED`, `VERIFIED`, `REJECTED`)
- Secure Identity & Address Proof verification viewer (time-limited signed URLs, masked ID display, every document view logged to `auditLogs`)
- Profile management (`LCW-TECH-XXXX`), specializations, and approval/rejection/resubmission actions
- Active / inactive account toggle (unapproved technicians cannot receive jobs)
- Complete technician assignment & work history

### G. Job Management (`/jobs`)
- Create job cards (`LCW-JOB-XXXX`) linked to project & site with priority (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) and division checklist template
- Direct technician assignment & **multiple technicians per site/job**
- Non-destructive **Reassignment** workflow capturing reason and preserving previous technician's start/end dates, assigned-by/reassigned-by, work performed, and prior reports
- Job status tracking & complete work history timeline

### H. Material Management (`/materials`)
- Master inventory catalog & remaining stock levels
- Incoming technician material requests (`LCW-MAT-XXXX`)
- Admin request approval / rejection workflow
- Admin material dispatch (`dispatchedQty`)
- Live tracking of `requestedQty`, `approvedQty`, `dispatchedQty`, `receivedQty`, `usedQty`, and `remainingQty`
- Filterable `inventoryTransactions` ledger by project, site, and material

### I. Reports (`/reports`)
Exportable/printable operational reports (CSV/PDF-ready views):
- Site Reports (progress, checklists, timelines, photos)
- Technician Reports (check-ins, completed jobs, active assignments)
- Job Reports (SLA/priority/status breakdown)
- Material Reports (consumption & remaining stock by project/site)
- Project Progress Reports (multi-site rollup)

### J. Employee Management (`/employees`)
- Create & manage Employee/Admin accounts
- Department assignment (Elevators, CCTV, Electrical, Operations, Accounts)
- Role assignment (`Super Admin`, `Admin`, `Employee`)
- Granular permission toggles per role/employee

### K. Notifications (`/notifications`)
Real-time/polled CRM notification center + unread badge covering:
- New enquiry (from Website or Manual)
- New technician registration / document resubmission
- Job assignment / reassignment
- Material request submitted / receipt confirmed
- Site progress update
- Job completion

### L. Audit Logs (`/audit-logs`)
Immutable, searchable compliance log capturing:
- User actions (logins, creates, edits, status transitions)
- Approval history (technician KYC approvals/rejections, KYC document views, material approvals)
- Assignment & reassignment history
- Before/after sanitized data diffs with actor, role, IP, and timestamp
