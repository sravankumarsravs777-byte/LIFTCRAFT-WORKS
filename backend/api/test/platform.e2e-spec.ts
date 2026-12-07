import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BusinessDivision,
  IdentityDocumentType,
  AddressDocumentType,
  ProgressStatus,
  ServiceCategory,
  VerificationStatus,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Minimal valid 1x1 JPEG header + payload for magic-byte upload validation
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);

// Minimal valid PNG header
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

describe('LIFTCRAFT WORKS Central API (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500001';
  const SUPER_ADMIN_PASS = 'LcwAdmin@2026!';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-storage-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars-minimum-ok';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars-minimum-ok';
    process.env.KYC_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;
    process.env.INITIAL_SUPER_ADMIN_NAME = 'LCW Super Admin';

    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'platform-admin@liftcraftworks.test';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
    if (storageDir) {
      await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('executes full end-to-end platform workflows with RBAC, KYC security, reassignment history, inventory, and idempotent offline sync', async () => {
    const http = request(app.getHttpServer());

    // 1. Health check
    const healthRes = await http.get('/api/v1/health').expect(200);
    expect(healthRes.body.data.shortName).toBe('LCW');

    // 2. Super Admin Login & Refresh Token Rotation
    const adminLoginRes = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLoginRes.body.data.accessToken as string;
    const adminRefresh = adminLoginRes.body.data.refreshToken as string;

    const refreshRes = await http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: adminRefresh })
      .expect(201);
    expect(refreshRes.body.data.accessToken).toBeDefined();

    // Old refresh token must be revoked after rotation
    await http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: adminRefresh })
      .expect(401);

    // 3. Public Website Upload & Enquiry -> CRM Notification -> Customer -> Project -> Site -> Job
    await http
      .post('/api/v1/public/uploads/enquiry-image')
      .attach('file', Buffer.from('not-an-image'), 'fake.jpg')
      .expect(400);

    const imgUpload = await http
      .post('/api/v1/public/uploads/enquiry-image')
      .attach('file', VALID_JPEG_BUFFER, 'shaft.jpg')
      .expect(201);
    const enquiryImgKey = imgUpload.body.data.storageKey as string;

    // Honeypot spam rejection
    await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Bot User',
        mobile: '9876543210',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: 'Hyderabad',
        projectDescription: 'Bot spam message test description',
        websiteHoneypot: 'http://spam.example',
      })
      .expect(400);

    const enqRes = await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Apex Towers',
        mobile: '+91 98765 43210',
        email: 'procurement@apextowers.in',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: 'Banjara Hills, Hyderabad',
        projectDescription: 'Install 2 passenger lifts (13-passenger capacity, G+7)',
        attachmentKeys: [enquiryImgKey],
      })
      .expect(201);
    expect(enqRes.body.data.enquiryCode).toBe('LCW-ENQ-0001');

    // Convert enquiry -> Customer LCW-CUS-0001
    const convertRes = await http
      .post(`/api/v1/enquiries/${enqRes.body.data.id}/convert`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    const customerId = convertRes.body.data.customer._id as string;
    expect(convertRes.body.data.customer.customerCode).toBe('LCW-CUS-0001');

    // Create Project LCW-PRJ-0001
    const projectRes = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        title: 'Apex Towers Passenger Lifts',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const projectId = projectRes.body.data._id as string;
    expect(projectRes.body.data.projectCode).toBe('LCW-PRJ-0001');

    // Create Site LCW-SITE-0001
    const siteRes = await http
      .post(`/api/v1/projects/${projectId}/sites`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        siteName: 'Tower A',
        registeredAddress: 'Plot 14, Road No 12, Banjara Hills, Hyderabad',
        registeredCoordinates: { lat: 17.4126, lng: 78.4398 },
        contactPersonName: 'Ramesh Site Manager',
        contactPersonMobile: '9876500011',
      })
      .expect(201);
    const siteId = siteRes.body.data._id as string;
    expect(siteRes.body.data.siteCode).toBe('LCW-SITE-0001');

    // Create Job LCW-JOB-0001
    const jobRes = await http
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        siteId,
        title: 'Guide Rail & Machine Room Installation',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const jobId = jobRes.body.data._id as string;
    expect(jobRes.body.data.jobCode).toBe('LCW-JOB-0001');

    // 4. Technician 1 Registration, KYC Upload, Encrypted Access Audit & Approval Gate
    const tech1Reg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Kiran',
        lastName: 'Rao',
        mobile: '9988776655',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const tech1Id = tech1Reg.body.data.technician.id as string;
    const tech1Token = tech1Reg.body.data.accessToken as string;
    expect(tech1Reg.body.data.technician.technicianCode).toBe('LCW-TECH-0001');

    // Technician cannot log into CRM
    await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9988776655', password: 'TechPass@2026!' })
      .expect(403);

    // Unapproved technician cannot access mobile jobs
    await http
      .get('/api/v1/mobile/jobs')
      .set('Authorization', `Bearer ${tech1Token}`)
      .expect(403);

    // Unapproved technician cannot be assigned to a job
    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ technicianIds: [tech1Id] })
      .expect(400);

    // Upload Profile Photo + PAN Identity Proof (does NOT contain address)
    await http
      .post('/api/v1/verification/profile-photo')
      .set('Authorization', `Bearer ${tech1Token}`)
      .attach('file', VALID_PNG_BUFFER, 'profile.png')
      .expect(201);

    const panRes = await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${tech1Token}`)
      .field('documentCategory', 'IDENTITY_PROOF')
      .field('documentType', IdentityDocumentType.PAN)
      .field('documentNumber', 'ABCDE1234F')
      .attach('file', VALID_JPEG_BUFFER, 'pan.jpg')
      .expect(201);
    expect(panRes.body.data.documentContainsAddress).toBe(false);
    expect(panRes.body.data.maskedDocumentNumber).toBe('XXXXXX234F');
    const panDocId = panRes.body.data.id as string;

    // Admin CANNOT verify without separate Address Proof when PAN is used
    await http
      .post(`/api/v1/verification/${tech1Id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: VerificationStatus.VERIFIED })
      .expect(400);

    // Upload separate Address Proof
    await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${tech1Token}`)
      .field('documentCategory', 'ADDRESS_PROOF')
      .field('documentType', AddressDocumentType.UTILITY_BILL)
      .attach('file', VALID_JPEG_BUFFER, 'bill.jpg')
      .expect(201);

    // Admin views encrypted KYC doc via signed URL (creates audit log)
    const signedUrlRes = await http
      .get(`/api/v1/verification/documents/${panDocId}/signed-url`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const signedPath = signedUrlRes.body.data.signedPath as string;

    // Downloaded bytes match original unencrypted JPEG bytes
    const downloadedDoc = await http.get(signedPath).expect(200);
    expect(Buffer.compare(downloadedDoc.body, VALID_JPEG_BUFFER)).toBe(0);

    // Admin approves Tech 1
    const approveTech1 = await http
      .post(`/api/v1/verification/${tech1Id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: VerificationStatus.VERIFIED, remarks: 'KYC verified' })
      .expect(201);
    expect(approveTech1.body.data.isActive).toBe(true);

    // Verified technician still blocked from CRM admin endpoints
    await http
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${tech1Token}`)
      .expect(403);

    // 5. Assign Tech 1 -> Idempotent Offline Sync -> Reassign to Tech 2 (Preserving History)
    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ technicianIds: [tech1Id] })
      .expect(201);

    const opGps = 'op-gps-001';
    const opProg = 'op-prog-001';
    const syncPushPayload = {
      operations: [
        {
          operationId: opGps,
          entityType: 'GPS_CHECKIN',
          deviceTimestamp: '2026-12-04T06:00:00.000Z',
          payload: { jobId, latitude: 17.4128, longitude: 78.4399, accuracyMeters: 8 },
        },
        {
          operationId: opProg,
          entityType: 'SITE_PROGRESS',
          deviceTimestamp: '2026-12-04T06:05:00.000Z',
          payload: {
            jobId,
            progressStatus: ProgressStatus.WORK_STARTED,
            notes: 'Started shaft plumb marking',
          },
        },
      ],
    };

    const sync1 = await http
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${tech1Token}`)
      .send(syncPushPayload)
      .expect(201);
    expect(sync1.body.data.results[0].status).toBe('SYNCED');
    expect(sync1.body.data.results[1].status).toBe('SYNCED');

    // Retry same operationIds -> idempotent (returns same serverIds)
    const syncRetry = await http
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${tech1Token}`)
      .send(syncPushPayload)
      .expect(201);
    expect(syncRetry.body.data.results[0].serverId).toBe(
      sync1.body.data.results[0].serverId,
    );

    // Register & verify Tech 2
    const tech2Reg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Arjun',
        lastName: 'Nair',
        mobile: '9988776644',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const tech2Id = tech2Reg.body.data.technician.id as string;
    const tech2Token = tech2Reg.body.data.accessToken as string;

    await http
      .post('/api/v1/verification/profile-photo')
      .set('Authorization', `Bearer ${tech2Token}`)
      .attach('file', VALID_PNG_BUFFER, 'p2.png')
      .expect(201);
    await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${tech2Token}`)
      .field('documentCategory', 'IDENTITY_PROOF')
      .field('documentType', IdentityDocumentType.DRIVING_LICENCE)
      .field('documentContainsAddress', 'true')
      .attach('file', VALID_JPEG_BUFFER, 'dl.jpg')
      .expect(201);
    await http
      .post(`/api/v1/verification/${tech2Id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: VerificationStatus.VERIFIED })
      .expect(201);

    // Reassign job from Tech 1 to Tech 2
    await http
      .post(`/api/v1/jobs/${jobId}/reassign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        previousTechnicianId: tech1Id,
        newTechnicianId: tech2Id,
        reason: 'Tech 1 shifted to urgent hospital breakdown',
        workSummary: 'Shaft plumb marking completed',
      })
      .expect(201);

    const assignmentsHistory = await http
      .get(`/api/v1/jobs/${jobId}/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(assignmentsHistory.body.data.length).toBe(2);

    // Offline push by Tech 1 after reassignment -> flagged CONFLICT & preserved in audit logs
    const conflictPush = await http
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${tech1Token}`)
      .send({
        operations: [
          {
            operationId: 'op-late-offline-001',
            entityType: 'SITE_PROGRESS',
            deviceTimestamp: '2026-12-04T07:00:00.000Z',
            payload: {
              jobId,
              progressStatus: ProgressStatus.WORK_PAUSED,
              notes: 'Captured offline before knowing reassignment',
            },
          },
        ],
      })
      .expect(201);
    expect(conflictPush.body.data.results[0].status).toBe('CONFLICT');

    // 6. Material Request -> Admin Approve -> Dispatch -> Technician Receipt & Usage
    const catalogMat = await http
      .post('/api/v1/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: 'RAIL-T89-5M',
        name: 'T89 Elevator Guide Rail 5m',
        unit: 'pcs',
        initialStock: 50,
      })
      .expect(201);
    const materialId = catalogMat.body.data._id as string;

    const matReqRes = await http
      .post('/api/v1/material-requests')
      .set('Authorization', `Bearer ${tech2Token}`)
      .send({
        jobId,
        materialId,
        materialName: 'T89 Elevator Guide Rail 5m',
        unit: 'pcs',
        requestedQty: 10,
      })
      .expect(201);
    const matReqId = matReqRes.body.data._id as string;
    expect(matReqRes.body.data.requestCode).toBe('LCW-MAT-0001');

    await http
      .post(`/api/v1/material-requests/${matReqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvedQty: 10 })
      .expect(201);

    await http
      .post(`/api/v1/material-requests/${matReqId}/dispatch`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dispatchedQty: 10, materialId })
      .expect(201);

    await http
      .post(`/api/v1/material-requests/${matReqId}/receive`)
      .set('Authorization', `Bearer ${tech2Token}`)
      .send({ receivedQty: 10 })
      .expect(201);

    const usageRes = await http
      .post(`/api/v1/material-requests/${matReqId}/usage`)
      .set('Authorization', `Bearer ${tech2Token}`)
      .send({ usedQty: 4 })
      .expect(201);
    expect(usageRes.body.data.remainingQty).toBe(6);

    // 7. Dashboard KPIs & Audit Logs verification
    const dashRes = await http
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dashRes.body.data.totalCustomers).toBe(1);
    expect(dashRes.body.data.totalEnquiries).toBe(1);
    expect(dashRes.body.data.totalProjects).toBe(1);
    expect(dashRes.body.data.totalSites).toBe(1);
    expect(dashRes.body.data.activeTechnicians).toBe(2);

    const auditRes = await http
      .get('/api/v1/audit-logs?action=KYC_DOCUMENT_ACCESSED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.items.length).toBeGreaterThanOrEqual(1);
  }, 60000);
});
