# API Documentation (`/api/v1`)

The approved production API is the Cloudflare Worker at `https://api.liftcraftworks.in/api/v1`. The NestJS API remains a rollback/reference implementation. Full field details are in [03-api-specification.md](./03-api-specification.md) and [LIFTCRAFT-WORKS.postman_collection.json](./postman/LIFTCRAFT-WORKS.postman_collection.json).

## Health & Authentication
- `GET /api/v1/health`, `/health/live`, `/health/ready` *(Public)*
- `POST /api/v1/auth/crm/login` *(Public; returns `{ mfaRequired, mfaChallengeToken }` if TOTP MFA is enabled)*
- `POST /api/v1/auth/crm/mfa-verify` *(Public; verifies challenge + TOTP or single-use recovery code)*
- `POST /api/v1/auth/mfa/setup`, `enable`, `disable` *(CRM_STAFF authenticated)*
- `POST /api/v1/auth/technician/register`, `technician/login`, `refresh`, `logout`, `password-reset/request`, `password-reset/confirm`
- `POST /api/v1/auth/super-admin/credentials/recover`, `super-admin/mobile` *(`SUPER_ADMIN` only)*

## Website Enquiries, Customers & Quotations
- `POST /api/v1/public/uploads/enquiry-image`, `POST /api/v1/public/enquiries` *(Public, honeypot + rate-limited)*
- `GET /api/v1/enquiries` *(filters: `leadStatus`, `source`, `assignedTo`, `followUpDue`, `search`)*, `POST /api/v1/enquiries` *(`MANUAL_CRM`/`PHONE`/`WHATSAPP`)*, `PATCH /api/v1/enquiries/:id/assign`, `PATCH /api/v1/enquiries/:id/status`, `POST /api/v1/enquiries/:id/follow-ups`, `POST /api/v1/enquiries/:id/convert`
- `GET/POST /api/v1/customers`, `GET /api/v1/customers/:id`, `PATCH /api/v1/customers/:id`, `GET /api/v1/customers/:id/history`
- `GET/POST /api/v1/quotations`, `GET/PATCH /api/v1/quotations/:id`, `GET /api/v1/quotations/:id/pdf`, `POST /api/v1/quotations/:id/{send,approve,reject,convert-to-project}`

## Projects, Sites, AMC & Field Jobs
- `GET/POST /api/v1/projects`, `GET/PATCH /api/v1/projects/:id`, `GET /api/v1/projects/:id/completion-report`, `POST /api/v1/projects/:id/documents`
- `GET /api/v1/sites`, `GET/PATCH /api/v1/sites/:id`, `POST /api/v1/projects/:projectId/sites`, `GET /api/v1/sites/:siteId/timeline`
- `GET /api/v1/amc`, `GET /api/v1/amc/expiring`, `POST /api/v1/amc`, `POST /api/v1/amc/:id/generate-job`
- `GET/POST /api/v1/jobs`, `GET /api/v1/jobs/:id`, `POST /api/v1/jobs/:id/{assign,reassign}`

## Finance, Inventory, HR & Reports
- `GET /api/v1/finance/{summary,gst-report,invoices,invoices/:id,invoices/:id/pdf,payments,expenses}`
- `POST /api/v1/finance/{invoices,invoices/:id/payments,expenses}`
- `GET/POST /api/v1/materials`, `GET /api/v1/materials/low-stock`, `POST /api/v1/materials/:id/restock`, `GET/POST /api/v1/material-requests`, `POST /api/v1/material-requests/:id/{approve,reject,dispatch,receive,usage}`, `GET /api/v1/inventory/transactions`
- `GET/POST /api/v1/employees`, `PATCH /api/v1/employees/:id/permissions`, `GET/POST /api/v1/employees/attendance`, `GET/POST /api/v1/employees/leaves`, `PATCH /api/v1/employees/leaves/:id/decision`, `GET /api/v1/{roles,permissions}`
- `GET /api/v1/dashboard/summary`, `GET /api/v1/reports/{sites,technicians,jobs,materials,amc-expiry,projects/:projectId/progress}`
- `GET /api/v1/audit-logs`, `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`

## Technician Mobile & Offline Sync (`VerifiedTechnicianGuard`)
- `GET /api/v1/mobile/{dashboard,jobs,jobs/:jobId}`, `POST /api/v1/mobile/jobs/:jobId/respond`
- `POST /api/v1/mobile/{progress,reports,gps/check-in,gps/check-out,gps/failure,uploads/media}`
- `POST /api/v1/sync/push` *(supports `JOB_RESPONSE`, `GPS_*`, `SITE_PROGRESS`, `SITE_REPORT`, `MATERIAL_*`)*, `GET /api/v1/sync/pull`
