import { Injectable, Logger } from '@nestjs/common';
import {
  amountInWordsInr,
  AgreementType,
  GstSupplyType,
  LCW_BRAND,
  PdfTemplateType,
} from '@lcw/shared';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import { SettingsService } from '../settings/settings.service';
import { UploadsService } from '../uploads/uploads.service';

export interface AgreementPdfSectionInput {
  key: string;
  order: number;
  title: string;
  enabled: boolean;
  clauses: string[];
}

export interface AgreementPdfRenderInput {
  agreementCode: string;
  isDraft?: boolean;
  isManual?: boolean;
  agreementType: AgreementType | string;
  title: string;
  status: string;
  agreementDate?: Date | string;
  startDate?: Date | string;
  endDate?: Date | string;
  installationAddress?: string;
  projectDescription?: string;
  scopeOfWork?: string;
  warrantyPeriod?: string;
  specialNotes?: string;
  customer: {
    name: string;
    companyName?: string;
    customerCode?: string;
    mobile?: string;
    email?: string;
    gstNumber?: string;
    billingAddress?: string;
  };
  project?: {
    projectCode?: string;
    title?: string;
    location?: string;
  };
  quotationCode?: string;
  items?: Array<{
    description: string;
    specification?: string;
    hsnSac?: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discountPercent?: number;
    discountAmount?: number;
    gstPercent?: number;
    taxableAmount?: number;
    gstAmount?: number;
    lineTotal: number;
  }>;
  supplyType?: GstSupplyType | string;
  taxInclusive?: boolean;
  subtotal?: number;
  totalDiscount?: number;
  taxableAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalTax?: number;
  contractValue: number;
  advanceAmount?: number;
  balanceAmount?: number;
  paymentSchedule?: Array<{
    label: string;
    percentage?: number;
    amount: number;
    dueDate?: Date | string;
    status?: string;
    notes?: string;
  }>;
  cctvSpecs?: {
    hardwareSummary?: string;
    dvrNvrModel?: string;
    channels?: string;
    storageCapacity?: string;
    recordingRetentionDays?: string;
    cablingAndAccessories?: string;
    remoteViewingSetup?: string;
    cameras?: Array<{
      cameraNumber: string;
      cameraType: string;
      resolution: string;
      quantity: number;
      location: string;
      unitPrice: number;
      totalPrice: number;
    }>;
  };
  liftSpecs?: {
    scopeOfSupply?: string;
    civilWorkResponsibilities?: string;
    electricalRequirements?: string;
    deliverySchedule?: string;
    installationTimeline?: string;
    testingAndCommissioning?: string;
    safetyComplianceDocs?: string;
    lifts?: Array<{
      liftLabel: string;
      liftCategory: string;
      liftType: string;
      capacity: string;
      floors: string;
      stops: string;
      speed: string;
      doorType: string;
      machineAndController: string;
      technicalSpecs: string;
      materialsAndAccessories: string;
    }>;
  };
  electricalSpecs?: {
    scopeOfElectricalWork?: string;
    wiringSpecifications?: string;
    cableSpecifications?: string;
    switchesAndAccessories?: string;
    distributionBoards?: string;
    electricalPanels?: string;
    lightingAndFixtures?: string;
    earthingAndProtection?: string;
    labourSummary?: string;
    materialSummary?: string;
    testingAndInspection?: string;
    safetyResponsibilities?: string;
  };
  templateSnapshot?: {
    title?: string;
    subtitle?: string;
    footerText?: string;
    companyLogoStorageKey?: string;
    companyDetailsOverride?: {
      companyName?: string;
      tagline?: string;
      phone?: string;
      email?: string;
      website?: string;
      address?: string;
      gstin?: string;
    };
    sections?: AgreementPdfSectionInput[];
  };
  paymentTerms?: string;
  advanceTerms?: string;
  milestoneTerms?: string;
  warrantyConditions?: string;
  amcConditions?: string;
  termsAndConditions?: string;
  customerSignatureName?: string;
  customerDesignation?: string;
  customerSignedAt?: Date | string;
  customerSignatureStorageKey?: string;
  customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD' | 'VERIFIED_DIGITAL';
  customerVerificationMethod?: string;
  companySignatoryName?: string;
  companyDesignation?: string;
  companySignedAt?: Date | string;
}

const C = LCW_BRAND.PDF_COLORS;
const PAGE_W = 595.28; // A4 width (210 mm)
const PAGE_H = 841.89; // A4 height (297 mm)
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523.28 pt
const HEADER_BOTTOM_Y = 96;
const FOOTER_TOP_Y = 776;
const MAX_CONTENT_Y = FOOTER_TOP_Y - 14;

function formatInr(amount: number | undefined): string {
  const num = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateShort(input?: Date | string): string {
  if (!input) return '-';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function isSupportedPdfImage(buf?: Buffer): boolean {
  if (!buf || buf.length < 8) return false;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  return isPng || isJpeg;
}

@Injectable()
export class AgreementPdfService {
  private readonly logger = new Logger(AgreementPdfService.name);
  private cachedLogo?: Buffer;
  private cachedSymbolLogo?: Buffer;

  constructor(
    private readonly settingsService: SettingsService,
    private readonly uploadsService: UploadsService,
  ) {}

  private getDefaultLogoBuffer(): Buffer | undefined {
    if (this.cachedLogo) return this.cachedLogo;
    const candidates = [
      path.resolve(process.cwd(), 'assets/lcw-logo.png'),
      path.resolve(process.cwd(), 'backend/api/assets/lcw-logo.png'),
      path.resolve(process.cwd(), 'packages/shared/assets/brand/logo/lcw-logo-original.png'),
      path.resolve(process.cwd(), '../../packages/shared/assets/brand/logo/lcw-logo-original.png'),
      path.resolve(__dirname, '../../../assets/lcw-logo.png'),
      path.resolve(__dirname, '../../../../assets/lcw-logo.png'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        this.cachedLogo = fs.readFileSync(candidate);
        return this.cachedLogo;
      }
    }
    return undefined;
  }

  private getSymbolLogoBuffer(): Buffer | undefined {
    if (this.cachedSymbolLogo) return this.cachedSymbolLogo;
    const candidates = [
      path.resolve(process.cwd(), 'assets/lcw-logo-symbol.png'),
      path.resolve(process.cwd(), 'backend/api/assets/lcw-logo-symbol.png'),
      path.resolve(process.cwd(), 'packages/shared/assets/brand/logo/lcw-logo-symbol.png'),
      path.resolve(process.cwd(), '../../packages/shared/assets/brand/logo/lcw-logo-symbol.png'),
      path.resolve(__dirname, '../../../assets/lcw-logo-symbol.png'),
      path.resolve(__dirname, '../../../../assets/lcw-logo-symbol.png'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        this.cachedSymbolLogo = fs.readFileSync(candidate);
        return this.cachedSymbolLogo;
      }
    }
    return this.getDefaultLogoBuffer();
  }

  private drawPageWatermark(doc: PDFKit.PDFDocument) {
    const symbolBuf = this.getSymbolLogoBuffer();
    if (!symbolBuf) return;
    doc.save();
    doc.opacity(LCW_BRAND.WATERMARK_OPACITY.PDF);
    doc.image(symbolBuf, (PAGE_W - 210) / 2, (PAGE_H - 210) / 2, {
      fit: [210, 210],
      align: 'center',
      valign: 'center',
    });
    doc.restore();
  }

  private async safeReadAsset(storageKey?: string): Promise<Buffer | undefined> {
    if (!storageKey) return undefined;
    try {
      const buf = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        storageKey,
        false,
      );
      return isSupportedPdfImage(buf) ? buf : undefined;
    } catch {
      return undefined;
    }
  }

  private ensureSpace(doc: PDFKit.PDFDocument, requiredHeight: number): number {
    if (doc.y + requiredHeight > MAX_CONTENT_Y) {
      doc.addPage();
      doc.y = HEADER_BOTTOM_Y;
    }
    return doc.y;
  }

  private drawSectionHeading(
    doc: PDFKit.PDFDocument,
    title: string,
    accent: string = C.PRIMARY_BLUE,
  ) {
    this.ensureSpace(doc, 28);
    const y = doc.y;
    doc.save();
    doc.rect(MARGIN_X, y, 4, 15).fill(accent);
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(title.toUpperCase(), MARGIN_X + 10, y + 2, {
        width: CONTENT_W - 14,
      });
    doc
      .lineWidth(0.75)
      .moveTo(MARGIN_X, y + 18)
      .lineTo(PAGE_W - MARGIN_X, y + 18)
      .stroke('#DCE6F1');
    doc.restore();
    doc.y = y + 24;
  }

  private drawKeyValueGrid(
    doc: PDFKit.PDFDocument,
    entries: Array<{ label: string; value?: string | number }>,
  ) {
    const clean = entries.filter(
      (e) => e.value !== undefined && String(e.value).trim() !== '',
    );
    if (clean.length === 0) return;

    for (const item of clean) {
      const val = String(item.value).trim();
      const valH = doc.heightOfString(val, { width: CONTENT_W - 170 });
      const rowH = Math.max(18, valH + 8);
      this.ensureSpace(doc, rowH + 4);
      const y = doc.y;
      doc.save();
      doc.roundedRect(MARGIN_X, y, CONTENT_W, rowH, 3).fillAndStroke('#F8FAFC', '#E2E8F0');
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(item.label, MARGIN_X + 8, y + 5, { width: 145 });
      doc
        .fillColor('#334155')
        .font('Helvetica')
        .fontSize(8.5)
        .text(val, MARGIN_X + 160, y + 5, { width: CONTENT_W - 168 });
      doc.restore();
      doc.y = y + rowH + 3;
    }
    doc.y += 4;
  }

  private drawTableHeaderRow(
    doc: PDFKit.PDFDocument,
    cols: Array<{ label: string; w: number; align: 'left' | 'right' | 'center' }>,
  ) {
    const h = 22;
    this.ensureSpace(doc, h + 20);
    const y = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, y, CONTENT_W, h, 4).fill(C.NAVY);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.8);
    let x = MARGIN_X;
    for (const col of cols) {
      doc.text(col.label, x + 5, y + 7, { width: col.w - 10, align: col.align });
      x += col.w;
    }
    doc.restore();
    doc.y = y + h;
  }

  private drawPageHeader(
    doc: PDFKit.PDFDocument,
    logoBuf: Buffer | undefined,
    payload: AgreementPdfRenderInput,
  ) {
    const company = payload.templateSnapshot?.companyDetailsOverride;
    const companyName = company?.companyName || LCW_BRAND.COMPANY_NAME;
    const tagline = company?.tagline || LCW_BRAND.CONTACT.DIVISIONS_TAGLINE;
    const gstin = company?.gstin;
    const topY = 22;

    doc.save();
    if (logoBuf) {
      try {
        doc.image(logoBuf, MARGIN_X, topY, { height: 42 });
      } catch {
        // Fallback text badge if image decoding fails
      }
    }

    const leftTextX = logoBuf ? MARGIN_X + 122 : MARGIN_X;
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(companyName, leftTextX, topY + 2, { width: 225 });
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(tagline, leftTextX, topY + 18, { width: 235 });
    if (gstin) {
      doc
        .fillColor(C.GREY)
        .font('Helvetica')
        .fontSize(7.5)
        .text(`GSTIN: ${gstin}`, leftTextX, topY + 30, { width: 235 });
    }

    // Right agreement code badge
    const badgeW = 160;
    const badgeX = PAGE_W - MARGIN_X - badgeW;
    doc.roundedRect(badgeX, topY, badgeW, 44, 5).fillAndStroke('#F1F5F9', '#CBD5E1');
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(7)
      .text('SERVICE AGREEMENT', badgeX + 8, topY + 6, { width: badgeW - 16, align: 'right' });
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(payload.agreementCode, badgeX + 8, topY + 17, { width: badgeW - 16, align: 'right' });
    doc
      .fillColor(C.GREY)
      .font('Helvetica')
      .fontSize(7)
      .text(`Date: ${formatDateShort(payload.agreementDate || payload.startDate)}`, badgeX + 8, topY + 30, {
        width: badgeW - 16,
        align: 'right',
      });

    doc
      .lineWidth(1.2)
      .moveTo(MARGIN_X, HEADER_BOTTOM_Y - 12)
      .lineTo(PAGE_W - MARGIN_X, HEADER_BOTTOM_Y - 12)
      .stroke(C.NAVY);
    doc.restore();
  }

  private drawPageFooter(
    doc: PDFKit.PDFDocument,
    pageNum: number,
    totalPages: number,
    payload: AgreementPdfRenderInput,
  ) {
    const company = payload.templateSnapshot?.companyDetailsOverride;
    const phone = company?.phone || LCW_BRAND.CONTACT.MOBILE;
    const email = company?.email || LCW_BRAND.CONTACT.EMAIL;
    const website = company?.website || LCW_BRAND.CONTACT.WEBSITE;
    const footerText =
      payload.templateSnapshot?.footerText ||
      `${LCW_BRAND.COMPANY_NAME} • ${phone} • ${email}`;

    doc.save();
    const savedBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const barY = FOOTER_TOP_Y + 4;
    doc.roundedRect(MARGIN_X, barY, CONTENT_W, 20, 4).fill(C.NAVY);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(footerText, MARGIN_X + 10, barY + 6, {
        width: CONTENT_W - 120,
        lineBreak: false,
      });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(website, PAGE_W - MARGIN_X - 105, barY + 6, {
        width: 95,
        align: 'right',
        lineBreak: false,
      });

    const subY = barY + 25;
    doc
      .fillColor(C.GREY)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(`Page ${pageNum} of ${totalPages}`, MARGIN_X, subY, {
        width: 110,
        lineBreak: false,
      });
    const shortTitle =
      payload.title && payload.title.length > 48
        ? `${payload.title.slice(0, 45)}...`
        : payload.title;
    doc
      .font('Helvetica')
      .text(
        `${payload.agreementCode}  |  ${shortTitle}`,
        MARGIN_X + 110,
        subY,
        { width: CONTENT_W - 220, align: 'center', lineBreak: false },
      );
    doc
      .font('Helvetica')
      .text('A4 Print-Ready Copy', PAGE_W - MARGIN_X - 110, subY, {
        width: 110,
        align: 'right',
        lineBreak: false,
      });

    doc.page.margins.bottom = savedBottomMargin;
    doc.restore();
  }

  async generateAgreementPdf(payload: AgreementPdfRenderInput): Promise<Buffer> {
    const snapshot = await this.settingsService.capturePaymentSnapshot(
      PdfTemplateType.AGREEMENT,
    );

    const [customLogo, companySigBuf, companySealBuf, customerSigBuf] =
      await Promise.all([
        this.safeReadAsset(payload.templateSnapshot?.companyLogoStorageKey),
        this.safeReadAsset(snapshot.signatureStorageKey),
        this.safeReadAsset(snapshot.sealStorageKey),
        this.safeReadAsset(payload.customerSignatureStorageKey),
      ]);

    const logoBuf = customLogo || this.getDefaultLogoBuffer();

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: HEADER_BOTTOM_Y, bottom: 20, left: MARGIN_X, right: MARGIN_X },
      bufferPages: true,
      info: {
        Title: `${payload.agreementCode} - ${payload.title}`,
        Author: LCW_BRAND.COMPANY_NAME,
        Subject: String(payload.agreementType),
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));

    this.drawPageWatermark(doc);
    doc.on('pageAdded', () => this.drawPageWatermark(doc));

    doc.y = HEADER_BOTTOM_Y;

    // ───────────────────────────────────────────────────────────────
    // PAGE 1: EXECUTIVE BANNER, PARTIES & COMMERCIAL SNAPSHOT
    // ───────────────────────────────────────────────────────────────
    const bannerY = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, bannerY, CONTENT_W, 56, 6).fill(C.NAVY);
    doc
      .fillColor('#93C5FD')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(
        `${String(payload.agreementType).replace(/_/g, ' ')}${payload.isManual ? '  •  MANUAL ENTRY' : ''}${payload.isDraft ? '  •  DRAFT COPY' : ''}`,
        MARGIN_X + 14,
        bannerY + 10,
        { width: CONTENT_W - 28 },
      );
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(payload.title || 'Service Agreement', MARGIN_X + 14, bannerY + 24, {
        width: CONTENT_W - 140,
      });
    // Status pill
    doc.roundedRect(PAGE_W - MARGIN_X - 118, bannerY + 16, 104, 24, 4).fill(C.PRIMARY_BLUE);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(String(payload.status).replace(/_/g, ' '), PAGE_W - MARGIN_X - 114, bannerY + 24, {
        width: 96,
        align: 'center',
      });
    doc.restore();
    doc.y = bannerY + 66;

    // Two-column party block
    const partyY = doc.y;
    const halfW = (CONTENT_W - 12) / 2;
    const company = payload.templateSnapshot?.companyDetailsOverride;
    const companyLines = [
      company?.companyName || LCW_BRAND.COMPANY_NAME,
      company?.address || 'Hyderabad, Telangana, India',
      `Phone: ${company?.phone || LCW_BRAND.CONTACT.MOBILE}`,
      `Email: ${company?.email || LCW_BRAND.CONTACT.EMAIL}`,
      company?.gstin ? `GSTIN: ${company.gstin}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const custLines = [
      payload.customer.companyName
        ? `${payload.customer.name} (${payload.customer.companyName})`
        : payload.customer.name,
      payload.customer.customerCode ? `Customer ID: ${payload.customer.customerCode}` : '',
      payload.customer.mobile ? `Mobile: ${payload.customer.mobile}` : '',
      payload.customer.email ? `Email: ${payload.customer.email}` : '',
      payload.customer.gstNumber ? `GSTIN: ${payload.customer.gstNumber}` : '',
      payload.customer.billingAddress ? `Billing: ${payload.customer.billingAddress}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const boxH = Math.max(
      doc.heightOfString(companyLines, { width: halfW - 18 }) + 28,
      doc.heightOfString(custLines, { width: halfW - 18 }) + 28,
      86,
    );

    doc.save();
    doc.roundedRect(MARGIN_X, partyY, halfW, boxH, 5).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('FIRST PARTY (SERVICE PROVIDER)', MARGIN_X + 10, partyY + 8, { width: halfW - 20 });
    doc
      .fillColor(C.NAVY)
      .font('Helvetica')
      .fontSize(8.5)
      .text(companyLines, MARGIN_X + 10, partyY + 21, { width: halfW - 20 });

    const rightX = MARGIN_X + halfW + 12;
    doc.roundedRect(rightX, partyY, halfW, boxH, 5).fillAndStroke('#F8FAFC', '#CBD5E1');
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('SECOND PARTY (CUSTOMER)', rightX + 10, partyY + 8, { width: halfW - 20 });
    doc
      .fillColor(C.NAVY)
      .font('Helvetica')
      .fontSize(8.5)
      .text(custLines, rightX + 10, partyY + 21, { width: halfW - 20 });
    doc.restore();
    doc.y = partyY + boxH + 12;

    // Metadata & Project Summary
    this.drawSectionHeading(doc, 'Agreement & Project Metadata');
    this.drawKeyValueGrid(doc, [
      { label: 'Agreement Number', value: payload.agreementCode },
      { label: 'Agreement Date', value: formatDateShort(payload.agreementDate || payload.startDate) },
      { label: 'Start / End Date', value: `${formatDateShort(payload.startDate)}  to  ${formatDateShort(payload.endDate)}` },
      { label: 'Installation Site Address', value: payload.installationAddress || payload.project?.location },
      { label: 'Linked Project', value: payload.project?.projectCode ? `${payload.project.projectCode} - ${payload.project.title || ''}` : '' },
      { label: 'Linked Quotation', value: payload.quotationCode },
      { label: 'Warranty Period', value: payload.warrantyPeriod },
      { label: 'Project Description', value: payload.projectDescription },
      { label: 'Scope of Work', value: payload.scopeOfWork },
    ]);

    // Commercial Snapshot card
    this.drawSectionHeading(doc, 'Executive Financial Snapshot');
    this.drawKeyValueGrid(doc, [
      {
        label: 'GST Mode',
        value: `${String(payload.supplyType || GstSupplyType.INTRA_STATE).replace(/_/g, ' ')} (${payload.taxInclusive ? 'Tax Inclusive' : 'Tax Exclusive'})`,
      },
      { label: 'Subtotal / Taxable Value', value: `${formatInr(payload.subtotal ?? payload.contractValue)}  /  ${formatInr(payload.taxableAmount ?? payload.contractValue)}` },
      {
        label: 'GST Breakdown',
        value:
          payload.supplyType === GstSupplyType.INTER_STATE
            ? `IGST: ${formatInr(payload.igstAmount)}`
            : payload.supplyType === GstSupplyType.EXEMPT
              ? 'Exempt (Rs. 0.00)'
              : `CGST: ${formatInr(payload.cgstAmount)}  +  SGST: ${formatInr(payload.sgstAmount)}`,
      },
      { label: 'Total Contract Value', value: `${formatInr(payload.contractValue)}  (${amountInWordsInr(payload.contractValue)})` },
      { label: 'Advance / Balance Payable', value: `Advance: ${formatInr(payload.advanceAmount)}   |   Balance: ${formatInr(payload.balanceAmount ?? payload.contractValue - (payload.advanceAmount || 0))}` },
    ]);

    // ───────────────────────────────────────────────────────────────
    // SERVICE-SPECIFIC TECHNICAL SPECIFICATIONS
    // ───────────────────────────────────────────────────────────────
    if (payload.cctvSpecs) {
      this.drawSectionHeading(doc, 'CCTV & Surveillance Technical Specifications');
      this.drawKeyValueGrid(doc, [
        { label: 'Hardware Summary', value: payload.cctvSpecs.hardwareSummary },
        { label: 'DVR / NVR Model', value: payload.cctvSpecs.dvrNvrModel },
        { label: 'Channels', value: payload.cctvSpecs.channels },
        { label: 'Storage Capacity', value: payload.cctvSpecs.storageCapacity },
        { label: 'Recording Retention', value: payload.cctvSpecs.recordingRetentionDays },
        { label: 'Cabling & Accessories', value: payload.cctvSpecs.cablingAndAccessories },
        { label: 'Remote Viewing Setup', value: payload.cctvSpecs.remoteViewingSetup },
      ]);

      const cams = payload.cctvSpecs.cameras || [];
      if (cams.length > 0) {
        this.drawSectionHeading(doc, 'Camera Schedule');
        const camCols: Array<{ label: string; w: number; align: 'left' | 'right' | 'center' }> = [
          { label: 'Cam No.', w: 56, align: 'left' },
          { label: 'Camera Type', w: 92, align: 'left' },
          { label: 'Resolution', w: 66, align: 'left' },
          { label: 'Location', w: 125, align: 'left' },
          { label: 'Qty', w: 38, align: 'right' },
          { label: 'Unit Price', w: 72, align: 'right' },
          { label: 'Total', w: 74.28, align: 'right' },
        ];
        this.drawTableHeaderRow(doc, camCols);

        cams.forEach((cam, idx) => {
          const rowH = 22;
          if (doc.y + rowH > MAX_CONTENT_Y) {
            doc.addPage();
            doc.y = HEADER_BOTTOM_Y;
            this.drawTableHeaderRow(doc, camCols);
          }
          const ry = doc.y;
          doc.save();
          if (idx % 2 === 1) {
            doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill('#F8FAFC');
          }
          doc.fillColor('#1E293B').font('Helvetica').fontSize(8);
          let cx = MARGIN_X;
          const cells = [
            cam.cameraNumber || `CAM-${idx + 1}`,
            cam.cameraType || '-',
            cam.resolution || '-',
            cam.location || '-',
            String(cam.quantity ?? 1),
            formatInr(cam.unitPrice),
            formatInr(cam.totalPrice ?? (cam.quantity || 1) * (cam.unitPrice || 0)),
          ];
          camCols.forEach((col, cIdx) => {
            doc.text(cells[cIdx], cx + 5, ry + 7, { width: col.w - 10, align: col.align });
            cx += col.w;
          });
          doc
            .lineWidth(0.5)
            .moveTo(MARGIN_X, ry + rowH)
            .lineTo(PAGE_W - MARGIN_X, ry + rowH)
            .stroke('#E2E8F0');
          doc.restore();
          doc.y = ry + rowH;
        });
        doc.y += 10;
      }
    }

    if (payload.liftSpecs) {
      this.drawSectionHeading(doc, 'Lift & Elevator Technical Schedule');
      const lifts = payload.liftSpecs.lifts || [];
      lifts.forEach((lift, idx) => {
        this.drawSectionHeading(
          doc,
          `Lift Unit ${idx + 1}: ${lift.liftLabel || 'Elevator Unit'}`,
          C.NAVY,
        );
        this.drawKeyValueGrid(doc, [
          { label: 'Category & Type', value: `${lift.liftCategory || '-'}  |  ${lift.liftType || '-'}` },
          { label: 'Rated Capacity', value: lift.capacity },
          { label: 'Floors / Stops', value: `Floors: ${lift.floors || '-'}   |   Stops/Openings: ${lift.stops || '-'}` },
          { label: 'Speed & Door Type', value: `Speed: ${lift.speed || '-'}   |   Door: ${lift.doorType || '-'}` },
          { label: 'Machine & Controller', value: lift.machineAndController },
          { label: 'Technical Specifications', value: lift.technicalSpecs },
          { label: 'Materials & Accessories', value: lift.materialsAndAccessories },
        ]);
      });

      this.drawKeyValueGrid(doc, [
        { label: 'Scope of Supply', value: payload.liftSpecs.scopeOfSupply },
        { label: 'Civil Work Responsibilities', value: payload.liftSpecs.civilWorkResponsibilities },
        { label: 'Electrical Requirements', value: payload.liftSpecs.electricalRequirements },
        { label: 'Delivery Schedule', value: payload.liftSpecs.deliverySchedule },
        { label: 'Installation Timeline', value: payload.liftSpecs.installationTimeline },
        { label: 'Testing & Commissioning', value: payload.liftSpecs.testingAndCommissioning },
        { label: 'Safety & Compliance Docs', value: payload.liftSpecs.safetyComplianceDocs },
      ]);
    }

    if (payload.electricalSpecs) {
      this.drawSectionHeading(doc, 'Electrical Engineering & Installation Specifications');
      this.drawKeyValueGrid(doc, [
        { label: 'Scope of Electrical Work', value: payload.electricalSpecs.scopeOfElectricalWork },
        { label: 'Wiring Specifications', value: payload.electricalSpecs.wiringSpecifications },
        { label: 'Cable Specifications', value: payload.electricalSpecs.cableSpecifications },
        { label: 'Switches & Accessories', value: payload.electricalSpecs.switchesAndAccessories },
        { label: 'Distribution Boards', value: payload.electricalSpecs.distributionBoards },
        { label: 'Electrical Panels', value: payload.electricalSpecs.electricalPanels },
        { label: 'Lighting & Fixtures', value: payload.electricalSpecs.lightingAndFixtures },
        { label: 'Earthing & Protection', value: payload.electricalSpecs.earthingAndProtection },
        { label: 'Labour Summary', value: payload.electricalSpecs.labourSummary },
        { label: 'Material Summary', value: payload.electricalSpecs.materialSummary },
        { label: 'Testing & Inspection', value: payload.electricalSpecs.testingAndInspection },
        { label: 'Safety Responsibilities', value: payload.electricalSpecs.safetyResponsibilities },
      ]);
    }

    // ───────────────────────────────────────────────────────────────
    // LINE ITEMS & COMMERCIAL PRICING TABLE
    // ───────────────────────────────────────────────────────────────
    const items = payload.items || [];
    if (items.length > 0) {
      this.drawSectionHeading(doc, 'Bill of Materials, Equipment & Installation Pricing');
      const itemCols: Array<{ label: string; w: number; align: 'left' | 'right' | 'center' }> = [
        { label: '#', w: 24, align: 'center' },
        { label: 'Description & Specification', w: 185, align: 'left' },
        { label: 'Qty / Unit', w: 58, align: 'center' },
        { label: 'Rate', w: 68, align: 'right' },
        { label: 'Disc', w: 46, align: 'right' },
        { label: 'GST %', w: 46, align: 'right' },
        { label: 'Line Total', w: 96.28, align: 'right' },
      ];
      this.drawTableHeaderRow(doc, itemCols);

      items.forEach((item, idx) => {
        const descText = item.specification
          ? `${item.description}\n${item.specification}`
          : item.description;
        const textH = doc.heightOfString(descText, { width: itemCols[1].w - 10 });
        const rowH = Math.max(22, textH + 10);

        if (doc.y + rowH > MAX_CONTENT_Y) {
          doc.addPage();
          doc.y = HEADER_BOTTOM_Y;
          this.drawTableHeaderRow(doc, itemCols);
        }

        const ry = doc.y;
        doc.save();
        if (idx % 2 === 1) {
          doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill('#F8FAFC');
        }
        doc.fillColor('#1E293B').font('Helvetica').fontSize(8);
        let cx = MARGIN_X;
        const cells = [
          String(idx + 1),
          descText,
          `${item.quantity} ${item.unit || 'Unit'}`,
          formatInr(item.unitPrice),
          item.discountPercent ? `${item.discountPercent}%` : '-',
          `${item.gstPercent ?? 18}%`,
          formatInr(item.lineTotal),
        ];
        itemCols.forEach((col, cIdx) => {
          doc.font(cIdx === 6 ? 'Helvetica-Bold' : 'Helvetica');
          doc.text(cells[cIdx], cx + 5, ry + 5, { width: col.w - 10, align: col.align });
          cx += col.w;
        });
        doc
          .lineWidth(0.5)
          .moveTo(MARGIN_X, ry + rowH)
          .lineTo(PAGE_W - MARGIN_X, ry + rowH)
          .stroke('#E2E8F0');
        doc.restore();
        doc.y = ry + rowH;
      });
      doc.y += 10;
    }

    // ───────────────────────────────────────────────────────────────
    // PAYMENT SCHEDULE MILESTONES
    // ───────────────────────────────────────────────────────────────
    const milestones = payload.paymentSchedule || [];
    if (milestones.length > 0) {
      this.drawSectionHeading(doc, 'Payment Schedule & Milestones');
      const mCols: Array<{ label: string; w: number; align: 'left' | 'right' | 'center' }> = [
        { label: 'Milestone Stage', w: 185, align: 'left' },
        { label: '%', w: 46, align: 'right' },
        { label: 'Amount', w: 92, align: 'right' },
        { label: 'Target Date', w: 72, align: 'center' },
        { label: 'Status', w: 58, align: 'center' },
        { label: 'Remarks', w: 70.28, align: 'left' },
      ];
      this.drawTableHeaderRow(doc, mCols);

      milestones.forEach((m, idx) => {
        const rowH = 22;
        if (doc.y + rowH > MAX_CONTENT_Y) {
          doc.addPage();
          doc.y = HEADER_BOTTOM_Y;
          this.drawTableHeaderRow(doc, mCols);
        }
        const ry = doc.y;
        doc.save();
        if (idx % 2 === 1) {
          doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill('#F8FAFC');
        }
        doc.fillColor('#1E293B').font('Helvetica').fontSize(8);
        let cx = MARGIN_X;
        const cells = [
          m.label,
          m.percentage !== undefined ? `${m.percentage}%` : '-',
          formatInr(m.amount),
          formatDateShort(m.dueDate),
          m.status || 'PENDING',
          m.notes || '-',
        ];
        mCols.forEach((col, cIdx) => {
          doc.text(cells[cIdx], cx + 5, ry + 7, { width: col.w - 10, align: col.align });
          cx += col.w;
        });
        doc
          .lineWidth(0.5)
          .moveTo(MARGIN_X, ry + rowH)
          .lineTo(PAGE_W - MARGIN_X, ry + rowH)
          .stroke('#E2E8F0');
        doc.restore();
        doc.y = ry + rowH;
      });
      doc.y += 10;
    }

    // ───────────────────────────────────────────────────────────────
    // TEMPLATE CLAUSES, COMMERCIAL TERMS & WARRANTY
    // ───────────────────────────────────────────────────────────────
    this.drawSectionHeading(doc, 'Commercial Terms, Warranty, AMC & Clauses');
    this.drawKeyValueGrid(doc, [
      { label: 'Payment Terms', value: payload.paymentTerms },
      { label: 'Advance Terms', value: payload.advanceTerms },
      { label: 'Milestone Terms', value: payload.milestoneTerms },
      { label: 'Warranty Conditions', value: payload.warrantyConditions },
      { label: 'AMC Conditions', value: payload.amcConditions },
      { label: 'Additional Conditions', value: payload.termsAndConditions },
      { label: 'Special Notes', value: payload.specialNotes },
    ]);

    const orderedSections = (payload.templateSnapshot?.sections || [])
      .filter((s) => s.enabled !== false)
      .sort((a, b) => a.order - b.order);

    if (orderedSections.length > 0) {
      this.drawSectionHeading(doc, 'Detailed Agreement Clauses');
      orderedSections.forEach((sec, idx) => {
        const headingText = `${idx + 1}. ${sec.title}`;
        const bodyText = (sec.clauses || []).map((c) => `• ${c}`).join('\n');
        const bodyH = bodyText ? doc.heightOfString(bodyText, { width: CONTENT_W - 14 }) : 0;
        const neededH = 18 + bodyH + 10;
        this.ensureSpace(doc, Math.min(neededH, 90));

        const sy = doc.y;
        doc.save();
        doc
          .fillColor(C.NAVY)
          .font('Helvetica-Bold')
          .fontSize(8.8)
          .text(headingText, MARGIN_X, sy, { width: CONTENT_W });
        doc.y = sy + 13;
        if (bodyText) {
          doc
            .fillColor('#334155')
            .font('Helvetica')
            .fontSize(8.2)
            .text(bodyText, MARGIN_X + 10, doc.y, { width: CONTENT_W - 14 });
          doc.y += 6;
        }
        doc.restore();
      });
    }

    // ───────────────────────────────────────────────────────────────
    // FINAL PAGE: CUSTOMER ACCEPTANCE, SIGNATURES & STAMP BOX
    // ───────────────────────────────────────────────────────────────
    this.ensureSpace(doc, 215);
    this.drawSectionHeading(doc, 'Customer Declaration & Authorized Signatures');

    const declText =
      'Both parties confirm that they have reviewed all technical specifications, pricing schedules, GST taxes, exclusions, warranty provisions, and legal clauses in this Agreement and agree to be bound hereby.';
    const declH = doc.heightOfString(declText, { width: CONTENT_W - 16 }) + 14;
    const declY = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, declY, CONTENT_W, declH, 4).fillAndStroke('#F1F5F9', '#CBD5E1');
    doc
      .fillColor('#1E293B')
      .font('Helvetica')
      .fontSize(8.3)
      .text(declText, MARGIN_X + 8, declY + 7, { width: CONTENT_W - 16 });
    doc.restore();
    doc.y = declY + declH + 14;

    const sigBoxY = doc.y;
    const sigBoxW = (CONTENT_W - 16) / 2;
    const sigBoxH = 148;

    const sigModeLabel =
      payload.customerSignatureMode === 'VERIFIED_DIGITAL'
        ? `Verified Digital Signature (${payload.customerVerificationMethod || 'Authenticated'})`
        : payload.customerSignatureMode === 'IMAGE_UPLOAD'
          ? 'Uploaded Signature Image (Non-Cryptographic)'
          : 'Manual Print Signature';

    // Left: Customer Signature Card
    doc.save();
    doc.roundedRect(MARGIN_X, sigBoxY, sigBoxW, sigBoxH, 5).stroke('#94A3B8');
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('FOR CUSTOMER (SECOND PARTY)', MARGIN_X + 10, sigBoxY + 8, {
        width: sigBoxW - 20,
      });
    doc
      .fillColor(C.GREY)
      .font('Helvetica')
      .fontSize(7)
      .text(`Execution Mode: ${sigModeLabel}`, MARGIN_X + 10, sigBoxY + 20, {
        width: sigBoxW - 20,
      });

    if (customerSigBuf) {
      try {
        doc.image(customerSigBuf, MARGIN_X + 12, sigBoxY + 34, {
          fit: [140, 46],
        });
      } catch {
        // Fallback to blank sign line
      }
    }

    doc
      .lineWidth(0.75)
      .moveTo(MARGIN_X + 10, sigBoxY + 90)
      .lineTo(MARGIN_X + sigBoxW - 10, sigBoxY + 90)
      .stroke('#64748B');
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(
        `Name: ${payload.customerSignatureName || payload.customer.name || '______________________'}`,
        MARGIN_X + 10,
        sigBoxY + 96,
        { width: sigBoxW - 20 },
      );
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Designation: ${payload.customerDesignation || 'Authorized Signatory'}`,
        MARGIN_X + 10,
        sigBoxY + 111,
        { width: sigBoxW - 20 },
      );
    doc.text(
      `Date: ${payload.customerSignedAt ? formatDateShort(payload.customerSignedAt) : '________________'}`,
      MARGIN_X + 10,
      sigBoxY + 125,
      { width: sigBoxW - 20 },
    );

    // Right: LIFTCRAFT WORKS Signatory + Company Seal Box
    const rx = MARGIN_X + sigBoxW + 16;
    doc.roundedRect(rx, sigBoxY, sigBoxW, sigBoxH, 5).stroke('#94A3B8');
    doc
      .fillColor(C.PRIMARY_BLUE)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(`FOR ${LCW_BRAND.COMPANY_NAME} (FIRST PARTY)`, rx + 10, sigBoxY + 8, {
        width: sigBoxW - 20,
      });

    if (companySigBuf) {
      try {
        doc.image(companySigBuf, rx + 10, sigBoxY + 28, { fit: [120, 48] });
      } catch {
        // Ignore decode issues
      }
    }
    if (companySealBuf) {
      try {
        doc.image(companySealBuf, rx + sigBoxW - 76, sigBoxY + 24, {
          fit: [62, 62],
        });
      } catch {
        // Ignore decode issues
      }
    } else {
      doc
        .roundedRect(rx + sigBoxW - 76, sigBoxY + 28, 64, 52, 4)
        .dash(2, { space: 2 })
        .stroke('#CBD5E1');
      doc
        .fillColor(C.GREY)
        .font('Helvetica')
        .fontSize(6.5)
        .text('COMPANY\nSTAMP', rx + sigBoxW - 74, sigBoxY + 46, {
          width: 60,
          align: 'center',
        });
      doc.undash();
    }

    doc
      .lineWidth(0.75)
      .moveTo(rx + 10, sigBoxY + 90)
      .lineTo(rx + sigBoxW - 10, sigBoxY + 90)
      .stroke('#64748B');
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(
        `Authorized Signatory: ${payload.companySignatoryName || 'Authorized Officer'}`,
        rx + 10,
        sigBoxY + 96,
        { width: sigBoxW - 20 },
      );
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Designation: ${payload.companyDesignation || 'Project Director'}`,
        rx + 10,
        sigBoxY + 111,
        { width: sigBoxW - 20 },
      );
    doc.text(
      `Date: ${payload.companySignedAt ? formatDateShort(payload.companySignedAt) : formatDateShort(payload.agreementDate || new Date())}`,
      rx + 10,
      sigBoxY + 125,
      { width: sigBoxW - 20 },
    );
    doc.restore();

    // Stamp repeating Header & Footer across ALL buffered pages
    const pageRange = doc.bufferedPageRange();
    for (let i = 0; i < pageRange.count; i++) {
      doc.switchToPage(pageRange.start + i);
      this.drawPageHeader(doc, logoBuf, payload);
      this.drawPageFooter(doc, i + 1, pageRange.count, payload);
    }

    return new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
  }
}
