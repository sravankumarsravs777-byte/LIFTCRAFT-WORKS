import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AgreementStatus, AgreementType, GstSupplyType, UserRole } from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Minimal valid 1x1 PNG buffer (used for signature/logo upload PDF embedding tests)
const MINI_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('Phase 11 Agreements Management, Templates, Manual Entry & Multi-Page PDF Suite (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const ADMIN_MOBILE = '9876500111';
  const ADMIN_PASS = 'LcwPhase11Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase11-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase11-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase11-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase11 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase11-admin@liftcraftworks.test';
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = ADMIN_PASS;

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

  it('seeds all 3 templates, guards template editing, supports manual agreements, calculates non-double-counted GST, enforces workflow RBAC & generates multi-page PDFs', async () => {
    const http = request(app.getHttpServer());

    const loginRes = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: ADMIN_MOBILE, password: ADMIN_PASS })
      .expect(201);
    const adminToken = loginRes.body.data.accessToken as string;

    // Create a Manager user & an Employee user for RBAC checks
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Agreement Manager',
        mobile: '9876500112',
        password: 'MgrPass!2026',
        roleName: UserRole.MANAGER,
        department: 'Sales',
      })
      .expect(201);

    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Agreement Employee',
        mobile: '9876500113',
        password: 'EmpPass!2026',
        roleName: UserRole.EMPLOYEE,
        department: 'Operations',
      })
      .expect(201);

    const mgrLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500112', password: 'MgrPass!2026' })
      .expect(201);
    const mgrToken = mgrLogin.body.data.accessToken as string;

    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500113', password: 'EmpPass!2026' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;

    // 1. Verify all 3 default templates seeded with exact section counts
    const tplRes = await http
      .get('/api/v1/agreements/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const templates = tplRes.body.data as Array<{
      _id: string;
      templateKey: string;
      sections: Array<Record<string, unknown>>;
    }>;
    expect(templates).toHaveLength(3);

    const cctvTpl = templates.find(
      (t) => t.templateKey === 'CCTV_SECURITY_INSTALLATION',
    )!;
    const liftTpl = templates.find(
      (t) => t.templateKey === 'LIFT_ELEVATOR_INSTALLATION',
    )!;
    const elecTpl = templates.find(
      (t) => t.templateKey === 'ELECTRICAL_SERVICES_INSTALLATION',
    )!;
    expect(cctvTpl.sections).toHaveLength(24);
    expect(liftTpl.sections).toHaveLength(33);
    expect(elecTpl.sections).toHaveLength(26);

    // Manager is forbidden from modifying templates (403)
    await http
      .patch(`/api/v1/agreements/templates/${cctvTpl._id}`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ title: 'Unauthorized Change' })
      .expect(403);

    // 2. Create Template A (CCTV) via MANUAL CUSTOMER ENTRY (no customerId, projectId, quotationId)
    const cctvDraftRes = await http
      .post('/api/v1/agreements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agreementType: AgreementType.CCTV_INSTALLATION,
        isManual: true,
        title: 'Apex Business Park CCTV Surveillance Agreement',
        manualCustomer: {
          name: 'Vikram Reddy',
          companyName: 'Apex Logistics Hub',
          mobile: '9848011223',
          email: 'ops@apexlogistics.in',
          gstNumber: '36AABCA9999A1Z2',
          billingAddress: 'Plot 14, Madhapur, Hyderabad - 500081',
          installationAddress: 'Apex Logistics Warehouse, Shamshabad, Hyderabad',
        },
        warrantyPeriod: '12 Months Comprehensive',
        cctvSpecs: {
          hardwareSummary: '32-Ch IP 4K Surveillance + Fiber Uplink',
          dvrNvrModel: 'Hikvision DS-7732NI-K4 NVR',
          channels: '32 Channels',
          storageCapacity: '8 TB WD Purple Surveillance HDD',
          recordingRetentionDays: '45 Days Continuous',
          cablingAndAccessories: 'Finolex Cat6 Copper + Weatherproof Boxes + PVC Conduit',
          remoteViewingSetup: 'Hik-Connect Mobile & Desktop CMS Configured',
          cameras: [
            {
              cameraNumber: 'CAM-01..10',
              cameraType: '4MP IP ColorVu Bullet',
              resolution: '2560x1440 (4MP)',
              quantity: 10,
              location: 'Perimeter & Gate',
              unitPrice: 5500,
              totalPrice: 55000,
            },
            {
              cameraNumber: 'CAM-11..18',
              cameraType: '4MP IP Dome Camera',
              resolution: '2560x1440 (4MP)',
              quantity: 8,
              location: 'Loading Bays & Lobby',
              unitPrice: 4500,
              totalPrice: 36000,
            },
          ],
        },
        items: [
          {
            description: '4MP IP ColorVu Bullet Cameras (Outdoor)',
            specification: 'IP67 Weatherproof + 30m Night Vision',
            hsnSac: '8525',
            quantity: 10,
            unit: 'Nos',
            unitPrice: 5500,
            discountPercent: 0,
            gstPercent: 18,
          },
          {
            description: '4MP IP Dome Cameras + 32-Ch NVR + 8TB HDD',
            specification: 'Indoor Warehouse + 45 Days Retention',
            hsnSac: '8525',
            quantity: 1,
            unit: 'Lot',
            unitPrice: 84000,
            discountPercent: 10,
            gstPercent: 18,
          },
        ],
        supplyType: GstSupplyType.INTRA_STATE,
        taxInclusive: false,
        advanceAmount: 50000,
        paymentSchedule: [
          { label: 'Advance upon Confirmation', percentage: 40, status: 'PAID' },
          { label: 'Material Delivery at Site', percentage: 40, status: 'PENDING' },
          { label: 'Commissioning & Remote Handover', percentage: 20, status: 'PENDING' },
        ],
        companySignatoryName: 'Sravan Kumar',
        companyDesignation: 'Managing Director',
      })
      .expect(201);

    const cctvAgr = cctvDraftRes.body.data;
    expect(cctvAgr.isManual).toBe(true);
    expect(cctvAgr.customerId).toBeUndefined();
    // 55000 + (84000 - 8400 = 75600) => taxable 130600, GST 18% = 23508 => CGST 11754, SGST 11754 => total 154108
    expect(cctvAgr.taxableAmount).toBe(130600);
    expect(cctvAgr.cgstAmount).toBe(11754);
    expect(cctvAgr.sgstAmount).toBe(11754);
    expect(cctvAgr.igstAmount).toBe(0);
    expect(cctvAgr.contractValue).toBe(154108);
    expect(cctvAgr.balanceAmount).toBe(104108);

    // Upload Customer Signature PNG (must record IMAGE_UPLOAD, NEVER VERIFIED_DIGITAL)
    const sigRes = await http
      .post(`/api/v1/agreements/${cctvAgr._id}/customer-signature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('customerSignatureName', 'Vikram Reddy')
      .field('customerDesignation', 'Director - Operations')
      .attach('file', MINI_PNG_BUFFER, {
        filename: 'vikram-sig.png',
        contentType: 'image/png',
      })
      .expect(201);
    expect(sigRes.body.data.customerSignatureMode).toBe('IMAGE_UPLOAD');

    // Update CCTV template AFTER creating cctvAgr; cctvAgr snapshot must stay v1
    const origCctvTitle = cctvAgr.templateSnapshot.title;
    await http
      .patch(`/api/v1/agreements/templates/${cctvTpl._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'CCTV Enterprise Agreement v2 (Updated)',
        changeNote: 'E2E version isolation check',
      })
      .expect(200);

    const cctvReload = await http
      .get(`/api/v1/agreements/${cctvAgr._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cctvReload.body.data.templateSnapshot.title).toBe(origCctvTitle);

    // 3. Employee blocked on approval workflow, Manager allowed
    await http
      .post(`/api/v1/agreements/${cctvAgr._id}/workflow`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ action: 'APPROVE' })
      .expect(403);

    const approvedRes = await http
      .post(`/api/v1/agreements/${cctvAgr._id}/workflow`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ action: 'APPROVE', note: 'Commercials verified' })
      .expect(201);
    expect(approvedRes.body.data.status).toBe(AgreementStatus.APPROVED);
    expect(approvedRes.body.data.agreementCode).toMatch(/^LCW-AGR-/);

    // 4. Create Template B (Multi-Lift Agreement) with INLINE customer creation
    const liftRes = await http
      .post('/api/v1/agreements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agreementType: AgreementType.ELEVATOR_INSTALLATION,
        createCustomer: {
          name: 'Meenakshi Towers Builders',
          companyName: 'Meenakshi Estates LLP',
          primaryMobile: '9849055667',
          email: 'projects@meenakshitowers.com',
          gstNumber: '36AABCM4412P1Z8',
          billingAddress: 'Road No 12, Banjara Hills, Hyderabad',
        },
        title: 'Multi-Lift Supply & Commissioning Agreement (2 Passenger Lifts)',
        installationAddress: 'Meenakshi Grand Residency, Kondapur, Hyderabad',
        supplyType: GstSupplyType.INTER_STATE,
        liftSpecs: {
          scopeOfSupply: '2 Nos Gearless MRL Passenger Elevators + ARD',
          civilWorkResponsibilities: 'Client provides RCC shaft, pit waterproofing, sills',
          electricalRequirements: '3-Phase 415V + Independent Dual Earthing Pits',
          deliverySchedule: '8 Weeks from GAD sign-off',
          installationTimeline: '5 Weeks from shaft handover',
          testingAndCommissioning: 'Full overload, speed governor & rescue tests',
          safetyComplianceDocs: 'Applicable statutory lift inspection documents per local norms',
          lifts: [
            {
              liftLabel: 'Block A - Passenger Lift 1',
              liftCategory: 'Passenger Elevator',
              liftType: 'MRL Gearless Traction',
              capacity: '10 Passengers (680 kg)',
              floors: 'G + 6 Floors',
              stops: '7 Stops / 7 Openings',
              speed: '1.5 m/s',
              doorType: 'SS304 Hairline Centre Opening Automatic',
              machineAndController: 'PMSM Gearless + VVVF Closed Loop + ARD',
              technicalSpecs: 'Full SS304 Hairline Cabin, Glass Display, Voice Announcer',
              materialsAndAccessories: 'T89 Guide Rails, Dual Buffers, OSG, ARD',
            },
            {
              liftLabel: 'Block B - Stretcher / Service Lift 2',
              liftCategory: 'Hospital / Stretcher Elevator',
              liftType: 'MRL Gearless Traction',
              capacity: '15 Passengers (1020 kg)',
              floors: 'G + 6 Floors',
              stops: '7 Stops / 7 Openings',
              speed: '1.0 m/s',
              doorType: 'SS304 Telescopic Wide Opening',
              machineAndController: 'PMSM Heavy Duty Gearless + VVVF + ARD',
              technicalSpecs: 'Deep Stretcher Cabin, Bumpers, Emergency Intercom',
              materialsAndAccessories: 'Heavy Guide Rails, Safety Gear, COP/LOP',
            },
          ],
        },
        items: [
          {
            description: '10-Passenger MRL Gearless Passenger Elevator (G+6)',
            hsnSac: '8428',
            quantity: 1,
            unit: 'Unit',
            unitPrice: 1250000,
            gstPercent: 18,
          },
          {
            description: '15-Passenger Hospital/Stretcher Elevator (G+6)',
            hsnSac: '8428',
            quantity: 1,
            unit: 'Unit',
            unitPrice: 1550000,
            gstPercent: 18,
          },
        ],
        advanceAmount: 800000,
        issueImmediately: true,
      })
      .expect(201);

    const liftAgr = liftRes.body.data;
    expect(liftAgr.igstAmount).toBe(504000); // 18% of 2,800,000
    expect(liftAgr.cgstAmount).toBe(0);
    expect(liftAgr.contractValue).toBe(3304000);

    // 5. Create Template C (Electrical Installation Agreement)
    const elecRes = await http
      .post('/api/v1/agreements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agreementType: AgreementType.ELECTRICAL_WORK,
        isManual: true,
        manualCustomer: {
          name: 'Deccan Precision Industries',
          companyName: 'Deccan Precision Pvt Ltd',
          mobile: '9988776655',
          billingAddress: 'IDA Jeedimetla Phase III, Hyderabad',
        },
        title: 'Industrial LT Panel, Cabling & Earthing Installation Agreement',
        installationAddress: 'Unit 4, IDA Jeedimetla, Hyderabad',
        electricalSpecs: {
          scopeOfElectricalWork: 'Turnkey LT Distribution, Machine Bay Cabling & Earthing',
          wiringSpecifications: 'Finolex FRLS Multi-strand Copper in Heavy Gauge PVC/GI Conduits',
          cableSpecifications: 'Polycab 3.5C x 95 sqmm & 4C x 16 sqmm Armoured XLPE',
          switchesAndAccessories: 'Schneider Livia / Industrial Metal Clad Sockets',
          distributionBoards: '6-Way & 8-Way TPN Double Door DBs with 100mA RCCB',
          electricalPanels: '400A Main LT MCCB Panel with Digital VAF & APFC Stage Relay',
          lightingAndFixtures: '42 Nos 150W Industrial Highbay LED Fixtures',
          earthingAndProtection: '4 Nos Maintenance-Free Copper Chemical Earthing Pits',
          labourSummary: '2 Certified Supervisors + 6 Licensed Electricians',
          materialSummary: 'All XLPE Cables, Glands, Lugs, Trays & Switchgear',
          testingAndInspection: 'Megger 500V/1000V IR Test & Earth Resistance < 1 Ohm',
          safetyResponsibilities: 'Strict LOTO Lockout & CEA Safety Enforcement',
        },
        items: [
          {
            description: '400A Main LT MCCB Distribution Panel + APFC',
            hsnSac: '8537',
            quantity: 1,
            unit: 'Set',
            unitPrice: 320000,
            gstPercent: 18,
          },
          {
            description: 'Armoured XLPE Power Cabling + Tray Erection + Earthing Pits',
            hsnSac: '8544',
            quantity: 1,
            unit: 'Job',
            unitPrice: 280000,
            gstPercent: 18,
          },
        ],
        advanceAmount: 200000,
        issueImmediately: true,
      })
      .expect(201);
    const elecAgr = elecRes.body.data;

    // 6. Verify List endpoint returns normalized { items, meta, stats } and DataTable won't crash
    const listRes = await http
      .get('/api/v1/agreements')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Array.isArray(listRes.body.data.items)).toBe(true);
    expect(listRes.body.data.items.length).toBeGreaterThanOrEqual(3);
    expect(listRes.body.data.stats.total).toBeGreaterThanOrEqual(3);

    // 7. Download Multi-Page PDFs for Templates A, B, and C
    const pdfA = await http
      .get(`/api/v1/agreements/${cctvAgr._id}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(pdfA.headers['content-type']).toContain('application/pdf');
    expect(pdfA.body.subarray(0, 5).toString()).toBe('%PDF-');

    const pdfB = await http
      .get(`/api/v1/agreements/${liftAgr._id}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(pdfB.headers['content-type']).toContain('application/pdf');
    expect(pdfB.body.subarray(0, 5).toString()).toBe('%PDF-');

    const pdfC = await http
      .get(`/api/v1/agreements/${elecAgr._id}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(pdfC.headers['content-type']).toContain('application/pdf');
    expect(pdfC.body.subarray(0, 5).toString()).toBe('%PDF-');

    // Assert multi-page PDF output (count /Type /Page excluding /Pages)
    for (const buf of [pdfA.body as Buffer, pdfB.body as Buffer, pdfC.body as Buffer]) {
      const pageMatches = buf.toString('latin1').match(/\/Type\s*\/Page\b/g) || [];
      expect(pageMatches.length).toBeGreaterThanOrEqual(2);
    }

    // Export sample PDFs when EXPORT_SAMPLE_PDFS_DIR is provided
    const sampleDir = process.env.EXPORT_SAMPLE_PDFS_DIR;
    if (sampleDir) {
      await fs.mkdir(sampleDir, { recursive: true });
      await fs.writeFile(
        path.join(sampleDir, 'sample-template-a-cctv.pdf'),
        pdfA.body,
      );
      await fs.writeFile(
        path.join(sampleDir, 'sample-template-b-lift.pdf'),
        pdfB.body,
      );
      await fs.writeFile(
        path.join(sampleDir, 'sample-template-c-electrical.pdf'),
        pdfC.body,
      );
    }

    // 8. Duplicate into Draft and Delete Draft cleanly
    const dupRes = await http
      .post(`/api/v1/agreements/${cctvAgr._id}/duplicate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(dupRes.body.data.status).toBe(AgreementStatus.DRAFT);

    await http
      .delete(`/api/v1/agreements/${dupRes.body.data._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  }, 60000);
});
