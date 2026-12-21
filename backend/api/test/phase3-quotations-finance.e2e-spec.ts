import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BusinessDivision,
  ExpenseCategory,
  InvoiceStatus,
  PaymentMethod,
  QuotationItemType,
  QuotationStatus,
  ServiceCategory,
  UserRole,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { extractPdfReadableText } from '../src/common/pdf/pdf-test.util';

describe('Phase 3 Quotations, Finance & Dashboard Analytics (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876500088';
  const SUPER_ADMIN_PASS = 'LcwPhase3Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase3-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase3-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase3-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase3 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase3-admin@liftcraftworks.test';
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

  it('executes Enquiry -> Customer -> Quotation (with PDF & Approval) -> Project -> Invoice -> Payments -> Expenses -> Analytics with RBAC enforcement', async () => {
    const http = request(app.getHttpServer());

    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    // Create Employee & Manager for RBAC checks
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Sales Executive',
        mobile: '9876500201',
        password: 'SalesPass!2026',
        roleName: UserRole.EMPLOYEE,
        department: 'Sales',
      })
      .expect(201);

    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Operations Manager',
        mobile: '9876500202',
        password: 'ManagerPass!2026',
        roleName: UserRole.MANAGER,
        department: 'Lifts & Elevators',
      })
      .expect(201);

    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500201', password: 'SalesPass!2026' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;

    const mgrLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500202', password: 'ManagerPass!2026' })
      .expect(201);
    const mgrToken = mgrLogin.body.data.accessToken as string;

    // 1. Public Enquiry -> Convert to Customer
    const enqRes = await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Skyline Residency',
        mobile: '9876543211',
        serviceCategory: ServiceCategory.HOME_ELEVATOR,
        location: 'Jubilee Hills, Hyderabad',
        projectDescription: 'Install MRL home elevator G+3 with glass doors',
      })
      .expect(201);
    const enquiryId = enqRes.body.data.id as string;

    const convCustRes = await http
      .post(`/api/v1/enquiries/${enquiryId}/convert`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    const customerId = convCustRes.body.data.customer._id as string;

    // 2. Employee creates Quotation; Manager approves; Employee is forbidden from approving or creating Finance invoices
    const createQuoteRes = await http
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        customerId,
        enquiryId,
        title: 'G+3 Home Elevator Turnkey Proposal',
        division: BusinessDivision.LIFTS_ELEVATORS,
        discountPercent: 10,
        gstRatePercent: 18,
        items: [
          {
            itemType: QuotationItemType.MATERIAL,
            description: 'MRL Traction Elevator Kit',
            quantity: 1,
            unit: 'set',
            unitPrice: 800000,
          },
          {
            itemType: QuotationItemType.LABOUR,
            description: 'Installation & Testing',
            quantity: 1,
            unit: 'lot',
            unitPrice: 200000,
          },
        ],
      })
      .expect(201);
    const quotationId = createQuoteRes.body.data._id as string;
    expect(createQuoteRes.body.data.quotationCode).toMatch(/^DRAFT-QUO-/);
    expect(createQuoteRes.body.data.subtotal).toBe(1000000);
    expect(createQuoteRes.body.data.discountAmount).toBe(100000);
    expect(createQuoteRes.body.data.taxableAmount).toBe(900000);
    expect(createQuoteRes.body.data.gstAmount).toBe(162000);
    expect(createQuoteRes.body.data.grandTotal).toBe(1062000);

    // Employee cannot approve quotation or write finance records
    await http
      .post(`/api/v1/quotations/${quotationId}/approve`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({})
      .expect(403);
    await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ customerId, quotationId })
      .expect(403);

    // Send & Manager Approve
    const sendRes = await http
      .post(`/api/v1/quotations/${quotationId}/send`)
      .set('Authorization', `Bearer ${empToken}`)
      .expect(201);
    expect(sendRes.body.data.quotationCode).toMatch(
      /^LCW-QUO-[A-Z]{3}-\d{4}-0001$/,
    );
    const approveRes = await http
      .post(`/api/v1/quotations/${quotationId}/approve`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ note: 'Commercial terms cleared' })
      .expect(201);
    expect(approveRes.body.data.status).toBe(QuotationStatus.APPROVED);
    expect(approveRes.body.data.history.length).toBeGreaterThanOrEqual(3);

    // Quotation PDF binary output
    const quotePdfRes = await http
      .get(`/api/v1/quotations/${quotationId}/pdf`)
      .set('Authorization', `Bearer ${empToken}`)
      .expect(200);
    expect(quotePdfRes.headers['content-type']).toContain('application/pdf');
    expect(quotePdfRes.body.toString('utf8').startsWith('%PDF-')).toBe(true);

    // Convert Approved Quotation -> Project
    const convertProjRes = await http
      .post(`/api/v1/quotations/${quotationId}/convert-to-project`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(201);
    expect(convertProjRes.body.data.project.projectCode).toBe('LCW-PRJ-0001');
    expect(convertProjRes.body.data.quotation.status).toBe(
      QuotationStatus.CONVERTED,
    );

    // 3. Issue Invoice from Quotation -> Partial + Final Payment -> Overpayment rejected -> PDF -> Expense
    const invRes = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ customerId, quotationId })
      .expect(201);
    const invoiceId = invRes.body.data._id as string;
    expect(invRes.body.data.invoiceCode).toMatch(
      /^LCW-INV-[A-Z]{3}-\d{4}-0001$/,
    );
    expect(invRes.body.data.grandTotal).toBe(1062000);
    expect(invRes.body.data.balanceDue).toBe(1062000);
    expect(invRes.body.data.status).toBe(InvoiceStatus.ISSUED);

    const invPdfRes = await http
      .get(`/api/v1/finance/invoices/${invoiceId}/pdf`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(invPdfRes.headers['content-type']).toContain('application/pdf');
    expect(invPdfRes.body.toString('utf8').startsWith('%PDF-')).toBe(true);

    // Overpayment rejected
    await http
      .post(`/api/v1/finance/invoices/${invoiceId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 2000000, method: PaymentMethod.BANK_TRANSFER })
      .expect(400);

    // Partial payment
    const pay1 = await http
      .post(`/api/v1/finance/invoices/${invoiceId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 500000,
        method: PaymentMethod.UPI,
        referenceNumber: 'UTR-LCW-001',
      })
      .expect(201);
    expect(pay1.body.data.payment.paymentCode).toMatch(
      /^LCW-RCP-[A-Z]{3}-\d{4}-0001$/,
    );
    expect(pay1.body.data.invoice.status).toBe(InvoiceStatus.PARTIALLY_PAID);
    expect(pay1.body.data.invoice.balanceDue).toBe(562000);

    // Settling payment
    const pay2 = await http
      .post(`/api/v1/finance/invoices/${invoiceId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 562000,
        method: PaymentMethod.BANK_TRANSFER,
        referenceNumber: 'NEFT-LCW-002',
      })
      .expect(201);
    expect(pay2.body.data.invoice.status).toBe(InvoiceStatus.PAID);
    expect(pay2.body.data.invoice.balanceDue).toBe(0);

    // Record Expense
    await http
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Control cabinet procurement',
        category: ExpenseCategory.MATERIAL_PURCHASE,
        amount: 420000,
        projectId: convertProjRes.body.data.project._id,
        vendorName: 'Apex Switchgear Pvt Ltd',
      })
      .expect(201);

    // Dashboard & GST Analytics check
    const dashRes = await http
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dashRes.body.data.totalInvoiced).toBe(1062000);
    expect(dashRes.body.data.totalCollected).toBe(1062000);
    expect(dashRes.body.data.outstandingBalance).toBe(0);
    expect(dashRes.body.data.totalExpenses).toBe(420000);
    expect(dashRes.body.data.monthlyAnalytics).toHaveLength(6);

    const gstRes = await http
      .get('/api/v1/finance/gst-report')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(gstRes.body.data.monthlySummary[0].gstAmount).toBe(162000);

    // Draft quotation PDF preview endpoint (NestJS DTO whitelist + notes exclusion)
    await http.post('/api/v1/quotations/preview-pdf').send({}).expect(401);
    await http
      .post('/api/v1/quotations/preview-pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Bad Empty Draft', items: [] })
      .expect(400);

    const previewRes = await http
      .post('/api/v1/quotations/preview-pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newCustomer: {
          name: 'Phase3 Preview Client',
          primaryMobile: '9876500999',
        },
        title: 'G+3 6-Person Elevator Preview',
        division: BusinessDivision.LIFTS_ELEVATORS,
        discountPercent: 10,
        gstRatePercent: 18,
        otherCharges: 10000,
        notes: 'SECRET_API_INTERNAL_MARGIN_NOTE',
        items: [
          {
            itemType: QuotationItemType.MATERIAL,
            description: 'SS 304 Elevator Unit',
            hsnSac: '84281011',
            quantity: 1,
            unit: 'Unit',
            unitPrice: 600000,
          },
        ],
        elevatorSpecs: {
          buildingConfiguration: 'G + 3',
          persons: 6,
          cabinMaterial: 'SS 304',
        },
        paymentMilestones: [{ label: 'Booking Token', percentage: 25 }],
      })
      .expect(200);
    expect(previewRes.headers['content-type']).toContain('application/pdf');
    const previewText = extractPdfReadableText(previewRes.body);
    expect(previewText).toContain('Phase3 Preview Client');
    expect(previewText).toContain('Booking Token');
    expect(previewText).not.toContain('SECRET_API_INTERNAL_MARGIN_NOTE');
  }, 60000);
});
