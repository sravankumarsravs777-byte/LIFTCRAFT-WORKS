import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AddressDocumentType,
  BusinessDivision,
  IdentityDocumentType,
  JobStatus,
  VerificationStatus,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);

describe('Phase 6 Android Technician Parity (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500066';
  const SUPER_ADMIN_PASS = 'LcwPhase6Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase6-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase6-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase6-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase6 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase6-admin@liftcraftworks.test';
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;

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

  it('supports technician assignment decline/accept and customer sign-off completion reports via API & offline sync', async () => {
    const http = request(app.getHttpServer());

    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    // 1. Register & Verify Technician
    const techReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Kiran',
        lastName: 'Rao',
        mobile: '9876543999',
        password: 'TechPassword!2026',
        specializations: [BusinessDivision.LIFTS_ELEVATORS],
        consentAccepted: true,
      })
      .expect(201);
    const techToken = techReg.body.data.accessToken as string;
    const technicianId = techReg.body.data.technician.id as string;

    await http
      .post('/api/v1/verification/profile-photo')
      .set('Authorization', `Bearer ${techToken}`)
      .attach('file', VALID_JPEG_BUFFER, 'profile.jpg')
      .expect(201);

    await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${techToken}`)
      .field('documentCategory', 'IDENTITY_PROOF')
      .field('documentType', IdentityDocumentType.PAN)
      .field('documentNumber', 'ABCDE1234F')
      .attach('file', VALID_JPEG_BUFFER, 'pan.jpg')
      .expect(201);

    await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${techToken}`)
      .field('documentCategory', 'ADDRESS_PROOF')
      .field('documentType', AddressDocumentType.UTILITY_BILL)
      .attach('file', VALID_JPEG_BUFFER, 'bill.jpg')
      .expect(201);

    await http
      .post(`/api/v1/verification/${technicianId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: VerificationStatus.VERIFIED })
      .expect(201);

    // 2. Customer -> Project -> Site -> Job -> Assign Technician
    const custRes = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Prism Mall', primaryMobile: '9876543222' })
      .expect(201);
    const projRes = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId: custRes.body.data._id,
        title: 'Escalator Drive Service',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const siteRes = await http
      .post(`/api/v1/projects/${projRes.body.data._id}/sites`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        siteName: 'North Atrium',
        registeredAddress: 'Gachibowli, Hyderabad',
      })
      .expect(201);
    const jobRes = await http
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        siteId: siteRes.body.data._id,
        title: 'VVVF Brake Calibration',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const jobId = jobRes.body.data._id as string;

    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ technicianIds: [technicianId] })
      .expect(201);

    // 3. Technician declines job -> removed from activeTechnicianIds, admin notified
    const declineRes = await http
      .post(`/api/v1/mobile/jobs/${jobId}/respond`)
      .set('Authorization', `Bearer ${techToken}`)
      .send({ decision: 'REJECT', reason: 'On another breakdown site' })
      .expect(201);
    expect(declineRes.body.data.decision).toBe('REJECTED');
    expect(declineRes.body.data.job.activeTechnicianIds).toHaveLength(0);

    // 4. Re-assign -> Accept via offline sync & Submit Completion Report with customer sign-off
    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ technicianIds: [technicianId] })
      .expect(201);

    const syncRes = await http
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${techToken}`)
      .send({
        operations: [
          {
            operationId: 'resp-op-001',
            entityType: 'JOB_RESPONSE',
            deviceTimestamp: new Date().toISOString(),
            payload: { jobId, decision: 'ACCEPT' },
          },
          {
            operationId: 'rep-op-001',
            entityType: 'SITE_REPORT',
            deviceTimestamp: new Date().toISOString(),
            payload: {
              jobId,
              reportType: 'COMPLETION_REPORT',
              summary: 'Calibrated brake gaps and verified safety trip',
              customerSignOffName: 'Suresh Facility Manager',
              customerSignOffMobile: '9849012345',
              customerSignatureNote: 'Tested and handed over',
            },
          },
        ],
      })
      .expect(201);

    expect(syncRes.body.data.results[0].status).toBe('SYNCED');
    expect(syncRes.body.data.results[1].status).toBe('SYNCED');

    const jobAfter = await http
      .get(`/api/v1/jobs/${jobId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(jobAfter.body.data.status).toBe(JobStatus.COMPLETED);

    const reportsRes = await http
      .get(`/api/v1/reports/sites?siteId=${siteRes.body.data._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(reportsRes.body.data[0].customerSignOffName).toBe(
      'Suresh Facility Manager',
    );
    expect(reportsRes.body.data[0].customerSignedAt).toBeDefined();
  }, 60000);
});
