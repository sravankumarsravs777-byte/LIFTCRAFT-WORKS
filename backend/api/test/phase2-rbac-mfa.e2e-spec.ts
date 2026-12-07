import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EnquirySource,
  ServiceCategory,
  UserRole,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { generateTotpCode } from '../src/auth/totp';

describe('Phase 2 RBAC, Lead Assignment & TOTP MFA (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500099';
  const SUPER_ADMIN_PASS = 'LcwPhase2Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase2-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase2-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase2-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase2 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase2-admin@liftcraftworks.test';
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

  it('supports MANAGER RBAC permissions, WhatsApp/Phone lead creation & assignment, and optional TOTP MFA with recovery codes', async () => {
    const http = request(app.getHttpServer());

    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    // 1. Create MANAGER user and verify scoped RBAC permissions
    const mgrMobile = '9876500101';
    const mgrPass = 'ManagerPass!2026';
    const createMgrRes = await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Lift Operations Manager',
        mobile: mgrMobile,
        email: 'manager@liftcraftworks.test',
        password: mgrPass,
        roleName: UserRole.MANAGER,
        department: 'Lifts & Elevators',
      })
      .expect(201);
    const mgrId = createMgrRes.body.data._id as string;
    expect(createMgrRes.body.data.roleId.name).toBe(UserRole.MANAGER);

    const mgrLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: mgrMobile, password: mgrPass })
      .expect(201);
    const mgrToken = mgrLogin.body.data.accessToken as string;
    expect(mgrLogin.body.data.user.role).toBe(UserRole.MANAGER);

    // MANAGER can read employees and write enquiries, but cannot manage employees or view audit logs
    await http
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    await http
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        fullName: 'Blocked Employee',
        mobile: '9876500109',
        password: 'Password123!',
        roleName: UserRole.EMPLOYEE,
        department: 'Sales',
      })
      .expect(403);

    // 2. Manual WhatsApp enquiry creation, lead assignment, follow-up due filtering, & notification
    const whatsappEnqRes = await http
      .post('/api/v1/enquiries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerName: 'Deccan Heights Society',
        mobile: '9876543299',
        serviceCategory: ServiceCategory.ELEVATOR_MAINTENANCE,
        location: 'Madhapur, Hyderabad',
        projectDescription: 'Annual AMC enquiry received via official WhatsApp business desk',
        source: EnquirySource.WHATSAPP,
      })
      .expect(201);
    const enqId = whatsappEnqRes.body.data._id as string;
    expect(whatsappEnqRes.body.data.source).toBe(EnquirySource.WHATSAPP);

    // Add an immediate due follow-up reminder
    await http
      .post(`/api/v1/enquiries/${enqId}/follow-ups`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        note: 'Call secretary with AMC options',
        nextFollowUpAt: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(201);

    // Assign lead to Manager
    const assignRes = await http
      .patch(`/api/v1/enquiries/${enqId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedTo: mgrId })
      .expect(200);
    expect(assignRes.body.data.assignedTo._id).toBe(mgrId);

    const dueList = await http
      .get(`/api/v1/enquiries?followUpDue=true&assignedTo=${mgrId}`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(dueList.body.data.items).toHaveLength(1);
    expect(dueList.body.data.items[0]._id).toBe(enqId);

    const mgrNotifs = await http
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(
      mgrNotifs.body.data.items.some((n: { title: string }) =>
        n.title.includes('Lead Assigned'),
      ),
    ).toBe(true);

    // 3. TOTP MFA Setup -> Enable -> Challenge -> Recovery Code -> Disable
    const setupRes = await http
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(201);
    const secret = setupRes.body.data.secret as string;
    expect(setupRes.body.data.otpauthUri).toContain('otpauth://totp/');

    await http
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ code: '000000' })
      .expect(400);

    const enableRes = await http
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ code: generateTotpCode(secret) })
      .expect(201);
    const recoveryCodes = enableRes.body.data.recoveryCodes as string[];
    expect(enableRes.body.data.mfaEnabled).toBe(true);
    expect(recoveryCodes).toHaveLength(8);

    // Login without mfaCode now yields mfaChallengeToken (not accessToken)
    const challengeLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: mgrMobile, password: mgrPass })
      .expect(201);
    expect(challengeLogin.body.data.mfaRequired).toBe(true);
    expect(challengeLogin.body.data.accessToken).toBeUndefined();
    const challengeToken = challengeLogin.body.data.mfaChallengeToken as string;

    // Challenge token must NOT authenticate protected endpoints as a Bearer token
    await http
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${challengeToken}`)
      .expect(401);

    // Verify challenge with TOTP code -> full login
    const mfaVerified = await http
      .post('/api/v1/auth/crm/mfa-verify')
      .send({ mfaChallengeToken: challengeToken, code: generateTotpCode(secret) })
      .expect(201);
    expect(mfaVerified.body.data.accessToken).toBeDefined();
    expect(mfaVerified.body.data.user.mfaEnabled).toBe(true);

    // Single-use recovery code works once and fails if reused
    const challenge2 = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: mgrMobile, password: mgrPass })
      .expect(201);
    await http
      .post('/api/v1/auth/crm/mfa-verify')
      .send({
        mfaChallengeToken: challenge2.body.data.mfaChallengeToken,
        code: recoveryCodes[0],
      })
      .expect(201);
    await http
      .post('/api/v1/auth/crm/mfa-verify')
      .send({
        mfaChallengeToken: challenge2.body.data.mfaChallengeToken,
        code: recoveryCodes[0],
      })
      .expect(401);

    // Disable MFA cleanly
    const activeToken = mfaVerified.body.data.accessToken as string;
    const disableRes = await http
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${activeToken}`)
      .send({ currentPassword: mgrPass, code: generateTotpCode(secret) })
      .expect(201);
    expect(disableRes.body.data.mfaEnabled).toBe(false);
  }, 60000);
});
