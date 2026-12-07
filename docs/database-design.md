# Database Design (MongoDB / Mongoose & Android SQLite)

Central database: **MongoDB** (single source of truth accessed solely by `backend/api` via Mongoose 8 with atomic `Counter` sequences and ACID `TransactionService`). Reference [02-database-schema.md](./02-database-schema.md) for initial baseline indexes.

## 1. Atomic Business Reference Counters (`counters` collection)

Formatted via `@lcw/shared` `formatLcwCode(prefix, seq)`:
- `LCW-CUS-0001` — Customers (`customers`)
- `LCW-ENQ-0001` — Leads & Enquiries (`enquiries`)
- `LCW-QUO-0001` — Commercial Quotations (`quotations`)
- `LCW-PRJ-0001` — Projects (`projects`)
- `LCW-SITE-0001` — Sites (`sites`)
- `LCW-JOB-0001` — Jobs (`jobs`)
- `LCW-AMC-0001` — AMC Contracts (`amcContracts`)
- `LCW-TECH-0001` — Field Technicians (`technicians`)
- `LCW-EMP-0001` — CRM Employees (`users.employeeCode`)
- `LCW-MAT-0001` — Material Requests (`materialRequests`)
- `LCW-INV-0001` — Tax Invoices (`invoices`)
- `LCW-PAY-0001` — Payment Receipts (`payments`)

## 2. Core & Extended Collections

| Collection | Key Fields & Relationships | Notes |
| :--- | :--- | :--- |
| `users`, `roles`, `permissions` | `userType` (`CRM_STAFF`/`TECHNICIAN`), `employeeCode`, `mfaEnabled`, `mfaSecretEncrypted`, `mfaRecoveryCodeHashes`, `refreshTokenHashes` | Passwords hashed with `bcryptjs` (cost 12); TOTP secrets encrypted with AES-256-GCM. |
| `attendanceRecords`, `leaveRequests` | `(userId, date)` unique index, `AttendanceStatus`, `LeaveStatus`, `reviewedBy` | Daily attendance and leave workflow for CRM staff. |
| `customers` | `customerCode`, `locations[]` (multi-location addresses/contacts), `gstNumber`, `sourceEnquiryId` | Aggregated 360° view links Projects, Quotations, Invoices, Payments, and Jobs. |
| `enquiries` | `enquiryCode`, `source` (`WEBSITE`, `MANUAL_CRM`, `PHONE`, `WHATSAPP`), `assignedTo`, `followUps[]`, `leadStatus` | Follow-up reminder dates indexed for due lead queries. |
| `quotations` | `quotationCode`, `version`, `customerId`, `enquiryId`, `projectId`, `items[]`, category subtotals, GST, `history[]` | Revision history preserved; `APPROVED` quotes convert cleanly to `Project`. |
| `projects` & `sites` | `budget`, `projectManagerId`, `milestones[]`, `completionSummary`, `completedAt`, GPS `registeredCoordinates` | Progress rollup from sites & milestone completion tracking. |
| `amcContracts` | `contractCode`, `customerId`, `projectId`, `siteId`, `frequency`, `endDate`, `nextServiceDate`, `status` | Expiry queries and preventive `AMC_PREVENTIVE` job generation. |
| `jobs` & `assignments` | `jobType`, `amcContractId`, `activeTechnicianIds[]`, `responseStatus` (`PENDING`/`ACCEPTED`/`REJECTED`), `rejectionReason` | Non-destructive reassignment & decline history preserved. |
| `siteProgress` & `siteReports` | `operationId` idempotency key, `photoKeys[]`, `checklistResponses[]`, `customerSignOffName`, `customerSignedAt` | Supports offline sync replay and `COMPLETION_REPORT` closure. |
| `materials`, `materialRequests`, `inventoryTransactions` | `sku`, `currentStock`, `reorderLevel`, ledger `RESTOCK`/`DISPATCH`/`RECEIPT`/`USAGE` | Stock decrements & low-stock alerts run atomically inside transactions. |
| `invoices`, `payments`, `expenses` | `invoiceCode`, `quotationId`, `grandTotal`, `paidAmount`, `balanceDue`, `paymentCode`, `method`, `category` | Overpayment guarded server-side; invoice status auto-transitions `PARTIALLY_PAID` -> `PAID`. |
| `auditLogs`, `notifications`, `gpsCheckins`, `verificationDocuments` | Immutable security & compliance logs; encrypted KYC blobs | Aadhaar/PAN/address proof encrypted at rest (`AES-256-GCM`). |
