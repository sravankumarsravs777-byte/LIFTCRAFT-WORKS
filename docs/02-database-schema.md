# 02. Database Design (MongoDB + Android SQLite)

## 1. MongoDB Design Principles

1. **Primary Keys vs. Business Reference IDs:**
   - Every MongoDB document uses an immutable `_id` (`ObjectId`) as its real primary key and foreign-key reference.
   - Human-readable IDs (`LCW-CUS-0001`, `LCW-PRJ-0001`, `LCW-SITE-0001`, `LCW-JOB-0001`, `LCW-TECH-0001`, `LCW-MAT-0001`, `LCW-ENQ-0001`) are generated atomically via a dedicated `counters` collection (`findOneAndUpdate` with `$inc`) and indexed as `unique: true`.
2. **Non-Destructive History:**
   - Technician reassignments never overwrite existing `assignments` rows; old assignments are closed (`endedAt`, `reassignedBy`, `reassignmentReason`, `status = 'REASSIGNED'`) and a new assignment document is inserted.
3. **Transactions:**
   - MongoDB multi-document ACID transactions (requiring a MongoDB replica set / Atlas cluster) are used for:
     - Material approval / dispatch / receipt / usage -> updating `materials.currentStock` + inserting `inventoryTransactions` + updating `materialRequests`.
     - Technician reassignment -> closing prior assignment + creating new assignment + updating job/site active technician refs + writing `auditLogs`.
   - A standalone MongoDB server does not support these multi-document transactions. Local development must use a replica set (a single-node replica set is sufficient); configure `MONGODB_URI` with `replicaSet=rs0` and initialize the local set once with `mongosh` and `rs.initiate()`. MongoDB Atlas deployments already use replica sets; retain the Atlas-provided connection options. Verify the connection with `db.hello().setName` before testing transaction-backed workflows.
4. **Data Retention & Soft Deletes:**
   - Operational records use `isDeleted` / `archivedAt` flags rather than hard deletes; KYC `verificationDocuments` follow explicit retention/purge rules.

---

## 2. MongoDB Collections (Mongoose Schemas)

### 2.0 `counters` (Supporting Atomic ID Generation)
- `_id`: `string` (`"CUS"`, `"PRJ"`, `"SITE"`, `"JOB"`, `"TECH"`, `"MAT"`, `"ENQ"`)
- `seq`: `number` (incremented atomically, formatted with 4+ zero-padded digits, e.g., `LCW-CUS-0001`)

### 2.1 `users`
- `_id`: `ObjectId`
- `email`: `string` (optional for technicians; unique sparse index)
- `mobile`: `string` (required, unique index, E.164 / 10-digit normalized)
- `passwordHash`: `string` (Argon2id or bcrypt >=12 rounds)
- `userType`: `'CRM_STAFF' | 'TECHNICIAN'`
- `roleId`: `ObjectId` -> `roles`
- `department`: `string` (e.g., Elevators, CCTV, Electrical, Operations)
- `fullName`: `string`
- `status`: `'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION'`
- `lastLoginAt`: `Date`
- `refreshTokenHashes`: `[{ tokenHash: string, deviceId: string, expiresAt: Date }]`
- `timestamps`: `createdAt`, `updatedAt`
- **Indexes:** `{ mobile: 1 }` (unique), `{ email: 1 }` (unique, sparse), `{ userType: 1, status: 1 }`

### 2.2 `roles` & `permissions` (RBAC Support)
- `roles`: `_id`, `name` (`SUPER_ADMIN`, `ADMIN`, `EMPLOYEE`, `TECHNICIAN`), `description`, `permissionKeys: string[]`, `isSystem: boolean`
- `permissions`: `_id`, `key` (e.g., `enquiries.read`, `technicians.verify`, `materials.approve`, `audit.read`), `module`, `description`

### 2.3 `technicians`
- `_id`: `ObjectId`
- `technicianCode`: `string` (unique, e.g., `LCW-TECH-0001`)
- `userId`: `ObjectId` -> `users` (unique)
- `firstName`: `string` (required)
- `lastName`: `string` (required)
- `mobile`: `string` (required)
- `email`: `string` (optional)
- `specializations`: `('LIFTS_ELEVATORS' | 'CCTV_SECURITY' | 'ELECTRICAL')[]`
- `profilePhotoFileId`: `string` (object storage key)
- `verificationStatus`: `'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'RESUBMIT_REQUIRED'`
- `verificationRemarks`: `string`
- `verifiedBy`: `ObjectId` -> `users`
- `verifiedAt`: `Date`
- `consentAccepted`: `boolean` (required `true`)
- `consentAcceptedAt`: `Date`
- `consentVersion`: `string`
- `isActive`: `boolean` (default `false` until `VERIFIED`)
- **Indexes:** `{ technicianCode: 1 }` (unique), `{ userId: 1 }` (unique), `{ verificationStatus: 1, isActive: 1 }`

### 2.4 `verificationDocuments`
- `_id`: `ObjectId`
- `technicianId`: `ObjectId` -> `technicians` (indexed)
- `documentCategory`: `'IDENTITY_PROOF' | 'ADDRESS_PROOF'`
- `documentType`: `'AADHAAR' | 'PAN' | 'VOTER_ID' | 'DRIVING_LICENCE' | 'PASSPORT' | 'UTILITY_BILL' | 'BANK_STATEMENT' | 'RENT_AGREEMENT'`
- `documentContainsAddress`: `boolean`
- `maskedDocumentNumber`: `string` (e.g., `XXXX-XXXX-1234` — never store raw Aadhaar number in plain text)
- `encryptedMetadata`: `string` (AES-256-GCM envelope-encrypted metadata if needed)
- `storageBucket`: `string` (private bucket only)
- `storageKey`: `string` (never public URL)
- `mimeType`: `string`
- `sizeBytes`: `number`
- `sha256Checksum`: `string`
- `reviewStatus`: `'PENDING' | 'APPROVED' | 'REJECTED' | 'RESUBMIT_REQUIRED'`
- `reviewedBy`: `ObjectId` -> `users`
- `reviewedAt`: `Date`
- `rejectionReason`: `string`
- `retentionExpiresAt`: `Date` (TTL/scheduled purge policy after rejection or post-offboarding retention period)
- **Indexes:** `{ technicianId: 1, documentCategory: 1 }`, `{ retentionExpiresAt: 1 }`

### 2.5 `enquiries`
- `_id`: `ObjectId`
- `enquiryCode`: `string` (unique, e.g., `LCW-ENQ-0001`)
- `source`: `'WEBSITE' | 'MANUAL_CRM'`
- `customerName`: `string` (required)
- `mobile`: `string` (required)
- `email`: `string` (optional)
- `serviceCategory`: `'PASSENGER_ELEVATOR' | 'HOME_ELEVATOR' | 'HOSPITAL_ELEVATOR' | 'GOODS_ELEVATOR' | 'ELEVATOR_INSTALLATION' | 'ELEVATOR_MAINTENANCE' | 'CCTV_SECURITY' | 'ELECTRICAL_SERVICES'`
- `location`: `string` (required)
- `projectDescription`: `string` (required)
- `attachmentKeys`: `string[]` (validated uploaded images)
- `leadStatus`: `'NEW' | 'CONTACTED' | 'SITE_SURVEY' | 'QUOTED' | 'CONVERTED' | 'LOST'`
- `assignedTo`: `ObjectId` -> `users`
- `convertedCustomerId`: `ObjectId` -> `customers`
- `followUps`: `[{ note: string, nextFollowUpAt: Date, createdBy: ObjectId, createdAt: Date }]`
- `ipHash`: `string` (for spam rate tracking)
- **Indexes:** `{ enquiryCode: 1 }` (unique), `{ leadStatus: 1, createdAt: -1 }`, `{ mobile: 1 }`

### 2.6 `customers`
- `_id`: `ObjectId`
- `customerCode`: `string` (unique, e.g., `LCW-CUS-0001`)
- `name`: `string` (required)
- `companyName`: `string` (optional)
- `primaryMobile`: `string` (required)
- `alternateMobile`: `string`
- `email`: `string`
- `billingAddress`: `string`
- `gstNumber`: `string` (optional)
- `sourceEnquiryId`: `ObjectId` -> `enquiries`
- `createdBy`: `ObjectId` -> `users`
- **Indexes:** `{ customerCode: 1 }` (unique), `{ primaryMobile: 1 }`, `{ name: 'text', companyName: 'text' }`

### 2.7 `projects`
- `_id`: `ObjectId`
- `projectCode`: `string` (unique, e.g., `LCW-PRJ-0001`)
- `customerId`: `ObjectId` -> `customers` (required, indexed)
- `title`: `string` (required)
- `division`: `'LIFTS_ELEVATORS' | 'CCTV_SECURITY' | 'ELECTRICAL'`
- `status`: `'PLANNED' | 'IN_PROGRESS' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED'`
- `startDate`: `Date`
- `targetEndDate`: `Date`
- `documents`: `[{ name: string, storageKey: string, uploadedBy: ObjectId, uploadedAt: Date }]`
- `createdBy`: `ObjectId` -> `users`
- **Indexes:** `{ projectCode: 1 }` (unique), `{ customerId: 1, status: 1 }`

### 2.8 `sites`
- `_id`: `ObjectId`
- `siteCode`: `string` (unique, e.g., `LCW-SITE-0001`)
- `projectId`: `ObjectId` -> `projects` (required, indexed)
- `siteName`: `string` (required)
- `registeredAddress`: `string` (required — kept strictly separate from technician GPS captures)
- `registeredCoordinates`: `{ lat: number, lng: number }` (GeoJSON `Point` optional for map pin)
- `contactPersonName`: `string`
- `contactPersonMobile`: `string`
- `progressPercent`: `number` (0–100)
- `status`: `'NOT_STARTED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED'`
- **Indexes:** `{ siteCode: 1 }` (unique), `{ projectId: 1, status: 1 }`

### 2.9 `jobs`
- `_id`: `ObjectId`
- `jobCode`: `string` (unique, e.g., `LCW-JOB-0001`)
- `projectId`: `ObjectId` -> `projects` (required)
- `siteId`: `ObjectId` -> `sites` (required)
- `title`: `string` (required)
- `description`: `string`
- `division`: `'LIFTS_ELEVATORS' | 'CCTV_SECURITY' | 'ELECTRICAL'`
- `priority`: `'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'`
- `status`: `'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'PAUSED' | 'WAITING_MATERIAL' | 'COMPLETED' | 'FOLLOW_UP_REQUIRED' | 'CANCELLED'`
- `scheduledDate`: `Date`
- `checklistTemplate`: `[{ itemId: string, label: string, required: boolean }]`
- `activeTechnicianIds`: `ObjectId[]` -> `technicians` (denormalized cache of active `assignments` for fast query; updated inside assignment transactions)
- `createdBy`: `ObjectId` -> `users`
- **Indexes:** `{ jobCode: 1 }` (unique), `{ siteId: 1, status: 1 }`, `{ activeTechnicianIds: 1, status: 1 }`

### 2.10 `assignments`
- `_id`: `ObjectId`
- `jobId`: `ObjectId` -> `jobs` (required)
- `siteId`: `ObjectId` -> `sites` (required)
- `technicianId`: `ObjectId` -> `technicians` (required)
- `status`: `'ACTIVE' | 'COMPLETED' | 'REASSIGNED'`
- `assignedAt`: `Date` (required)
- `endedAt`: `Date` (null while active)
- `assignedBy`: `ObjectId` -> `users` (required)
- `reassignedBy`: `ObjectId` -> `users`
- `reassignmentReason`: `string`
- `replacedAssignmentId`: `ObjectId` -> `assignments` (links chain of custody)
- `workSummary`: `string`
- **Indexes:** `{ technicianId: 1, status: 1 }`, `{ jobId: 1, status: 1 }`, `{ siteId: 1, assignedAt: -1 }`

### 2.11 `siteProgress`
- `_id`: `ObjectId`
- `operationId`: `string` (unique sparse index — idempotency key from offline sync)
- `jobId`: `ObjectId` -> `jobs` (required)
- `siteId`: `ObjectId` -> `sites` (required)
- `technicianId`: `ObjectId` -> `technicians` (required)
- `progressStatus`: `'WORK_NOT_STARTED' | 'WORK_STARTED' | 'WORK_IN_PROGRESS' | 'WORK_PAUSED' | 'MATERIAL_REQUIRED' | 'MATERIAL_EXHAUSTED' | 'WAITING_FOR_MATERIAL' | 'WORK_COMPLETED' | 'FOLLOW_UP_REQUIRED'`
- `notes`: `string`
- `photoKeys`: `[{ storageKey: string, tag: 'SITE' | 'BEFORE' | 'AFTER' }]`
- `gpsSnapshot`: `{ lat: number, lng: number, accuracyMeters: number, capturedAt: Date }` (optional if GPS unavailable)
- `recordedAt`: `Date` (device timestamp when action occurred offline/online)
- `syncedAt`: `Date`
- **Indexes:** `{ operationId: 1 }` (unique, sparse), `{ siteId: 1, recordedAt: -1 }`, `{ jobId: 1, recordedAt: -1 }`

### 2.12 `siteReports`
- `_id`: `ObjectId`
- `operationId`: `string` (unique sparse index)
- `jobId`: `ObjectId` -> `jobs`
- `siteId`: `ObjectId` -> `sites`
- `technicianId`: `ObjectId` -> `technicians`
- `reportType`: `'PROGRESS_REPORT' | 'MAINTENANCE_CHECKLIST' | 'COMPLETION_REPORT' | 'ADDITIONAL_WORK_REQUEST'`
- `summary`: `string`
- `checklistResponses`: `[{ itemId: string, label: string, passed: boolean, remarks: string }]`
- `photoKeys`: `string[]`
- `submittedAt`: `Date`
- **Indexes:** `{ operationId: 1 }` (unique, sparse), `{ siteId: 1, submittedAt: -1 }`

### 2.13 `gpsCheckins`
- `_id`: `ObjectId`
- `operationId`: `string` (unique sparse index)
- `technicianId`: `ObjectId` -> `technicians` (required)
- `jobId`: `ObjectId` -> `jobs` (required)
- `siteId`: `ObjectId` -> `sites` (required)
- `eventType`: `'CHECK_IN' | 'CHECK_OUT' | 'GPS_FAILURE_REPORT'`
- `latitude`: `number` (nullable on failure report)
- `longitude`: `number` (nullable on failure report)
- `accuracyMeters`: `number`
- `failureReason`: `string` (e.g., `PERMISSION_DENIED`, `LOW_ACCURACY`, `GPS_DISABLED`)
- `capturedAt`: `Date` (required)
- **Indexes:** `{ operationId: 1 }` (unique, sparse), `{ siteId: 1, capturedAt: -1 }`, `{ technicianId: 1, capturedAt: -1 }`

### 2.14 `materials`
- `_id`: `ObjectId`
- `sku`: `string` (unique)
- `name`: `string` (required)
- `category`: `string`
- `unit`: `string` (e.g., `pcs`, `meters`, `boxes`, `kg`)
- `currentStock`: `number` (min `0`)
- `reorderLevel`: `number`
- **Indexes:** `{ sku: 1 }` (unique), `{ name: 'text' }`

### 2.15 `materialRequests`
- `_id`: `ObjectId`
- `requestCode`: `string` (unique, e.g., `LCW-MAT-0001`)
- `operationId`: `string` (unique sparse index)
- `projectId`: `ObjectId` -> `projects`
- `siteId`: `ObjectId` -> `sites`
- `jobId`: `ObjectId` -> `jobs`
- `requestedByTechnicianId`: `ObjectId` -> `technicians`
- `stockStatusReported`: `'AVAILABLE' | 'LOW' | 'EXHAUSTED' | 'REQUIRED' | 'ADDITIONAL_NEEDED'`
- `materialId`: `ObjectId` -> `materials` (optional if custom item requested)
- `materialName`: `string` (required)
- `unit`: `string` (required)
- `requestedQty`: `number` (required)
- `approvedQty`: `number` (default `0`)
- `dispatchedQty`: `number` (default `0`)
- `receivedQty`: `number` (default `0`)
- `usedQty`: `number` (default `0`)
- `remainingQty`: `number` (`receivedQty - usedQty`)
- `description`: `string`
- `photoKey`: `string`
- `workflowStatus`: `'REQUESTED' | 'APPROVED' | 'REJECTED' | 'DISPATCHED' | 'RECEIVED' | 'PARTIALLY_USED' | 'CLOSED'`
- `reviewedBy`: `ObjectId` -> `users`
- `dispatchedBy`: `ObjectId` -> `users`
- `dispatchedAt`: `Date`
- `receivedAt`: `Date`
- **Indexes:** `{ requestCode: 1 }` (unique), `{ operationId: 1 }` (unique, sparse), `{ siteId: 1, workflowStatus: 1 }`

### 2.16 `inventoryTransactions`
- `_id`: `ObjectId`
- `materialId`: `ObjectId` -> `materials` (required)
- `materialRequestId`: `ObjectId` -> `materialRequests`
- `projectId`: `ObjectId` -> `projects`
- `siteId`: `ObjectId` -> `sites`
- `transactionType`: `'RESTOCK' | 'DISPATCH' | 'RECEIPT' | 'USAGE' | 'RETURN' | 'ADJUSTMENT'`
- `quantityDelta`: `number` (positive or negative)
- `balanceAfter`: `number`
- `performedBy`: `ObjectId` -> `users`
- `remarks`: `string`
- `createdAt`: `Date`
- **Indexes:** `{ materialId: 1, createdAt: -1 }`, `{ projectId: 1, siteId: 1, createdAt: -1 }`

### 2.17 `notifications`
- `_id`: `ObjectId`
- `recipientUserId`: `ObjectId` -> `users` (required)
- `type`: `'NEW_ENQUIRY' | 'NEW_TECHNICIAN_REGISTRATION' | 'JOB_ASSIGNED' | 'MATERIAL_REQUEST' | 'SITE_PROGRESS_UPDATE' | 'JOB_COMPLETED' | 'VERIFICATION_STATUS'`
- `title`: `string`
- `message`: `string`
- `entityType`: `string`
- `entityId`: `ObjectId`
- `isRead`: `boolean` (default `false`)
- `createdAt`: `Date`
- **Indexes:** `{ recipientUserId: 1, isRead: 1, createdAt: -1 }`

### 2.18 `auditLogs`
- `_id`: `ObjectId`
- `actorUserId`: `ObjectId` -> `users`
- `actorRole`: `string`
- `action`: `string` (e.g., `TECHNICIAN_VERIFIED`, `KYC_DOCUMENT_VIEWED`, `JOB_REASSIGNED`, `MATERIAL_DISPATCHED`)
- `entityType`: `string`
- `entityId`: `string`
- `beforeState`: `Mixed` (sanitized; never log passwords or raw KYC numbers)
- `afterState`: `Mixed`
- `ipAddress`: `string`
- `userAgent`: `string`
- `createdAt`: `Date`
- **Indexes:** `{ entityType: 1, entityId: 1, createdAt: -1 }`, `{ actorUserId: 1, createdAt: -1 }`

---

## 3. Android SQLite Offline Database Schema

The React Native CLI app maintains an encrypted/app-private SQLite database with two layers:
1. **Cached Server Mirror Tables** (read-only cache refreshed on sync pull):
   - `cached_session` (`user_id`, `technician_id`, `technician_code`, `verification_status`, `encrypted_refresh_token`, `expires_at`, `pin_hash` / keystore flag)
   - `cached_jobs` (`id`, `job_code`, `site_id`, `project_id`, `title`, `priority`, `status`, `checklist_json`, `updated_at`)
   - `cached_sites` (`id`, `site_code`, `project_code`, `site_name`, `registered_address`, `lat`, `lng`, `contact_name`, `contact_mobile`)
   - `cached_material_requests` (`id`, `request_code`, `job_id`, `site_id`, `material_name`, `workflow_status`, `dispatched_qty`, `received_qty`, `used_qty`)
2. **Offline Outbox & Media Queue Tables** (never deleted until server ACK):
   - `sync_operations` (`operation_id` UUID PK, `entity_type`, `payload_json`, `depends_on_operation_id`, `sync_status` [`PENDING` | `UPLOADING` | `SYNCED` | `FAILED` | `RETRY_REQUIRED`], `retry_count`, `last_error`, `created_at`, `synced_at`)
   - `sync_media_queue` (`media_id` UUID PK, `operation_id` FK, `local_file_path`, `mime_type`, `file_size`, `remote_storage_key`, `sync_status`, `retry_count`, `last_error`)
