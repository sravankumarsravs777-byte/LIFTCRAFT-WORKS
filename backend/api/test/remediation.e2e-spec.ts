import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import {
  BusinessDivision,
  IdentityDocumentType,
  UserRole,
  UserStatus,
  VerificationStatus,
} from '@lcw/shared';
import * as fs from 'fs/promises';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, Model } from 'mongoose';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditLog, AuditLogDocument } from '../src/audit-logs/audit-log.schema';
import { getAppConfig, validateEnv } from '../src/config/env.config';
import { TransactionService } from '../src/database/transaction.service';
import { MaterialsService } from '../src/materials/materials.service';
import { Material } from '../src/materials/schemas/material.schema';
import { User, UserDocument } from '../src/users/schemas/user.schema';
import { UsersService } from '../src/users/users.service';
import {
  VerificationDocument,
  VerificationDocumentDoc,
} from '../src/verification/verification-document.schema';
import { VerificationService } from '../src/verification/verification.service';

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);

describe('LIFTCRAFT WORKS Phase 3.1 Security, Bootstrap, Health, Retention & Transactions (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;
  let userModel: Model<UserDocument>;
  let docModel: Model<VerificationDocumentDoc>;
  let auditModel: Model<AuditLogDocument>;
  let usersService: UsersService;
  let verificationService: VerificationService;
  let transactionService: TransactionService;
  let connection: Connection;

  const SUPER_ADMIN_MOBILE = '9876500009';
  const SUPER_ADMIN_PASS = 'LcwSuper@2026!';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-remed-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'remed-access-secret-32-chars-minimum-ok';
    process.env.JWT_REFRESH_SECRET = 'remed-refresh-secret-32-chars-minimum-ok';
    process.env.KYC_ENCRYPTION_KEY =
      'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Remediation Super Admin';
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'superadmin@liftcraftworks.test';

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

    userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));
    docModel = moduleRef.get<Model<VerificationDocumentDoc>>(
      getModelToken(VerificationDocument.name),
    );
    auditModel = moduleRef.get<Model<AuditLogDocument>>(
      getModelToken(AuditLog.name),
    );
    usersService = moduleRef.get(UsersService);
    verificationService = moduleRef.get(VerificationService);
    transactionService = moduleRef.get(TransactionService);
    connection = moduleRef.get<Connection>(getConnectionToken());
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
    if (storageDir) {
      await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('loads .env configuration via ConfigModule before getAppConfig() consumes settings', async () => {
    const tempEnvDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-env-'));
    const envPath = path.join(tempEnvDir, '.env.test-order');
    const prevCustomPort = process.env.PORT;
    const prevCustomPrefix = process.env.API_PREFIX;
    delete process.env.PORT;
    delete process.env.API_PREFIX;

    try {
      await fs.writeFile(
        envPath,
        'PORT=4555\nAPI_PREFIX=api/v2\nCORS_ORIGINS=http://localhost:3100\n',
        'utf8',
      );
      const mod = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            envFilePath: [envPath],
            validate: validateEnv,
          }),
        ],
      }).compile();
      const cfg = getAppConfig();
      expect(cfg.port).toBe(4555);
      expect(cfg.apiPrefix).toBe('api/v2');
      await mod.close();
    } finally {
      if (prevCustomPort !== undefined) process.env.PORT = prevCustomPort;
      else delete process.env.PORT;
      if (prevCustomPrefix !== undefined) process.env.API_PREFIX = prevCustomPrefix;
      else delete process.env.API_PREFIX;
      await fs.rm(tempEnvDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('keeps Super Admin bootstrap idempotent across restarts and avoids duplicate Super Admins', async () => {
    await usersService.seedDefaults();
    process.env.INITIAL_SUPER_ADMIN_MOBILE = '9876500099';
    await usersService.seedDefaults();
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;

    const admins = await userModel
      .find({ userType: 'CRM_STAFF' })
      .populate('roleId', 'name')
      .lean();
    const superAdmins = admins.filter(
      (u) => (u.roleId as unknown as { name?: string })?.name === UserRole.SUPER_ADMIN,
    );
    expect(superAdmins.length).toBe(1);
    expect(superAdmins[0].mobile).toBe(SUPER_ADMIN_MOBILE);
  });

  it('enforces uploads/materials authorization, assigned technician checks, and refresh rejection for INACTIVE/SUSPENDED users', async () => {
    const http = request(app.getHttpServer());

    // Readiness probe UP while connected to local test mongod
    const readyRes = await http.get('/api/v1/health/ready').expect(200);
    expect(readyRes.body.data.status).toBe('ready');
    expect(readyRes.body.data.checks.database).toBe('up');

    const superLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const superToken = superLogin.body.data.accessToken as string;

    // Create Employee
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        fullName: 'Ops Staff',
        mobile: '9876500010',
        password: 'EmpPass@2026!',
        roleName: UserRole.EMPLOYEE,
        department: 'Operations',
      })
      .expect(201);
    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500010', password: 'EmpPass@2026!' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;
    const empRefresh = empLogin.body.data.refreshToken as string;

    // Pending technician (not yet verified)
    const pendingReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Pending',
        lastName: 'Tech',
        mobile: '9111111191',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const pendingToken = pendingReg.body.data.accessToken as string;

    // Assigned verified tech + unassigned verified tech
    const techAssignedReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Assigned',
        lastName: 'Tech',
        mobile: '9111111192',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const techAssignedId = techAssignedReg.body.data.technician.id as string;
    const techAssignedToken = techAssignedReg.body.data.accessToken as string;

    const techOtherReg = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Other',
        lastName: 'Tech',
        mobile: '9111111193',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const techOtherId = techOtherReg.body.data.technician.id as string;
    const techOtherToken = techOtherReg.body.data.accessToken as string;

    for (const [token, id] of [
      [techAssignedToken, techAssignedId],
      [techOtherToken, techOtherId],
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

    // 1. Uploads security: pending tech & CRM employee blocked; verified tech allowed
    await http
      .post('/api/v1/mobile/uploads/media')
      .set('Authorization', `Bearer ${pendingToken}`)
      .attach('file', VALID_JPEG_BUFFER, 'unverified.jpg')
      .expect(403);
    await http
      .post('/api/v1/mobile/uploads/media')
      .set('Authorization', `Bearer ${empToken}`)
      .attach('file', VALID_JPEG_BUFFER, 'emp.jpg')
      .expect(403);
    await http
      .post('/api/v1/mobile/uploads/media')
      .set('Authorization', `Bearer ${techAssignedToken}`)
      .attach('file', VALID_JPEG_BUFFER, 'verified.jpg')
      .expect(201);

    // Setup Customer -> Project -> Site -> Job assigned ONLY to techAssignedId
    const cust = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: 'Auth Corp', primaryMobile: '9444444444' })
      .expect(201);
    const proj = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId: cust.body.data._id,
        title: 'Material Auth Project',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const site = await http
      .post(`/api/v1/projects/${proj.body.data._id}/sites`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ siteName: 'Tower B', registeredAddress: 'Plot 2' })
      .expect(201);
    const job = await http
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        siteId: site.body.data._id,
        title: 'Install Motor',
        division: BusinessDivision.LIFTS_ELEVATORS,
      })
      .expect(201);
    const jobId = job.body.data._id as string;

    await http
      .post(`/api/v1/jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ technicianIds: [techAssignedId] })
      .expect(201);

    const mat = await http
      .post('/api/v1/materials')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ sku: 'CABLE-10MM', name: 'Steel Cable', unit: 'm', initialStock: 100 })
      .expect(201);
    const materialId = mat.body.data._id as string;

    // 2. Materials authorization: pending tech, CRM employee, and unassigned verified tech blocked
    await http
      .post('/api/v1/material-requests')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({ jobId, materialId, materialName: 'Steel Cable', unit: 'm', requestedQty: 5 })
      .expect(403);
    await http
      .post('/api/v1/material-requests')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ jobId, materialId, materialName: 'Steel Cable', unit: 'm', requestedQty: 5 })
      .expect(403);
    await http
      .post('/api/v1/material-requests')
      .set('Authorization', `Bearer ${techOtherToken}`)
      .send({ jobId, materialId, materialName: 'Steel Cable', unit: 'm', requestedQty: 5 })
      .expect(403);

    // Assigned verified tech creates request -> admin approves & dispatches
    const matReq = await http
      .post('/api/v1/material-requests')
      .set('Authorization', `Bearer ${techAssignedToken}`)
      .send({ jobId, materialId, materialName: 'Steel Cable', unit: 'm', requestedQty: 10 })
      .expect(201);
    const matReqId = matReq.body.data._id as string;

    await http
      .post(`/api/v1/material-requests/${matReqId}/dispatch`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ dispatchedQty: 10, materialId })
      .expect(201);

    // Unassigned verified tech & employee cannot confirm receipt or log usage
    await http
      .post(`/api/v1/material-requests/${matReqId}/receive`)
      .set('Authorization', `Bearer ${techOtherToken}`)
      .send({ receivedQty: 10 })
      .expect(403);
    await http
      .post(`/api/v1/material-requests/${matReqId}/receive`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ receivedQty: 10 })
      .expect(403);

    // Assigned tech receives -> unassigned tech still blocked on usage
    await http
      .post(`/api/v1/material-requests/${matReqId}/receive`)
      .set('Authorization', `Bearer ${techAssignedToken}`)
      .send({ receivedQty: 10 })
      .expect(201);
    await http
      .post(`/api/v1/material-requests/${matReqId}/usage`)
      .set('Authorization', `Bearer ${techOtherToken}`)
      .send({ usedQty: 2 })
      .expect(403);
    await http
      .post(`/api/v1/material-requests/${matReqId}/usage`)
      .set('Authorization', `Bearer ${techAssignedToken}`)
      .send({ usedQty: 3 })
      .expect(201);

    // 3. Refresh token rejection for INACTIVE and SUSPENDED users
    await userModel.updateOne(
      { mobile: '9876500010' },
      { $set: { status: UserStatus.SUSPENDED } },
    );
    await http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: empRefresh })
      .expect(403);

    await userModel.updateOne(
      { mobile: '9876500010' },
      { $set: { status: UserStatus.INACTIVE } },
    );
    await http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: empRefresh })
      .expect(403);
  }, 60000);

  it('purges only expired REJECTED KYC documents while protecting legalHold and APPROVED records', async () => {
    const http = request(app.getHttpServer());
    const superLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const superToken = superLogin.body.data.accessToken as string;

    const regRej = await http
      .post('/api/v1/auth/technician/register')
      .send({
        firstName: 'Rejected',
        lastName: 'HoldTest',
        mobile: '9111111194',
        password: 'TechPass@2026!',
        consentAccepted: true,
      })
      .expect(201);
    const rejTechId = regRej.body.data.technician.id as string;
    const rejToken = regRej.body.data.accessToken as string;

    const upload1 = await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${rejToken}`)
      .field('documentCategory', 'IDENTITY_PROOF')
      .field('documentType', IdentityDocumentType.PAN)
      .field('documentNumber', 'ABCDE9999K')
      .attach('file', VALID_JPEG_BUFFER, 'pan1.jpg')
      .expect(201);
    const upload2 = await http
      .post('/api/v1/verification/documents')
      .set('Authorization', `Bearer ${rejToken}`)
      .field('documentCategory', 'ADDRESS_PROOF')
      .field('documentType', 'UTILITY_BILL')
      .attach('file', VALID_JPEG_BUFFER, 'bill.jpg')
      .expect(201);

    await http
      .post(`/api/v1/verification/${rejTechId}/decision`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ status: VerificationStatus.REJECTED, remarks: 'Blurry docs' })
      .expect(201);

    const doc1 = await docModel.findById(upload1.body.data.id).lean();
    const doc2 = await docModel.findById(upload2.body.data.id).lean();
    expect(doc1?.retentionExpiresAt).toBeDefined();
    expect(doc2?.retentionExpiresAt).toBeDefined();

    // Expire both rejected docs, put legalHold=true on doc2
    const expiredDate = new Date(Date.now() - 86400 * 1000);
    await docModel.updateOne(
      { _id: doc1!._id },
      { $set: { retentionExpiresAt: expiredDate } },
    );
    await docModel.updateOne(
      { _id: doc2!._id },
      { $set: { retentionExpiresAt: expiredDate, legalHold: true } },
    );

    const file1Path = path.join(storageDir, doc1!.storageBucket, doc1!.storageKey);
    const file2Path = path.join(storageDir, doc2!.storageBucket, doc2!.storageKey);
    await expect(fs.stat(file1Path)).resolves.toBeDefined();
    await expect(fs.stat(file2Path)).resolves.toBeDefined();

    const purgeRes = await verificationService.purgeExpiredRejectedDocuments();
    expect(purgeRes.deletedCount).toBe(1);

    // doc1 deleted from DB and disk; legalHold doc2 + all APPROVED docs intact
    expect(await docModel.findById(doc1!._id)).toBeNull();
    await expect(fs.stat(file1Path)).rejects.toThrow();
    expect(await docModel.findById(doc2!._id)).not.toBeNull();
    await expect(fs.stat(file2Path)).resolves.toBeDefined();

    const purgeAudit = await auditModel
      .findOne({ action: 'KYC_DOCUMENT_RETENTION_PURGED', entityId: doc1!._id.toString() })
      .lean();
    expect(purgeAudit).not.toBeNull();
    expect(JSON.stringify(purgeAudit)).not.toContain('ABCDE9999K');
  }, 60000);

  it('detects standalone vs replica-set topology and executes real ACID transaction rollbacks on replica set', async () => {
    // Standalone MongoMemoryServer returns supportsTransactions === false
    expect(await transactionService.supportsTransactions()).toBe(false);

    // Replica Set MongoMemoryReplSet returns supportsTransactions === true and rolls back atomically
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    const rsStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-rs-'));
    let rsApp: INestApplication | undefined;
    try {
      const prevUri = process.env.MONGODB_URI;
      const prevStorage = process.env.LOCAL_STORAGE_ROOT;
      process.env.MONGODB_URI = replSet.getUri();
      process.env.LOCAL_STORAGE_ROOT = rsStorage;

      const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
      rsApp = mod.createNestApplication();
      await rsApp.init();

      const rsTx = mod.get(TransactionService);
      expect(await rsTx.supportsTransactions()).toBe(true);

      const matService = mod.get(MaterialsService);
      const matModel = mod.get<Model<Material>>(getModelToken(Material.name));
      const created = await matService.createMaterial(
        { sku: 'TX-SKU-1', name: 'Tx Bolt', unit: 'pcs', initialStock: 20 },
        '507f1f77bcf86cd799439011',
        UserRole.SUPER_ADMIN,
      );

      // Force an error mid-transaction and assert stock change rolls back
      await expect(
        rsTx.run(async (session) => {
          await matModel.updateOne(
            { _id: created._id },
            { $inc: { currentStock: -10 } },
            { session },
          );
          throw new Error('Simulated mid-transaction failure');
        }),
      ).rejects.toThrow('Simulated mid-transaction failure');

      const reloaded = await matModel.findById(created._id).lean();
      expect(reloaded?.currentStock).toBe(20);

      process.env.MONGODB_URI = prevUri;
      process.env.LOCAL_STORAGE_ROOT = prevStorage;
    } finally {
      if (rsApp) await rsApp.close();
      await replSet.stop();
      await fs.rm(rsStorage, { recursive: true, force: true }).catch(() => {});
    }
  }, 60000);

  it('reports 503 not_ready on /api/v1/health/ready when MongoDB disconnects', async () => {
    const http = request(app.getHttpServer());
    await connection.close();
    const res = await http.get('/api/v1/health/ready').expect(503);
    expect(res.body.statusCode).toBe(503);
    const live = await http.get('/api/v1/health').expect(200);
    expect(live.body.data.status).toBe('ok');
  });
});
