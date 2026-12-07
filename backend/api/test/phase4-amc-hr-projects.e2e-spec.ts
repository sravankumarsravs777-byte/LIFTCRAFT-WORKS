import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AmcFrequency,
  AttendanceStatus,
  BusinessDivision,
  JobType,
  LeaveStatus,
  ProjectStatus,
  UserRole,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Phase 4 AMC, Projects Completion, Customer 360, Inventory & HR (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500077';
  const SUPER_ADMIN_PASS = 'LcwPhase4Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase4-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase4-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase4-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase4 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase4-admin@liftcraftworks.test';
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

  it('validates multi-location customers, project completion, AMC preventive job generation, inventory restock/low-stock, and employee attendance/leave', async () => {
    const http = request(app.getHttpServer());

    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    // 1. Employee creation (with auto LCW-EMP-0001), Attendance & Leave Request/Decision
    const empRes = await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Field Coordinator',
        mobile: '9876500301',
        password: 'EmpPass!2026',
        roleName: UserRole.EMPLOYEE,
        department: 'Electrical Services',
      })
      .expect(201);
    const empId = empRes.body.data._id as string;
    expect(empRes.body.data.employeeCode).toBe('LCW-EMP-0001');

    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500301', password: 'EmpPass!2026' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;

    const attRes = await http
      .post('/api/v1/employees/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userId: empId,
        date: '2026-12-06',
        status: AttendanceStatus.PRESENT,
        checkInNote: 'On time at Hyderabad HQ',
      })
      .expect(201);
    expect(attRes.body.data.status).toBe(AttendanceStatus.PRESENT);

    const leaveReq = await http
      .post('/api/v1/employees/leaves')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        reason: 'Family event',
      })
      .expect(201);
    const leaveId = leaveReq.body.data._id as string;

    const leaveDecided = await http
      .patch(`/api/v1/employees/leaves/${leaveId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: LeaveStatus.APPROVED, reviewNote: 'Approved' })
      .expect(200);
    expect(leaveDecided.body.data.status).toBe(LeaveStatus.APPROVED);

    // 2. Customer with multiple locations -> Project with budget & milestones -> Completion Report
    const custRes = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Orion Tech Park',
        primaryMobile: '9876543288',
        locations: [
          { label: 'Tower A', address: 'Hitech City, Hyderabad', isPrimary: true },
          { label: 'Tower B', address: 'Financial District, Hyderabad' },
        ],
      })
      .expect(201);
    const customerId = custRes.body.data._id as string;
    expect(custRes.body.data.locations).toHaveLength(2);

    const projRes = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        title: 'HV Panel & CCTV Upgrade',
        division: BusinessDivision.ELECTRICAL,
        budget: 750000,
        projectManagerId: empId,
        milestones: [
          { title: 'Panel Delivery', completed: false },
          { title: 'Testing & Handover', completed: false },
        ],
      })
      .expect(201);
    const projectId = projRes.body.data._id as string;

    await http
      .patch(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: ProjectStatus.COMPLETED,
        milestones: [
          { title: 'Panel Delivery', completed: true },
          { title: 'Testing & Handover', completed: true },
        ],
        completionSummary: 'All electrical panels and IP cameras handed over.',
      })
      .expect(200);

    const compReport = await http
      .get(`/api/v1/projects/${projectId}/completion-report`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(compReport.body.data.completedMilestones).toBe(2);
    expect(compReport.body.data.project.status).toBe(ProjectStatus.COMPLETED);

    const histRes = await http
      .get(`/api/v1/customers/${customerId}/history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(histRes.body.data.projects).toHaveLength(1);
    expect(histRes.body.data.customer.locations).toHaveLength(2);

    // 3. Site -> AMC Contract -> Preventive Job Generation & Expiry Report
    const siteRes = await http
      .post(`/api/v1/projects/${projectId}/sites`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        siteName: 'Tower A Substation',
        registeredAddress: 'Hitech City, Hyderabad',
      })
      .expect(201);
    const siteId = siteRes.body.data._id as string;

    const soonEndDate = new Date(Date.now() + 15 * 86400_000).toISOString();
    const amcRes = await http
      .post('/api/v1/amc')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        siteId,
        projectId,
        title: 'Quarterly Lift & Panel Preventive AMC',
        division: BusinessDivision.ELECTRICAL,
        frequency: AmcFrequency.QUARTERLY,
        contractValue: 48000,
        startDate: new Date().toISOString(),
        endDate: soonEndDate,
      })
      .expect(201);
    const amcId = amcRes.body.data._id as string;
    expect(amcRes.body.data.contractCode).toBe('LCW-AMC-0001');

    const genJobRes = await http
      .post(`/api/v1/amc/${amcId}/generate-job`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(genJobRes.body.data.job.jobType).toBe(JobType.AMC_PREVENTIVE);

    const expiryRes = await http
      .get('/api/v1/reports/amc-expiry?days=30')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      expiryRes.body.data.some(
        (c: { contractCode: string }) => c.contractCode === 'LCW-AMC-0001',
      ),
    ).toBe(true);

    // 4. Material low-stock detection + Restock Purchase Ledger
    const matRes = await http
      .post('/api/v1/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: 'CAM-IP-4MP',
        name: '4MP PoE Dome Camera',
        category: 'Security Services',
        unit: 'pcs',
        initialStock: 2,
        reorderLevel: 5,
      })
      .expect(201);
    const matId = matRes.body.data._id as string;

    const lowBefore = await http
      .get('/api/v1/materials/low-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      lowBefore.body.data.some((m: { sku: string }) => m.sku === 'CAM-IP-4MP'),
    ).toBe(true);

    const restockRes = await http
      .post(`/api/v1/materials/${matId}/restock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        quantity: 20,
        vendorName: 'Hikvision Regional Distributor',
        invoiceReference: 'PO-HYD-771',
      })
      .expect(201);
    expect(restockRes.body.data.currentStock).toBe(22);

    const lowAfter = await http
      .get('/api/v1/materials/low-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      lowAfter.body.data.some((m: { sku: string }) => m.sku === 'CAM-IP-4MP'),
    ).toBe(false);
  }, 60000);
});
