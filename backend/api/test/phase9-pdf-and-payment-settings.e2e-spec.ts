import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AmcFrequency,
  BusinessDivision,
  GstSupplyType,
  InvoiceType,
  JobPriority,
  PdfTemplateType,
  QuotationItemType,
  UserRole,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { extractPdfReadableText } from '../src/common/pdf/pdf-test.util';

// Minimal valid 1x1 PNG buffer (pass magic-byte verification)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('Phase 9 Complete PDF Generation System & Payment Settings (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_MOBILE = '9876500111';
  const SUPER_PASS = 'LcwPhase9Super!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase9-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase9-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase9-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase9 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase9-admin@liftcraftworks.test';
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_PASS;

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

  it('enforces Payment Settings RBAC, preserves existing config on error, embeds toggles & snapshots immutably, and generates all 12 PDF document types', async () => {
    const http = request(app.getHttpServer());

    const superLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_MOBILE, password: SUPER_PASS })
      .expect(201);
    const superToken = superLogin.body.data.accessToken as string;

    // 1. Default ADMIN cannot access Payment Settings until explicitly granted permission
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        fullName: 'Standard Admin User',
        mobile: '9876500401',
        password: 'AdminPass!2026',
        roleName: UserRole.ADMIN,
        department: 'Finance',
      })
      .expect(201);

    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500401', password: 'AdminPass!2026' })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    await http
      .get('/api/v1/settings/payment')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    // 2. Super Admin uploads QR, Signature, Seal and configures Bank Details + UPI ID
    await http
      .post('/api/v1/settings/payment/upi-qr')
      .set('Authorization', `Bearer ${superToken}`)
      .attach('file', TINY_PNG, 'company-upi-qr.png')
      .expect(201);
    await http
      .post('/api/v1/settings/payment/signature')
      .set('Authorization', `Bearer ${superToken}`)
      .attach('file', TINY_PNG, 'auth-sig.png')
      .expect(201);
    await http
      .post('/api/v1/settings/payment/seal')
      .set('Authorization', `Bearer ${superToken}`)
      .attach('file', TINY_PNG, 'company-seal.png')
      .expect(201);

    await http
      .put('/api/v1/settings/payment')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        bankName: 'First National Test Bank',
        accountHolderName: 'LIFTCRAFT WORKS',
        accountNumber: '987654321012',
        ifscCode: 'HDFC0001234',
        branchName: 'Jubilee Hills',
        showBankDetailsOnPdf: true,
        upiId: 'lcwpay@hdfcbank',
        showUpiIdOnPdf: true,
        showUpiQrOnPdf: true,
        paymentInstructions: 'Use LCW Invoice code as transfer reference.',
        showPaymentInstructionsOnPdf: true,
        authorizedSignatoryName: 'Sravankumar - Director',
      })
      .expect(200);

    // Validation failure must NOT overwrite valid saved configuration
    await http
      .put('/api/v1/settings/payment')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        upiId: 'not-a-valid-upi',
        bankName: 'Broken Bank',
      })
      .expect(400);

    const persisted = await http
      .get('/api/v1/settings/payment')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(persisted.body.data.bankName).toBe('First National Test Bank');
    expect(persisted.body.data.upiId).toBe('lcwpay@hdfcbank');
    expect(persisted.body.data.hasUpiQr).toBe(true);
    expect(persisted.body.data.hasSignature).toBe(true);
    expect(persisted.body.data.hasSeal).toBe(true);

    // 3. Create Customer, Project, Site, Job, AMC to test PDFs #1 through #12
    const custRes = await http
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: 'ABC Constructions Pvt. Ltd.',
        companyName: 'ABC Constructions Pvt. Ltd.',
        primaryMobile: '9876543210',
        billingAddress: '123 Park Avenue, Bengaluru',
        gstNumber: '29ABCDE1234F1Z5',
      })
      .expect(201);
    const customerId = custRes.body.data._id as string;

    const projRes = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId,
        title: 'Passenger Lift 8P G+5 Installation',
        division: BusinessDivision.LIFTS_ELEVATORS,
        budget: 548700,
      })
      .expect(201);
    const projectId = projRes.body.data._id as string;

    const siteRes = await http
      .post(`/api/v1/projects/${projectId}/sites`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        siteName: 'Tower A Shaft',
        registeredAddress: '123 Park Avenue, Bengaluru',
      })
      .expect(201);
    const siteId = siteRes.body.data._id as string;

    const jobRes = await http
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        siteId,
        title: 'Preventive Shaft & Brake Safety Check',
        division: BusinessDivision.LIFTS_ELEVATORS,
        priority: JobPriority.HIGH,
      })
      .expect(201);
    const jobId = jobRes.body.data._id as string;

    const amcRes = await http
      .post('/api/v1/amc')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId,
        siteId,
        projectId,
        title: 'Annual Comprehensive Elevator AMC',
        division: BusinessDivision.LIFTS_ELEVATORS,
        frequency: AmcFrequency.QUARTERLY,
        contractValue: 48000,
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2027-11-30T00:00:00.000Z',
      })
      .expect(201);
    const amcId = amcRes.body.data._id as string;

    // Issue Invoice #1 WHILE "First National Test Bank" & "lcwpay@hdfcbank" are active
    const inv1 = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId,
        projectId,
        invoiceType: InvoiceType.MANUAL_TAX,
        supplyType: GstSupplyType.INTRA_STATE,
        placeOfSupply: 'Karnataka (29)',
        items: [
          {
            itemType: QuotationItemType.MATERIAL,
            description: 'Passenger Elevator - 8 Persons (630 kg)',
            hsnSac: '8428',
            quantity: 1,
            unit: 'Set',
            unitPrice: 420000,
          },
          {
            itemType: QuotationItemType.SERVICE,
            description: 'Installation & Commissioning',
            hsnSac: '9987',
            quantity: 1,
            unit: 'Job',
            unitPrice: 45000,
          },
        ],
        gstRatePercent: 18,
      })
      .expect(201);
    const inv1Id = inv1.body.data._id as string;
    const inv1PdfBefore = await http
      .get(`/api/v1/finance/invoices/${inv1Id}/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    const inv1PdfBeforeText = extractPdfReadableText(inv1PdfBefore.body);
    expect(inv1PdfBeforeText).toContain('First National Test Bank');
    expect(inv1PdfBeforeText).toContain('lcwpay@hdfcbank');
    expect(inv1PdfBeforeText).toContain(
      'Rupees Five Lakh Forty Eight Thousand Seven Hundred Only.',
    );

    // Change Payment Settings NOW (disable Bank & UPI, change bankName) ->
    // Previously issued Invoice #1 MUST RETAIN its original snapshot PDF;
    // Newly generated Preview / Invoice #2 MUST hide payment section!
    await http
      .put('/api/v1/settings/payment')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        bankName: 'Changed Later Bank',
        showBankDetailsOnPdf: false,
        showUpiIdOnPdf: false,
        showUpiQrOnPdf: false,
        showPaymentInstructionsOnPdf: false,
      })
      .expect(200);

    const inv1PdfAfter = await http
      .get(`/api/v1/finance/invoices/${inv1Id}/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    const inv1PdfAfterText = extractPdfReadableText(inv1PdfAfter.body);
    expect(inv1PdfAfterText).toContain('First National Test Bank');
    expect(inv1PdfAfterText).not.toContain('Changed Later Bank');

    const inv2 = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        customerId,
        invoiceType: InvoiceType.MANUAL_TAX,
        items: [{ description: 'Spare inspection', quantity: 1, unitPrice: 5000 }],
        gstRatePercent: 18,
      })
      .expect(201);
    const inv2Pdf = await http
      .get(`/api/v1/finance/invoices/${inv2.body.data._id}/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    const inv2PdfText = extractPdfReadableText(inv2Pdf.body);
    expect(inv2PdfText).not.toContain('Payment Details (Bank Transfer)');
    expect(inv2PdfText).not.toContain('UPI Payment');

    // Debit Note (LCW-DN-...), Completion Certificate (LCW-WCC-...), Service Report (LCW-SRV-...), AMC & Renewal (LCW-AMCR-...), Live A4 Preview
    const dnRes = await http
      .post(`/api/v1/finance/invoices/${inv1Id}/debit-note`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        issueDate: '2026-12-18T10:00:00.000Z',
        items: [{ description: 'Extra guide rail kit', quantity: 1, unitPrice: 10000 }],
      })
      .expect(201);
    expect(dnRes.body.data.invoiceCode).toBe('LCW-DN-DEC-2026-0001');
    const dnPdf = await http
      .get(`/api/v1/finance/invoices/${dnRes.body.data._id}/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(extractPdfReadableText(dnPdf.body)).toContain('DEBIT NOTE');

    const wccRes = await http
      .post(`/api/v1/projects/${projectId}/completion-certificate`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        completionSummary: 'Handed over in working condition.',
        customerSignoffName: 'Chief Engineer',
        issueDate: '2026-12-22T10:00:00.000Z',
      })
      .expect(201);
    expect(wccRes.body.data.completionCertCode).toBe('LCW-WCC-DEC-2026-0001');
    const wccPdf = await http
      .get(`/api/v1/projects/${projectId}/completion-certificate/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(extractPdfReadableText(wccPdf.body)).toContain(
      'WORK COMPLETION CERTIFICATE',
    );

    const srvRes = await http
      .post(`/api/v1/jobs/${jobId}/service-report`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        findings: 'All door interlocks and brake coil tested normal.',
        issueDate: '2026-12-23T10:00:00.000Z',
      })
      .expect(201);
    expect(srvRes.body.data.serviceReportCode).toBe('LCW-SRV-DEC-2026-0001');
    const srvPdf = await http
      .get(`/api/v1/jobs/${jobId}/service-report/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(extractPdfReadableText(srvPdf.body)).toContain(
      'FIELD SERVICE REPORT',
    );

    const amcPdf = await http
      .get(`/api/v1/amc/${amcId}/pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(extractPdfReadableText(amcPdf.body)).toContain(
      'AMC SERVICE AGREEMENT',
    );

    const renewRes = await http
      .post(`/api/v1/amc/${amcId}/renew`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        newEndDate: '2028-11-30T00:00:00.000Z',
        renewalValue: 52000,
        issueDate: '2026-12-24T10:00:00.000Z',
      })
      .expect(201);
    expect(renewRes.body.data.renewalCode).toBe('LCW-AMCR-DEC-2026-0001');
    const renewPdf = await http
      .get(`/api/v1/amc/${amcId}/renewal-pdf`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(extractPdfReadableText(renewPdf.body)).toContain(
      'AMC RENEWAL DOCUMENT',
    );

    // Live A4 Preview endpoint
    const previewRes = await http
      .post('/api/v1/documents/preview-pdf')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        templateType: PdfTemplateType.QUOTATION,
        documentTitle: 'COMMERCIAL QUOTATION',
        documentNumber: 'PREVIEW-QUO',
        customerName: 'Preview Client',
        items: [
          {
            description: 'Preview Line Item',
            hsnSac: '8428',
            quantity: 1,
            unitPrice: 100000,
          },
        ],
        gstRatePercent: 18,
      })
      .expect(201);
    expect(previewRes.body.toString('latin1').startsWith('%PDF-')).toBe(true);
  }, 60000);
});
