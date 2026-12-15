# 03. Central Backend REST API Specification

- **Base URL:** `https://api.liftcraftworks.in/api/v1` (Local Worker dev: `http://127.0.0.1:8787/api/v1`)
- **Documentation:** OpenAPI 3.1 / Swagger UI at `/api/docs` (disabled or auth-protected in production)
- **Standard Response Envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "meta": { "page": 1, "limit": 20, "total": 100 },
    "timestamp": "2026-12-04T05:00:00.000Z"
  }
  ```

---

## 1. Role-Based Access Control (RBAC) Matrix

| Module / Capability | Public | Technician (Verified) | Technician (Unverified) | Employee | Admin | Super Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Submit Website Enquiry | Yes | - | - | - | - | - |
| Technician Self-Registration & KYC Upload | Yes (Auth flow) | Self | Self | - | - | - |
| Assigned Jobs, Site Details, GPS, Progress, Reports | - | Own Assigned Only | **Blocked** | Read (Permitted) | Full | Full |
| Create Material Request / Confirm Receipt | - | Own Assigned Sites | **Blocked** | Read (Permitted) | Full | Full |
| Approve / Reject / Dispatch Materials & Inventory | - | **Blocked** | **Blocked** | **Blocked** (unless granted) | Full | Full |
| Verify/Approve Technicians & View Private KYC Docs | - | **Blocked** | **Blocked** | **Blocked** (unless granted) | Full (Logged) | Full (Logged) |
| Manage Employees, Roles & Permissions | - | **Blocked** | **Blocked** | **Blocked** | Limited | Full |
| View Audit Logs & System Settings | - | **Blocked** | **Blocked** | **Blocked** | Read | Full |

---

## 2. API Endpoint Groups

### A. Authentication & Session (`/api/v1/auth`)
- `POST /auth/crm/login` — CRM Admin/Employee login (email/mobile + password -> access + refresh JWT)
- `POST /auth/technician/login` — Technician mobile app login
- `POST /auth/technician/register` — Technician initial registration (First Name, Last Name, Mobile, Email [opt], Password, Informed Consent flag) -> returns `LCW-TECH-XXXX`
- `POST /auth/refresh` — Rotate refresh token & issue new short-lived access token
- `POST /auth/logout` — Revoke current refresh token
- `POST /auth/password-reset/request` & `POST /auth/password-reset/confirm` — OTP/token recovery flow
- `GET /auth/me` — Current authenticated user profile, role, permissions, and verification status

### B. Public Website (`/api/v1/public`)
- `POST /public/enquiries` — Rate-limited, validated quote enquiry intake with spam protection & optional image keys -> generates `LCW-ENQ-XXXX` + triggers CRM notification
- `POST /public/uploads/enquiry-image` — Validated image upload (strict MIME/magic-bytes/size check)
- `GET /public/projects` — Published portfolio items for Website `/projects` page

### C. CRM Dashboard & Reports (`/api/v1/dashboard`, `/api/v1/reports`)
- `GET /dashboard/summary` — Total customers, new enquiries, active projects, total sites, active technicians, assigned jobs, pending material requests, completed jobs, recent activities
- `GET /reports/sites` | `/reports/technicians` | `/reports/jobs` | `/reports/materials` | `/reports/projects/:id/progress`

### D. Enquiries & Customers (`/api/v1/enquiries`, `/api/v1/customers`)
- `GET /enquiries` (paginated, filter by status/source/category/date)
- `POST /enquiries` (manual CRM enquiry)
- `PATCH /enquiries/:id/status` & `POST /enquiries/:id/follow-ups`
- `POST /enquiries/:id/convert` — Converts enquiry into Customer (`LCW-CUS-XXXX`) and optionally Project
- `GET/POST/PATCH /customers`, `GET /customers/:id/history`

### E. Projects, Sites, Jobs & Assignments (`/api/v1/projects`, `/sites`, `/jobs`, `/assignments`)
- `GET/POST/PATCH /projects` (`LCW-PRJ-XXXX`) & `POST /projects/:id/documents`
- `GET/POST/PATCH /projects/:projectId/sites` (`LCW-SITE-XXXX`) & `GET /sites/:id/timeline`
- `GET/POST/PATCH /jobs` (`LCW-JOB-XXXX`)
- `POST /jobs/:id/assign` — Assign one or more verified technicians to a job/site
- `POST /jobs/:id/reassign` — Closes prior assignment with reason & preserves full history; creates new assignment inside MongoDB transaction
- `GET /jobs/:id/assignments` — Full historical assignment chain

### F. Technician Management & Verification (`/api/v1/technicians`, `/api/v1/verification`)
- `GET /technicians` (filter by `verificationStatus`, `isActive`, specialization)
- `GET /technicians/:id` & `PATCH /technicians/:id/status` (activate/deactivate)
- `POST /verification/documents` — Technician uploads Profile Photo, Identity Proof, and Address Proof (private storage)
- `GET /verification/pending` — CRM queue (`PENDING`, `UNDER_REVIEW`, `RESUBMIT_REQUIRED`)
- `POST /verification/:technicianId/decision` — Admin sets `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, or `RESUBMIT_REQUIRED` with remarks
- `GET /verification/documents/:docId/signed-url` — Generates short-lived (e.g., 60s) signed URL for authorized Admin ONLY and writes mandatory `auditLogs` entry

### G. Technician Mobile Operations (`/api/v1/mobile`)
- `GET /mobile/dashboard` — Counts for assigned, pending, in-progress, completed jobs, material requests
- `GET /mobile/jobs` & `GET /mobile/jobs/:id` — Strictly scoped to `activeTechnicianIds` containing current verified technician
- `POST /mobile/gps/checkin` | `POST /mobile/gps/checkout` | `POST /mobile/gps/failure`
- `POST /mobile/progress` — Partial or completion progress updates
- `POST /mobile/reports` — Maintenance checklists & site reports
- `POST /mobile/uploads/presign` — Pre-signed upload URL for site photos/material photos

### H. Materials & Inventory (`/api/v1/materials`, `/api/v1/inventory`)
- `GET/POST/PATCH /materials` — Master material catalog & stock thresholds
- `POST /material-requests` — Technician/Admin creates `LCW-MAT-XXXX`
- `POST /material-requests/:id/approve` | `/reject` — Admin decision
- `POST /material-requests/:id/dispatch` — Admin dispatches stock (atomic `inventoryTransactions` decrement)
- `POST /material-requests/:id/receive` — Technician confirms receipt (`receivedQty`)
- `POST /material-requests/:id/usage` — Technician logs `usedQty`, recalculating `remainingQty`
- `GET /inventory/transactions` — Filterable by project, site, material

### I. Offline Batch Synchronization (`/api/v1/sync`)
- `POST /sync/push` — Accepts ordered batch of offline operations (`operationId`, `type`, `deviceTimestamp`, `payload`); processes idempotently and returns per-operation `{ operationId, status: 'SYNCED' | 'CONFLICT' | 'REJECTED', serverId, serverTimestamp, error }`
- `GET /sync/pull?since=<ISO_TIMESTAMP>` — Delta pull of assigned jobs, sites, checklists, notifications, and material request updates for the authenticated technician

### J. Employees, Notifications & Audit Logs
- `GET/POST/PATCH /employees`, `GET /roles`, `PATCH /employees/:id/permissions`
- `GET /notifications`, `PATCH /notifications/:id/read`
- `GET /audit-logs` (filter by actor, action, entityType, date range)
