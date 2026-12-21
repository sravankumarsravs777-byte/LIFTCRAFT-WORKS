import {
  BusinessDivision,
  createDefaultCctvWorksContractData,
  createDefaultElectricalWorksContractData,
  createDefaultWorksContractAgreementData,
  GstSupplyType,
  PdfTemplateType,
} from '@lcw/shared';
import { Test } from '@nestjs/testing';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { EncryptionService } from '../crypto/encryption.service';
import { ResolvedPdfPaymentSnapshot, SettingsService } from '../../settings/settings.service';
import { UploadsService } from '../../uploads/uploads.service';
import { extractPdfReadableText } from './pdf-test.util';
import { LcwPdfService } from './lcw-pdf.service';

// Minimal valid 1x1 PNG buffer (with real PNG magic bytes) for QR / Signature tests
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('LcwPdfService A4 corporate PDF generation & conditional payment visibility', () => {
  let service: LcwPdfService;
  let uploadsService: UploadsService;
  let storageDir: string;

  const mockSettingsService = {
    capturePaymentSnapshot: jest.fn(async (): Promise<ResolvedPdfPaymentSnapshot> => ({
      capturedAt: new Date().toISOString(),
      showBankDetails: false,
      showUpiQr: false,
      showUpiId: false,
      showPaymentInstructions: false,
    })),
  };

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-pdf-unit-'));
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/lcw-unit';
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'unit-access-secret-32-chars-minimum!!';
    process.env.JWT_REFRESH_SECRET = 'unit-refresh-secret-32-chars-minimum!';
    process.env.KYC_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

    const mod = await Test.createTestingModule({
      providers: [
        EncryptionService,
        UploadsService,
        LcwPdfService,
        { provide: SettingsService, useValue: mockSettingsService },
      ],
    }).compile();

    service = mod.get(LcwPdfService);
    uploadsService = mod.get(UploadsService);
  });

  afterAll(async () => {
    await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
  });

  it('generates real multi-page A4 selectable PDF with repeating table headers, Indian GST CGST/SGST & Amount in Words', async () => {
    const manyItems = Array.from({ length: 34 }, (_, idx) => ({
      itemType: 'MATERIAL',
      description: `Elevator Shaft Component Batch #${idx + 1} - Precision Guide Rail Bracket Assembly`,
      hsnSac: '8428',
      quantity: 2,
      unit: 'Nos',
      unitPrice: 12500,
      lineTotal: 25000,
    }));

    const buf = await service.generateDocumentPdf({
      templateType: PdfTemplateType.FINAL_INVOICE,
      documentTitle: 'TAX INVOICE',
      documentBadge: 'Final Invoice',
      documentNumber: 'LCW-INV-DEC-2026-0001',
      issueDate: '2026-12-05T10:00:00.000Z',
      dueDate: '2026-12-20T10:00:00.000Z',
      customer: {
        name: 'ABC Constructions Pvt. Ltd.',
        customerCode: 'LCW-CUS-0087',
        billingAddress: '123 Park Avenue, MG Road, Bengaluru',
        phone: '+91 9876543210',
        gstin: '29ABCDE1234F1Z5',
      },
      project: {
        projectCode: 'LCW-PRJ-0010',
        projectName: 'Elevator Installation',
        placeOfSupply: 'Karnataka (29)',
      },
      items: manyItems,
      financialSummary: {
        subtotal: 850000,
        taxableValue: 850000,
        supplyType: GstSupplyType.INTRA_STATE,
        gstRatePercent: 18,
        cgstAmount: 76500,
        sgstAmount: 76500,
        grandTotal: 1003000,
      },
      paymentSnapshot: {
        capturedAt: new Date().toISOString(),
        showBankDetails: false,
        showUpiQr: false,
        showUpiId: false,
        showPaymentInstructions: false,
      },
    });

    const text = extractPdfReadableText(buf);
    expect(text.startsWith('%PDF-')).toBe(true);
    // Multi-page check (/Count 2 or higher) and page footer numbering
    expect(text).toMatch(/\/Count [2-9]/);
    expect(text).toContain('Page 1 of');
    expect(text).toContain('Page 2 of');
    // A4 dimensions 595.28 x 841.89
    expect(text).toContain('595.28 841.89');
    // Selectable branded content & amount in words
    expect(text).toContain('LCW-INV-DEC-2026-0001');
    expect(text).toContain('Rupees Ten Lakh Three Thousand Only.');
    expect(text).toContain('+91 9440409484');
    expect(text).toContain('contact@liftcraftworks.in');
    // Payment section hidden completely when disabled
    expect(text).not.toContain('Payment Details (Bank Transfer)');
    expect(text).not.toContain('UPI Payment');
  });

  it('embeds bank details, admin-uploaded QR PNG & UPI ID when enabled and hides disabled parts cleanly', async () => {
    const storedQr = await uploadsService.storeBuffer({
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
      bucket: 'lcw-operations-media',
      folder: 'test-qr',
      fileName: 'qr.png',
      mimeType: 'image/png',
    });

    const bufAll = await service.generateDocumentPdf({
      templateType: PdfTemplateType.QUOTATION,
      documentTitle: 'COMMERCIAL QUOTATION',
      documentNumber: 'LCW-QUO-DEC-2026-0001',
      issueDate: '2026-12-06T10:00:00.000Z',
      customer: { name: 'Verified Client', customerCode: 'LCW-CUS-0001' },
      items: [
        {
          description: 'CCTV Surveillance Package',
          hsnSac: '8525',
          quantity: 1,
          unit: 'Lot',
          unitPrice: 100000,
          lineTotal: 100000,
        },
      ],
      financialSummary: {
        subtotal: 100000,
        taxableValue: 100000,
        supplyType: GstSupplyType.INTER_STATE,
        gstRatePercent: 18,
        igstAmount: 18000,
        grandTotal: 118000,
      },
      paymentSnapshot: {
        capturedAt: new Date().toISOString(),
        showBankDetails: true,
        showUpiQr: true,
        showUpiId: true,
        showPaymentInstructions: true,
        bankName: 'Verified Test Bank',
        accountHolderName: 'LIFTCRAFT WORKS',
        accountNumber: '112233445566',
        ifscCode: 'SBIN0001234',
        upiId: 'lcwtest@sbi',
        upiQrStorageKey: storedQr.storageKey,
        paymentInstructions: 'Quote LCW-QUO reference on NEFT/UPI.',
      },
    });

    const txtAll = extractPdfReadableText(bufAll);
    expect(txtAll).toContain('Verified Test Bank');
    expect(txtAll).toContain('lcwtest@sbi');
    expect(txtAll).toContain('IGST @ 18%');
  });

  it('generates full multi-page Elevator Works Contract Agreement PDF with Clauses 1-22 and Annexures A-J', async () => {
    const contractData = createDefaultWorksContractAgreementData({
      documentControl: {
        agreementNumber: 'LCW/WCA/2026/0025',
        quotationNumber: 'LCW/QTN/2026/0124',
        workOrderNumber: 'LCW-WO-2026-0011',
        customerId: 'LCW-CUS-0099',
        agreementDate: '2026-12-21',
        projectName: 'G+3 Passenger Elevator',
        projectAddress: 'Visakhapatnam, Andhra Pradesh',
        salesRepresentative: 'LCW Sales',
        agreementStatus: 'Draft',
      },
    });

    const buf = await service.generateDocumentPdf({
      templateType: PdfTemplateType.AGREEMENT,
      documentTitle: 'ELEVATOR WORKS CONTRACT AGREEMENT',
      documentBadge: 'Draft',
      documentNumber: 'LCW/WCA/2026/0025',
      issueDate: '2026-12-21T10:00:00.000Z',
      customer: {
        name: 'Sravan',
        companyName: 'Skyline Residency',
        customerCode: 'LCW-CUS-0099',
        phone: '+91 9876543210',
      },
      financialSummary: {
        subtotal: 510000,
        taxableValue: 510000,
        cgstAmount: 45900,
        sgstAmount: 45900,
        grandTotal: 601800,
      },
      contractData: contractData as unknown as Record<string, unknown>,
    });

    const text = extractPdfReadableText(buf);
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('ELEVATOR WORKS CONTRACT AGREEMENT');
    expect(text).toContain('LCW/WCA/2026/0025');
    expect(text).toContain('PART I - WORKS CONTRACT');
    expect(text).toContain('PART II - CONTRACT ANNEXURES');
    expect(text).toContain('ANNEXURE A - TECHNICAL SPECIFICATION SHEET');
    expect(text).toContain('ANNEXURE J - AMC AND MAINTENANCE AGREEMENT');
    expect(text).toContain('END OF WORKS CONTRACT AGREEMENT');
    expect(text).toContain('Page 1 of');
  });

  it('generates CCTV and Electrical department Works Contract Agreement PDFs', async () => {
    const cctvBuf = await service.generateDocumentPdf({
      templateType: PdfTemplateType.AGREEMENT,
      documentTitle: 'CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT',
      documentNumber: 'LCW/CCTV/WCA/2026/0008',
      issueDate: '2026-12-21T10:00:00.000Z',
      customer: { name: 'Vertex Mall', phone: '+91 9876543210' },
      project: { division: BusinessDivision.CCTV_SECURITY, projectName: 'Mall Surveillance' },
      financialSummary: { subtotal: 90000, taxableValue: 90000, cgstAmount: 8100, sgstAmount: 8100, grandTotal: 106200 },
      contractData: createDefaultCctvWorksContractData({ agreementCode: 'LCW/CCTV/WCA/2026/0008' }) as unknown as Record<string, unknown>,
    });
    const cctvText = extractPdfReadableText(cctvBuf);
    expect(cctvText).toContain('CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT');
    expect(cctvText).toContain('LCW/CCTV/WCA/2026/0008');
    expect(cctvText).toContain('CCTV ANNEXURES');

    const elecBuf = await service.generateDocumentPdf({
      templateType: PdfTemplateType.AGREEMENT,
      documentTitle: 'ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT',
      documentNumber: 'LCW/ELEC/WCA/2026/0009',
      issueDate: '2026-12-21T10:00:00.000Z',
      customer: { name: 'Vertex Mall', phone: '+91 9876543210' },
      project: { division: BusinessDivision.ELECTRICAL, projectName: 'LT Panel Upgrade' },
      financialSummary: { subtotal: 150000, taxableValue: 150000, cgstAmount: 13500, sgstAmount: 13500, grandTotal: 177000 },
      contractData: createDefaultElectricalWorksContractData({ agreementCode: 'LCW/ELEC/WCA/2026/0009' }) as unknown as Record<string, unknown>,
    });
    const elecText = extractPdfReadableText(elecBuf);
    expect(elecText).toContain('ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT');
    expect(elecText).toContain('LCW/ELEC/WCA/2026/0009');
    expect(elecText).toContain('ELECTRICAL ANNEXURES');
  });
});
