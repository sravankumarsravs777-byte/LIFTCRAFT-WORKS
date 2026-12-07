import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  AgreementStatus,
  AgreementType,
  BusinessDivision,
  DocumentCategory,
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  QuotationItemType,
  QuotationStatus,
  UserRole,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Phase 8 Complete Financial Suite & Monthly Numbering (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const ADMIN_MOBILE = '9876500099';
  const ADMIN_PASS = 'LcwPhase8Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase8-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase8-access-secret-32-chars-minimum!';
    process.env.JWT_REFRESH_SECRET = 'phase8-refresh-secret-32-chars-minimum';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase8 Finance Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase8-admin@liftcraftworks.test';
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

  it('validates manual inline quotation/invoice, drafts non-consumption, monthly reset, cancellation retention, agreements, advance->milestone->final Rs.5L flow, refunds, documents & RBAC', async () => {
    const http = request(app.getHttpServer());

    const loginRes = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: ADMIN_MOBILE, password: ADMIN_PASS })
      .expect(201);
    const adminToken = loginRes.body.data.accessToken as string;

    // Create EMPLOYEE user to check RBAC restrictions on financial docs
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Sales Exec RBAC',
        mobile: '9876500303',
        password: 'EmpPass!2026',
        roleName: UserRole.EMPLOYEE,
        department: 'Sales',
      })
      .expect(201);

    // Verify Employee cannot write finance invoices/advances or agreements (403)
    const empLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: '9876500303', password: 'EmpPass!2026' })
      .expect(201);
    const empToken = empLogin.body.data.accessToken as string;
    await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${empToken}`)
      .send({})
      .expect(403);
    await http
      .post('/api/v1/agreements')
      .set('Authorization', `Bearer ${empToken}`)
      .send({})
      .expect(403);

    // 1. Manual Quotation with INLINE new customer (no lead/project/PO required), + ADDITIONAL item type
    const manualQuoDraft = await http
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newCustomer: {
          name: 'Arjun Developers',
          companyName: 'Arjun Infra Pvt Ltd',
          primaryMobile: '9876540001',
          gstNumber: '36AABCA1234F1Z5',
        },
        title: 'Commercial Goods Lift Supply & Commissioning',
        projectDescription: '2000kg Freight Elevator G+4',
        division: BusinessDivision.LIFTS_ELEVATORS,
        discountPercent: 0,
        gstRatePercent: 18,
        termsAndConditions: '50% advance, 50% commissioning',
        items: [
          {
            itemType: QuotationItemType.MATERIAL,
            description: '2000kg Goods Lift Hardware',
            quantity: 1,
            unitPrice: 400000,
          },
          {
            itemType: QuotationItemType.ADDITIONAL,
            description: 'Scaffolding & crane rigging',
            quantity: 1,
            unitPrice: 25000,
          },
        ],
      })
      .expect(201);
    // Draft must NOT consume issued monthly sequence number
    expect(manualQuoDraft.body.data.quotationCode).toMatch(/^DRAFT-QUO-/);
    expect(manualQuoDraft.body.data.additionalSubtotal).toBe(25000);
    expect(manualQuoDraft.body.data.subtotal).toBe(425000);

    // Send Quotation for DEC-2026 -> receives LCW-QUO-DEC-2026-0001
    const quoId = manualQuoDraft.body.data._id as string;
    const customerId = manualQuoDraft.body.data.customerId._id as string;
    const sentQuo = await http
      .post(`/api/v1/quotations/${quoId}/send`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ issueDate: '2026-12-10T10:00:00.000Z' })
      .expect(201);
    expect(sentQuo.body.data.quotationCode).toBe('LCW-QUO-DEC-2026-0001');

    await http
      .post(`/api/v1/quotations/${quoId}/viewed`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    const acceptedQuo = await http
      .post(`/api/v1/quotations/${quoId}/accept`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'Customer e-signed quote' })
      .expect(201);
    expect(acceptedQuo.body.data.status).toBe(QuotationStatus.ACCEPTED);

    // 2. Create Rs. 5,00,000 Project & Agreement (Draft -> Issue -> Upload PDF -> Signed)
    const projRes = await http
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        title: 'Arjun Infra Elevator Contract 5L',
        division: BusinessDivision.LIFTS_ELEVATORS,
        budget: 500000,
      })
      .expect(201);
    const projectId = projRes.body.data._id as string;

    const agrDraft = await http
      .post('/api/v1/agreements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        projectId,
        agreementType: AgreementType.ELEVATOR_INSTALLATION,
        title: 'Elevator Installation Agreement',
        contractValue: 500000,
        paymentTerms: '1L Advance, 1.5L M1, 1.5L M2, 1L Final',
        customerSignatureName: 'Arjun Reddy',
        companySignatoryName: 'Director LCW',
        issueImmediately: false,
      })
      .expect(201);
    expect(agrDraft.body.data.agreementCode).toMatch(/^DRAFT-AGR-/);

    const agrId = agrDraft.body.data._id as string;
    const issuedAgr = await http
      .post(`/api/v1/agreements/${agrId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ issueDate: '2026-12-02T09:00:00.000Z' })
      .expect(201);
    expect(issuedAgr.body.data.agreementCode).toBe('LCW-AGR-DEC-2026-0001');
    expect(issuedAgr.body.data.status).toBe(AgreementStatus.SIGNED);

    // Upload signed PDF to Agreement + check Agreement PDF download
    const fakePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const uploadAgrRes = await http
      .post(`/api/v1/agreements/${agrId}/upload-pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', fakePdf, 'signed-agreement.pdf')
      .field('note', 'Signed scan')
      .expect(201);
    expect(uploadAgrRes.body.data.versions).toHaveLength(1);

    const agrPdfRes = await http
      .get(`/api/v1/agreements/${agrId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(agrPdfRes.headers['content-type']).toContain('application/pdf');

    // Upload Document to Central Repository + add version + get signed URL
    const docUpload = await http
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', fakePdf, 'completion-cert-v1.pdf')
      .field('category', DocumentCategory.WORK_COMPLETION_CERTIFICATE)
      .field('title', 'Work Completion Certificate')
      .field('customerId', customerId)
      .field('projectId', projectId)
      .expect(201);
    const docId = docUpload.body.data._id as string;
    await http
      .post(`/api/v1/documents/${docId}/versions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', fakePdf, 'completion-cert-v2.pdf')
      .field('note', 'Signed by inspector')
      .expect(201);
    const signedUrlRes = await http
      .get(`/api/v1/documents/${docId}/signed-url?version=2`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(signedUrlRes.body.data.signedPath).toContain('/api/v1/uploads/signed/');

    // 3. Rs. 5,00,000 Customer Financial Flow:
    //    Advance: Rs. 1,00,000 -> M1: Rs. 1,50,000 -> M2: Rs. 1,50,000 -> Final: Rs. 1,00,000
    const advRes = await http
      .post('/api/v1/finance/advances')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        projectId,
        agreementId: agrId,
        title: 'Mobilization Advance (20%)',
        agreedContractValue: 500000,
        advancePercent: 20,
        taxTreatment: AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER,
        gstRatePercent: 0,
        requestDate: '2026-12-03T10:00:00.000Z',
        issueImmediately: true,
      })
      .expect(201);
    const advanceId = advRes.body.data._id as string;
    expect(advRes.body.data.advanceCode).toBe('LCW-ADV-DEC-2026-0001');
    expect(advRes.body.data.totalPayableAmount).toBe(100000);

    // Pay Advance -> LCW-RCP-DEC-2026-0001 + Advance PDF
    const advPayRes = await http
      .post(`/api/v1/finance/advances/${advanceId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 100000,
        method: PaymentMethod.UPI,
        referenceNumber: 'UPI-ADV-100K',
        paidAt: '2026-12-04T11:00:00.000Z',
      })
      .expect(201);
    expect(advPayRes.body.data.payment.receiptCode).toBe('LCW-RCP-DEC-2026-0001');
    expect(advPayRes.body.data.advance.status).toBe(AdvanceStatus.PAID);

    // Advance PDF check
    await http
      .get(`/api/v1/finance/advances/${advanceId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Receipt PDF check
    const rcpId = advPayRes.body.data.payment._id as string;
    await http
      .get(`/api/v1/finance/payments/${rcpId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Milestone 1: Rs. 1,50,000 & Milestone 2: Rs. 1,50,000
    const m1Res = await http
      .post(`/api/v1/finance/projects/${projectId}/milestone-invoice`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        milestoneLabel: 'First Milestone - Material Delivery',
        milestonePercent: 30,
        gstRatePercent: 0,
        issueDate: '2026-12-05T10:00:00.000Z',
      })
      .expect(201);
    expect(m1Res.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0001');
    expect(m1Res.body.data.grandTotal).toBe(150000);

    const m2Res = await http
      .post(`/api/v1/finance/projects/${projectId}/milestone-invoice`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        milestoneLabel: 'Second Milestone - Mechanical Erection',
        amount: 150000,
        gstRatePercent: 0,
        issueDate: '2026-12-06T10:00:00.000Z',
      })
      .expect(201);
    expect(m2Res.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0002');

    // Pay M1 in two partial instalments & pay M2 in full
    const m1Id = m1Res.body.data._id as string;
    const m2Id = m2Res.body.data._id as string;
    await http
      .post(`/api/v1/finance/invoices/${m1Id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 50000, method: PaymentMethod.CASH, paidAt: '2026-12-07T10:00:00.000Z' })
      .expect(201);
    await http
      .post(`/api/v1/finance/invoices/${m1Id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 100000, method: PaymentMethod.CHEQUE, paidAt: '2026-12-08T10:00:00.000Z' })
      .expect(201);
    await http
      .post(`/api/v1/finance/invoices/${m2Id}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 150000, method: PaymentMethod.BANK_TRANSFER, paidAt: '2026-12-09T10:00:00.000Z' })
      .expect(201);

    // Final Invoice: Rs. 5,00,000 - (1,50,000 + 1,50,000 invoices + 1,00,000 advance) = Rs. 1,00,000!
    const finalRes = await http
      .post(`/api/v1/finance/projects/${projectId}/final-invoice`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        billingMode: 'CUMULATIVE_SUMMARY',
        gstRatePercent: 0,
        issueDate: '2026-12-12T10:00:00.000Z',
      })
      .expect(201);
    expect(finalRes.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0003');
    expect(finalRes.body.data.priorBilledAmount).toBe(300000);
    expect(finalRes.body.data.advanceCreditedAmount).toBe(100000);
    expect(finalRes.body.data.grandTotal).toBe(100000);

    // Prevent duplicate final invoice!
    await http
      .post(`/api/v1/finance/projects/${projectId}/final-invoice`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gstRatePercent: 0 })
      .expect(400);

    // Verify Project Financial Summary BEFORE paying final Rs. 1,00,000
    const projSummaryRes = await http
      .get(`/api/v1/finance/projects/${projectId}/summary`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(projSummaryRes.body.data.originalContractValue).toBe(500000);
    expect(projSummaryRes.body.data.advanceInvoiced).toBe(100000);
    expect(projSummaryRes.body.data.advanceReceived).toBe(100000);
    expect(projSummaryRes.body.data.progressInvoices).toBe(300000);
    expect(projSummaryRes.body.data.finalInvoice).toBe(100000);
    expect(projSummaryRes.body.data.totalInvoiced).toBe(400000);
    expect(projSummaryRes.body.data.totalReceived).toBe(400000);
    expect(projSummaryRes.body.data.contractBalanceRemaining).toBe(100000);

    // 4. Draft vs Issued + Cancellation Number Retention + Credit/Debit Notes + Monthly Reset
    const draftInv = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        invoiceType: InvoiceType.MANUAL_TAX,
        status: InvoiceStatus.DRAFT,
        items: [
          {
            itemType: QuotationItemType.SERVICE,
            description: 'Standalone Inspection',
            quantity: 1,
            unitPrice: 10000,
          },
        ],
        gstRatePercent: 18,
      })
      .expect(201);
    expect(draftInv.body.data.invoiceCode).toMatch(/^DRAFT-INV-/);
    const draftInvId = draftInv.body.data._id as string;

    // Draft is editable
    const editedDraft = await http
      .patch(`/api/v1/finance/invoices/${draftInvId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            itemType: QuotationItemType.SERVICE,
            description: 'Standalone Safety Audit',
            quantity: 1,
            unitPrice: 20000,
          },
        ],
        gstRatePercent: 18,
      })
      .expect(200);
    expect(editedDraft.body.data.grandTotal).toBe(23600);

    // Issue in DEC-2026 -> gets 0004 (draft did not waste any number)
    const issuedManual = await http
      .post(`/api/v1/finance/invoices/${draftInvId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ issueDate: '2026-12-15T10:00:00.000Z' })
      .expect(201);
    expect(issuedManual.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0004');

    // Issued invoice cannot be silently overwritten via PATCH
    await http
      .patch(`/api/v1/finance/invoices/${draftInvId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Silent tamper' })
      .expect(400);

    // Credit Note gets LCW-CN-DEC-2026-0001
    const crnRes = await http
      .post(`/api/v1/finance/invoices/${draftInvId}/credit-note`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        issueDate: '2026-12-16T10:00:00.000Z',
        items: [
          {
            itemType: QuotationItemType.SERVICE,
            description: 'Fee rebate',
            quantity: 1,
            unitPrice: 2000,
          },
        ],
      })
      .expect(201);
    expect(crnRes.body.data.invoiceCode).toBe('LCW-CN-DEC-2026-0001');

    // Cancel retains original number LCW-INV-DEC-2026-0004; next DEC invoice is 0005; JAN-2027 resets to 0001!
    const cancelledRes = await http
      .post(`/api/v1/finance/invoices/${draftInvId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Scope replaced by AMC' })
      .expect(201);
    expect(cancelledRes.body.data.status).toBe(InvoiceStatus.CANCELLED);
    expect(cancelledRes.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0004');

    const decNext = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newCustomer: {
          name: 'Standalone Cash Client',
          primaryMobile: '9876540002',
        },
        issueDate: '2026-12-20T10:00:00.000Z',
        items: [
          {
            description: 'Emergency Callout',
            quantity: 1,
            unitPrice: 5000,
          },
        ],
        gstRatePercent: 0,
      })
      .expect(201);
    expect(decNext.body.data.invoiceCode).toBe('LCW-INV-DEC-2026-0005');

    const janReset = await http
      .post('/api/v1/finance/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerId,
        issueDate: '2027-01-02T10:00:00.000Z',
        items: [
          {
            description: 'January Service Charge',
            quantity: 1,
            unitPrice: 5000,
          },
        ],
        gstRatePercent: 0,
      })
      .expect(201);
    expect(janReset.body.data.invoiceCode).toBe('LCW-INV-JAN-2027-0001');

    // 5. Payment + Refund updates invoice & customer statement accurately
    const janId = janReset.body.data._id as string;
    const janPay = await http
      .post(`/api/v1/finance/invoices/${janId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 5000,
        method: PaymentMethod.BANK_TRANSFER,
        paidAt: '2027-01-03T10:00:00.000Z',
      })
      .expect(201);
    const janPayId = janPay.body.data.payment._id as string;

    await http
      .post(`/api/v1/finance/payments/${janPayId}/refund`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 5000,
        method: PaymentMethod.BANK_TRANSFER,
        refundReason: 'Duplicate transfer reversed',
        paidAt: '2027-01-04T10:00:00.000Z',
      })
      .expect(201);

    const refreshedJan = await http
      .get(`/api/v1/finance/invoices/${janId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(refreshedJan.body.data.status).toBe(InvoiceStatus.REFUNDED);
    expect(refreshedJan.body.data.paidAmount).toBe(0);
    expect(refreshedJan.body.data.balanceDue).toBe(5000);

    const stmtRes = await http
      .get(`/api/v1/finance/customers/${customerId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(stmtRes.body.data.totalRefunded).toBe(5000);
  }, 60000);
});
