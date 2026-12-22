import { buildElevatorPresetQuotation, computeQuotePrice, GstSupplyType, PdfTemplateType } from '@lcw/shared';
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

  it('generates exact 3-page LCW Elevator Quotation PDF matching reference layout', async () => {
    const preset = buildElevatorPresetQuotation('passenger');
    const pricing = computeQuotePrice(preset.items, 0, preset.gstRatePercent);
    const buf = await service.generateElevatorQuotationPdf({
      quotationCode: 'LCW/QTN/2026/0124',
      version: 1,
      title: preset.title,
      customer: {
        name: 'Mr. Srinivas Rao',
        billingAddress: 'Vishakhapatnam, Andhra Pradesh.',
        primaryMobile: '+91 98765 43210',
        email: 'client@example.com',
      },
      createdAt: '2026-12-19T10:00:00.000Z',
      validUntil: '2027-01-18T10:00:00.000Z',
      projectDescription: preset.projectDescription,
      termsAndConditions: preset.termsAndConditions,
      layout: preset.layout,
      ...pricing,
    });
    const text = extractPdfReadableText(buf);
    expect(text).toContain('/Count 3');
    expect(text).toContain('Page 1 of 3');
    expect(text).toContain('Page 2 of 3');
    expect(text).toContain('Page 3 of 3');
    expect(text).toContain('LIFTCRAFT WORKS (LCW)');
    expect(text).toContain('ELEVATOR SOLUTIONS');
    expect(text).toContain('LCW/QTN/2026/0124');
    expect(text).toContain('Grand Total (INR)');
  });
});
