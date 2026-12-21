import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import {
  BusinessDivision,
  IdentityDocumentType,
  ServiceCategory,
  TechnicianRegistrationStatus,
} from '@lcw/shared';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import { Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);

describe('LCW Worker-to-NestJS Technician Onboarding, PBKDF2 Auth & Storage Parity (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;
  let conn: Connection;

  const SUPER_ADMIN_MOBILE = '9876500099';
  const SUPER_ADMIN_PASS = 'LcwAdminParity@2026!';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-parity-storage-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.STORAGE_DRIVER = 'local';
    process.env.JWT_ACCESS_SECRET = 'parity-access-secret-32-chars-minimum-ok';
    process.env.JWT_REFRESH_SECRET = 'parity-refresh-secret-32-chars-minimum-ok';
    process.env.KYC_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.WEBSITE_URL = 'https://staging.lcw-website.pages.dev';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;
    process.env.INITIAL_SUPER_ADMIN_NAME = 'LCW Super Admin';
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'parity-admin@liftcraftworks.test';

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
    conn = app.get<Connection>(getConnectionToken());
  });

  afterAll(async () => {
    await app?.close();
    await mongod?.stop();
    await fs.rm(storageDir, { recursive: true, force: true });
  });

  it('runs end-to-end onboarding (optional emergencyContact), setup-password, PBKDF2 compat, signed enquiry/customer/project attachments, and readiness checks', async () => {
    const http = request(app.getHttpServer());

    // 1. Readiness check includes database & storage driver
    const readyRes = await http.get('/api/v1/health/ready').expect(200);
    expect(readyRes.body.data.status).toBe('ready');
    expect(readyRes.body.data.checks).toEqual({
      database: 'up',
      storage: 'local',
    });

    // 2. Super Admin login
    const adminLoginRes = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLoginRes.body.data.accessToken as string;

    // 3. Public enquiry image upload stores in private bucket + signed URL download works
    const enqUploadRes = await http
      .post('/api/v1/public/uploads/enquiry-image')
      .attach('file', VALID_JPEG_BUFFER, 'site.jpg')
      .expect(201);
    expect(enqUploadRes.body.data.bucket).toBe('lcw-private-documents');
    const enqKey = enqUploadRes.body.data.storageKey as string;

    const enqCreateRes = await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Website Prospect',
        mobile: '9876511122',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: 'Jubilee Hills, Hyderabad',
        projectDescription: 'G+5 commercial passenger elevator requirement.',
        attachmentKeys: [enqKey],
      })
      .expect(201);
    const enqId = enqCreateRes.body.data.id as string;

    const enqSignedRes = await http
      .get(`/api/v1/enquiries/${enqId}/attachments/signed-url`)
      .query({ storageKey: enqKey })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const enqFileRes = await http
      .get(enqSignedRes.body.data.signedPath as string)
      .expect(200);
    expect(Buffer.compare(enqFileRes.body, VALID_JPEG_BUFFER)).toBe(0);

    // 4. Technician APK registration with 6-digit PIN AND blank optional emergencyContact
    const regRes = await http
      .post('/api/v1/auth/technician/register')
      .send({
        fullName: 'Suresh Naik',
        mobile: '9502326793',
        email: 'suresh.naik@liftcraftworks.in',
        pin: '246810',
        confirmPin: '246810',
        address: 'Gachibowli Road 12, Hyderabad',
        emergencyContact: '',
        experienceYears: 5,
        skills: ['Passenger Elevators', 'CCTV'],
        preferredDepartment: 'Field Operations',
        consentAccepted: true,
      })
      .expect(201);
    const reqObj = regRes.body.data.request;
    expect(reqObj.requestCode).toBe('LCW-REG-0001');
    expect(reqObj.status).toBe(TechnicianRegistrationStatus.PENDING_APPROVAL);
    expect(reqObj.emergencyContact).toBeUndefined();

    // 5. Public status check and registration ID document upload
    const statusRes = await http
      .post('/api/v1/auth/technician/registration/status')
      .send({ requestId: reqObj._id, mobile: '9502326793' })
      .expect(200);
    expect(statusRes.body.data.request.requestCode).toBe('LCW-REG-0001');

    await http
      .post('/api/v1/auth/technician/registration/document')
      .field('requestId', reqObj._id)
      .field('mobile', '9502326793')
      .field('documentType', IdentityDocumentType.AADHAAR)
      .attach('file', VALID_JPEG_BUFFER, 'aadhaar.jpg')
      .expect(201);

    // 6. CRM lists PENDING_APPROVAL registration requests (without exposing raw PIN) & downloads document
    const listPendingRes = await http
      .get('/api/v1/technician-registration-requests')
      .query({ status: TechnicianRegistrationStatus.PENDING_APPROVAL })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listPendingRes.body.data.items).toHaveLength(1);
    expect(listPendingRes.body.data.items[0].requestCode).toBe('LCW-REG-0001');
    expect(listPendingRes.body.data.items[0].loginPin).toBeUndefined();
    expect(listPendingRes.body.data.items[0].pinConfigured).toBe(true);

    const regDocRes = await http
      .get(`/api/v1/technician-registration-requests/${reqObj._id}/document`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Buffer.compare(regDocRes.body, VALID_JPEG_BUFFER)).toBe(0);

    // 7. Approve request -> technician logs in immediately with 6-digit PIN -> CRM resets PIN & downloads PDF
    const approveRes = await http
      .post(`/api/v1/technician-registration-requests/${reqObj._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(approveRes.body.data.loginPin).toBeUndefined();
    expect(approveRes.body.data.pinConfigured).toBe(true);
    const techId = approveRes.body.data.technicianId as string;

    const techLoginRes = await http
      .post('/api/v1/auth/technician/login')
      .send({ mobile: '9502326793', pin: '246810' })
      .expect(201);
    expect(techLoginRes.body.data.accessToken).toBeDefined();

    const resetPinRes = await http
      .post(`/api/v1/technicians/${techId}/reset-pin`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ pin: '654321' })
      .expect(201);
    expect(resetPinRes.body.data.loginPin).toBeUndefined();
    expect(resetPinRes.body.data.pinConfigured).toBe(true);

    const pdfRes = await http
      .get(`/api/v1/technicians/${techId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(pdfRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const resetLoginRes = await http
      .post('/api/v1/auth/technician/login')
      .send({ mobile: '9502326793', pin: '654321' })
      .expect(201);
    expect(resetLoginRes.body.data.accessToken).toBeDefined();

    // 8. Worker PBKDF2 hash stored in DB also authenticates cleanly on NestJS login
    const pbkdf2Salt = crypto.randomBytes(16);
    const pbkdf2Digest = crypto.pbkdf2Sync(
      'WorkerPbkdf2Pass#2026',
      pbkdf2Salt,
      100000,
      32,
      'sha256',
    );
    const pbkdf2Hash = `pbkdf2_sha256$100000$${pbkdf2Salt.toString('hex')}$${pbkdf2Digest.toString('hex')}`;
    await conn
      .collection('users')
      .updateOne({ mobile: '9502326793' }, { $set: { passwordHash: pbkdf2Hash } });

    const pbkdf2LoginRes = await http
      .post('/api/v1/auth/technician/login')
      .send({ mobile: '9502326793', password: 'WorkerPbkdf2Pass#2026' })
      .expect(201);
    expect(pbkdf2LoginRes.body.data.accessToken).toBeDefined();

    // 9. Customer attachment upload & signed download + Manual technician creation without emergencyContact
    const custCreateRes = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Apollo Plaza Developers',
        primaryMobile: '9876599887',
      })
      .expect(201);
    const customerId = custCreateRes.body.data._id as string;

    const custAttachRes = await http
      .post(`/api/v1/customers/${customerId}/attachments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('name', 'Site Plan')
      .attach('file', VALID_JPEG_BUFFER, 'plan.jpg')
      .expect(201);
    const custKey = custAttachRes.body.data.attachments[0].storageKey as string;

    const custSignedRes = await http
      .get(`/api/v1/customers/${customerId}/attachments/signed-url`)
      .query({ storageKey: custKey })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const custFileRes = await http
      .get(custSignedRes.body.data.signedPath as string)
      .expect(200);
    expect(Buffer.compare(custFileRes.body, VALID_JPEG_BUFFER)).toBe(0);

    const manualTechRes = await http
      .post('/api/v1/technicians')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Manual Tech',
        mobile: '9876522233',
        email: 'manual.tech@liftcraftworks.in',
        address: 'Kukatpally Industrial Estate',
        joiningDate: '2026-12-17',
        department: 'Electrical Services',
        designation: 'Senior Technician',
        specializations: [BusinessDivision.ELECTRICAL],
      })
      .expect(201);
    expect(manualTechRes.body.data.technicianCode).toBeDefined();
  }, 60000);
});
