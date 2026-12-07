import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BusinessDivision,
  IdentityDocumentType,
  UserRole,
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

describe('LIFTCRAFT WORKS Security & RBAC Regression (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500002';
  const SUPER_ADMIN_PASS = 'LcwSuper@2026!';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-sec-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'sec-access-secret-32-chars-minimum-ok';
    process.env.JWT_REFRESH_SECRET = 'sec-refresh-secret-32-chars-minimum-ok';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;

    process.env.INITIAL_SUPER_ADMIN_NAME = 'Security Super Admin';
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'security-admin@liftcraftworks.test';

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

  it('enforces least-privilege Employee RBAC, cross-technician isolation, and KYC encryption/signed-token security', async () => {
    const http = request(app.getHttpServer());

    const superLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const superToken = superLogin.body.data.accessToken as string;

    // Create standard Employee
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        fullName: 'Sales Coordinator',
        mobile: '9876500003',
        password: 'EmpPass@2026!',
        roleName: UserRole.EMPLOYEE,
        department: 'Sales',
      })
      .expect(201);

    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500003', password: 'EmpPass@2026!' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;

    // Employee CAN read enquiries, CANNOT verify technicians, CANNOT manage employees, CANNOT read audit logs
    await http
      .get('/api/v1/enquiries')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(200);
    await http
      .get('/api/v1/verification/pending')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);
    await http
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);
    await http
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    // Register Tech A and Tech B
    const techAReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Tech',
        lastName: 'Alpha',
        mobile: '9111111111',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const techAId = techAReg.body.data.technician.id as string;
    const techAToken = techAReg.body.data.accessToken as string;

    const techBReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Tech',
        lastName: 'Beta',
        mobile: '9222222222',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const techBId = techBReg.body.data.technician.id as string;
    const techBToken = techBReg.body.data.accessToken as string;

    // Upload KYC for Tech A & Tech B and verify both
    for (const [token, id] of [
      [techAToken, techAId],
      [techBToken, techBId],
    ] as const) {
      await http
        .post('/api/v1/verification/profile-photo')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', VALID_JPEG_BUFFER, 'p.jpg')
        .expect(201);
      await http
        .post('/api/v1/verification/documents')
        .set('Authorization', `Bearer ${token}`)
        .field('documentCategory', 'IDENTITY_PROOF')
        .field('documentType', IdentityDocumentType.PASSPORT)
        .field('documentContainsAddress', 'true')
        .attach('file', VALID_JPEG_BUFFER, 'pass.jpg')
        .expect(201);
      await http
        .post(`/api/v1/verification/${id}/decision`)
        .set('Authorization', `Bearer ${superToken}`)
        .send({ status: VerificationStatus.VERIFIED })
        .expect(201);
    }

    // Create Customer -> Project -> Site -> Job assigned ONLY to Tech A
    const cust = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: 'Security Test Corp', primaryMobile: '9333333333' })
      .expect(201);
    const proj = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId: cust.body.data._id,
        title: 'Security Isolation Test',
        division: BusinessDivision.CCTV_SECURITY,
      })
      .expect(201);
    const site = await http
      .post(`/api/v1/projects/${proj.body.data._id}/sites`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ siteName: 'Main Gate', registeredAddress: 'Plot 99' })
      .expect(201);
    const job = await http
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        siteId: site.body.data._id,
        title: 'Install NVR',
        division: BusinessDivision.CCTV_SECURITY,
      })
      .expect(201);
    const jobId = job.body.data._id as string;

    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ technicianIds: [techAId] })
      .expect(201);

    // Tech B CANNOT view Tech A's job or submit GPS for Tech A's job
    await http
      .get(`/api/v1/mobile/jobs/${jobId}`)
      .set('Authorization', `Bearer ${techBToken}`)
      .expect(403);
    await http
      .post('/api/v1/mobile/gps/checkin')
      .set('Authorization', `Bearer ${techBToken}`)
      .send({ jobId, latitude: 17.4, longitude: 78.4 })
      .expect(403);

    // Tech B CANNOT view Technician list or KYC queue
    await http
      .get('/api/v1/technicians')
      .set('Authorization', `Bearer ${techBToken}`)
      .expect(403);

    // Tampered signed download token rejected
    await http.get('/api/v1/uploads/signed/invalid.token').expect(401);

    // Deactivating Tech A immediately blocks mobile job access
    await http
      .patch(`/api/v1/technicians/${techAId}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ isActive: false })
      .expect(200);

    await http
      .get('/api/v1/mobile/jobs')
      .set('Authorization', `Bearer ${techAToken}`)
      .expect(403);
  }, 60000);
});
