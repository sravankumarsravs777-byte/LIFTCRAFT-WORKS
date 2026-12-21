import { Injectable, Logger } from '@nestjs/common';
import {
  amountInWordsInr,
  GstSupplyType,
  LCW_BRAND,
  PdfTemplateType,
} from '@lcw/shared';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../../settings/settings.service';
import { UploadsService } from '../../uploads/uploads.service';
import { renderWorksContractAgreementPdf } from './works-contract-pdf.util';

export interface LcwPdfLineItem {
  itemType?: string;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  lineTotal: number;
}

export interface LcwPdfSectionBlock {
  title: string;
  rows: Array<{ label: string; value: string }>;
}

export interface LcwPdfRenderPayload {
  templateType: PdfTemplateType;
  documentTitle: string;
  documentBadge?: string;
  documentNumber: string;
  issueDate: Date | string;
  dueDate?: Date | string;
  validUntil?: Date | string;
  periodLabel?: string;
  customer: {
    name: string;
    companyName?: string;
    customerCode?: string;
    billingAddress?: string;
    phone?: string;
    email?: string;
    gstin?: string;
  };
  project?: {
    projectCode?: string;
    projectName?: string;
    projectLocation?: string;
    division?: string;
    agreementRef?: string;
    placeOfSupply?: string;
  };
  items?: LcwPdfLineItem[];
  sections?: LcwPdfSectionBlock[];
  checklist?: Array<{ label: string; status: string; remarks?: string }>;
  financialSummary?: {
    subtotal: number;
    discountPercent?: number;
    discountAmount?: number;
    taxableValue: number;
    supplyType?: GstSupplyType;
    gstRatePercent?: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    otherCharges?: number;
    roundOff?: number;
    grandTotal: number;
    paidAmount?: number;
    balanceDue?: number;
    priorBilledAmount?: number;
    advanceCreditedAmount?: number;
    grandTotalLabel?: string;
  };
  terms?: string[];
  notes?: string;
  preparedBy?: string;
  checkedBy?: string;
  customerSignatureName?: string;
  showCustomerSignature?: boolean;
  contractData?: Record<string, unknown>;
  paymentSnapshot?: ResolvedPdfPaymentSnapshot;
}

const C = LCW_BRAND.PDF_COLORS;
const PAGE_W = 595.28; // A4 width (210 mm)
const PAGE_H = 841.89; // A4 height (297 mm)
const MARGIN_X = 36; // ~12.7 mm
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523.28 pt
const HEADER_BOTTOM_Y = 98;
const FOOTER_TOP_Y = 774;
const MAX_CONTENT_Y = FOOTER_TOP_Y - 12;

function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateShort(input?: Date | string): string {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

@Injectable()
export class LcwPdfService {
  private readonly logger = new Logger(LcwPdfService.name);
  private cachedLogo?: Buffer;
  private cachedSymbolLogo?: Buffer;

  constructor(
    private readonly settingsService: SettingsService,
    private readonly uploadsService: UploadsService,
  ) {}

  private getLogoBuffer(): Buffer | undefined {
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
    this.logger.warn('Original LCW logo asset not found in expected paths');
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
    return this.getLogoBuffer();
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
      return await this.uploadsService.readFileBuffer(
        'lcw-operations-media',
        storageKey,
        false,
      );
    } catch {
      return undefined;
    }
  }

  private drawDivisionBadge(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    kind: 'ELEVATORS' | 'SECURITY' | 'ELECTRICAL',
  ) {
    const w = 48;
    const h = 40;
    doc.save();
    doc
      .roundedRect(x, y, w, h, 5)
      .fillAndStroke('#FFFFFF', C.NAVY);

    const cx = x + w / 2;
    const cy = y + 17;

    if (kind === 'ELEVATORS') {
      // Lift car frame
      doc
        .lineWidth(1.1)
        .roundedRect(cx - 10, cy - 8, 20, 17, 2)
        .stroke(C.NAVY);
      // Up / Down indicator triangles
      doc
        .polygon([cx - 3, cy - 11], [cx - 1, cy - 14], [cx + 1, cy - 11])
        .fill(C.NAVY);
      doc
        .polygon([cx + 3, cy - 14], [cx + 5, cy - 11], [cx + 7, cy - 14])
        .fill(C.PRIMARY_BLUE);
      // Passenger silhouettes
      doc.circle(cx - 4, cy - 3, 1.8).fill(C.PRIMARY_BLUE);
      doc.rect(cx - 6, cy - 0.5, 4, 7).fill(C.PRIMARY_BLUE);
      doc.circle(cx + 4, cy - 3, 1.8).fill(C.NAVY);
      doc.rect(cx + 2, cy - 0.5, 4, 7).fill(C.NAVY);
    } else if (kind === 'SECURITY') {
      // CCTV camera body + bracket + lens
      doc.lineWidth(1.2);
      doc.moveTo(cx - 11, cy + 7).lineTo(cx - 5, cy + 7).lineTo(cx - 5, cy + 1).stroke(C.NAVY);
      doc.save();
      doc.translate(cx - 2, cy - 2).rotate(-22);
      doc.roundedRect(-8, -4, 17, 8, 1.5).fill(C.NAVY);
      doc.rect(9, -2.5, 3, 5).fill(C.PRIMARY_BLUE);
      doc.restore();
      doc.circle(cx + 9, cy - 5, 1.5).fill(C.PRIMARY_BLUE);
    } else {
      // Lightning bolt
      doc
        .polygon(
          [cx + 1, cy - 11],
          [cx - 7, cy + 1],
          [cx - 1, cy + 1],
          [cx - 4, cy + 11],
          [cx + 7, cy - 2],
          [cx + 1, cy - 2],
        )
        .fillAndStroke(C.NAVY, C.PRIMARY_BLUE);
    }

    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(6.2)
      .text(kind, x + 1, y + h - 10, { width: w - 2, align: 'center' });
    doc.restore();
  }

  private drawPageHeader(doc: PDFKit.PDFDocument) {
    const topY = 22;
    const logo = this.getLogoBuffer();
    doc.save();

    if (logo) {
      doc.image(logo, MARGIN_X, topY, { fit: [158, 44] });
    } else {
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(16)
        .text('LIFTCRAFT WORKS', MARGIN_X, topY + 6);
    }

    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(LCW_BRAND.CONTACT.DIVISIONS_TAGLINE, MARGIN_X, topY + 49, {
        characterSpacing: 1.1,
      });

    // Three division vector symbol boxes on top-right
    const rightStart = PAGE_W - MARGIN_X - 48 * 3 - 14;
    this.drawDivisionBadge(doc, rightStart, topY + 4, 'ELEVATORS');
    this.drawDivisionBadge(doc, rightStart + 55, topY + 4, 'SECURITY');
    this.drawDivisionBadge(doc, rightStart + 110, topY + 4, 'ELECTRICAL');

    // Divider line
    doc
      .lineWidth(1.2)
      .moveTo(MARGIN_X, HEADER_BOTTOM_Y - 6)
      .lineTo(PAGE_W - MARGIN_X, HEADER_BOTTOM_Y - 6)
      .stroke('#DCE6F1');
    doc.restore();
  }

  private drawPageFooter(
    doc: PDFKit.PDFDocument,
    pageNumber: number,
    totalPages: number,
    docNumber: string,
  ) {
    doc.save();
    const barY = FOOTER_TOP_Y + 6;
    const barH = 24;

    // Navy pill bar
    doc.roundedRect(MARGIN_X, barY, CONTENT_W, barH, 6).fill(C.NAVY);

    // Three crisp vector contact columns inside footer (NEVER UPI QR here)
    const cy = barY + barH / 2;
    const col1X = MARGIN_X + 20;
    const col2X = MARGIN_X + 188;
    const col3X = MARGIN_X + 382;

    // Phone circle icon
    doc.circle(col1X, cy, 7).fill('#FFFFFF');
    doc
      .fillColor(C.NAVY)
      .font('Helvetica-Bold')
      .fontSize(7)
      .text('P', col1X - 3, cy - 3.5);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(LCW_BRAND.CONTACT.MOBILE, col1X + 12, cy - 4.5);

    // Separator 1
    doc
      .lineWidth(0.8)
      .moveTo(col2X - 16, barY + 5)
      .lineTo(col2X - 16, barY + barH - 5)
      .stroke('#335075');

    // Email envelope icon
    doc.roundedRect(col2X - 7, cy - 5, 14, 10, 1.5).fill('#FFFFFF');
    doc
      .lineWidth(0.9)
      .moveTo(col2X - 6, cy - 4)
      .lineTo(col2X, cy + 1)
      .lineTo(col2X + 6, cy - 4)
      .stroke(C.NAVY);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(LCW_BRAND.CONTACT.EMAIL, col2X + 12, cy - 4.5);

    // Separator 2
    doc
      .lineWidth(0.8)
      .moveTo(col3X - 16, barY + 5)
      .lineTo(col3X - 16, barY + barH - 5)
      .stroke('#335075');

    // Globe circle icon
    doc.circle(col3X, cy, 6.5).lineWidth(1).stroke('#FFFFFF');
    doc
      .moveTo(col3X - 6.5, cy)
      .lineTo(col3X + 6.5, cy)
      .stroke('#FFFFFF');
    doc
      .ellipse(col3X, cy, 3, 6.5)
      .stroke('#FFFFFF');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(LCW_BRAND.CONTACT.WEBSITE, col3X + 12, cy - 4.5);

    // Bottom sub-footer line
    const subY = barY + barH + 7;
    doc
      .fillColor(C.GREY)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(`Page ${pageNumber} of ${totalPages}`, MARGIN_X, subY, {
        width: 140,
      });
    doc
      .font('Helvetica-Bold')
      .text(`${docNumber}  |  LIFTCRAFT WORKS`, MARGIN_X + 140, subY, {
        width: CONTENT_W - 280,
        align: 'center',
      });
    doc
      .font('Helvetica')
      .text('A4 (210 x 297 mm)', PAGE_W - MARGIN_X - 140, subY, {
        width: 140,
        align: 'right',
      });

    doc.restore();
  }

  private drawItemTableHeader(
    doc: PDFKit.PDFDocument,
    y: number,
    cols: Array<{ key: string; label: string; x: number; w: number; align: 'left' | 'right' | 'center' }>,
  ): number {
    const h = 22;
    doc.save();
    doc.roundedRect(MARGIN_X, y, CONTENT_W, h, 4).fill(C.NAVY);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
    for (const col of cols) {
      doc.text(col.label, col.x + 4, y + 7, {
        width: col.w - 8,
        align: col.align,
      });
    }
    doc.restore();
    return y + h;
  }

  async generateDocumentPdf(payload: LcwPdfRenderPayload): Promise<Buffer> {
    const snapshot =
      payload.paymentSnapshot ||
      (await this.settingsService.capturePaymentSnapshot(payload.templateType));

    const [upiQrBuf, signatureBuf, sealBuf] = await Promise.all([
      snapshot.showUpiQr ? this.safeReadAsset(snapshot.upiQrStorageKey) : undefined,
      this.safeReadAsset(snapshot.signatureStorageKey),
      this.safeReadAsset(snapshot.sealStorageKey),
    ]);

    if (payload.templateType === PdfTemplateType.AGREEMENT) {
      return renderWorksContractAgreementPdf({
        division: payload.project?.division,
        documentNumber: payload.documentNumber,
        documentBadge: payload.documentBadge,
        issueDate: payload.issueDate,
        customer: payload.customer,
        project: payload.project,
        sections: payload.sections,
        financialSummary: payload.financialSummary,
        contractData: payload.contractData,
        paymentSnapshot: snapshot,
        signatureBuf,
        sealBuf,
        symbolLogoBuf: this.getSymbolLogoBuffer(),
      });
    }

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 20, bottom: 20, left: MARGIN_X, right: MARGIN_X },
        bufferPages: true,
        autoFirstPage: true,
        info: {
          Title: `${payload.documentTitle} - ${payload.documentNumber}`,
          Author: LCW_BRAND.COMPANY_NAME,
          Subject: payload.documentNumber,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.drawPageWatermark(doc);
      doc.on('pageAdded', () => this.drawPageWatermark(doc));

      let cursorY = HEADER_BOTTOM_Y;

      const ensureSpace = (needed: number, redrawTableHeader?: () => void) => {
        if (cursorY + needed > MAX_CONTENT_Y) {
          doc.addPage();
          cursorY = HEADER_BOTTOM_Y;
          if (redrawTableHeader) redrawTableHeader();
        }
      };

      // =====================================================================
      // PAGE 1 TOP: TITLE BANNER + METADATA BOX
      // =====================================================================
      const metaRows: Array<{ label: string; value: string; badge?: boolean }> = [
        { label: 'Document No.', value: payload.documentNumber },
        { label: 'Issue Date', value: formatDateShort(payload.issueDate) },
      ];
      if (payload.dueDate) {
        metaRows.push({ label: 'Due Date', value: formatDateShort(payload.dueDate) });
      }
      if (payload.validUntil) {
        metaRows.push({
          label: 'Valid Until',
          value: formatDateShort(payload.validUntil),
        });
      }
      if (payload.periodLabel) {
        metaRows.push({ label: 'Period', value: payload.periodLabel });
      }
      if (payload.documentBadge) {
        metaRows.push({
          label: 'Document Type',
          value: payload.documentBadge,
          badge: true,
        });
      }

      const metaBoxW = 228;
      const metaRowH = 16;
      const metaBoxH = Math.max(54, metaRows.length * metaRowH + 8);
      const bannerW = CONTENT_W - metaBoxW - 14;
      const bannerH = 28;

      // Navy angled banner + blue slash
      doc.save();
      doc
        .polygon(
          [MARGIN_X, cursorY + 4],
          [MARGIN_X + bannerW - 18, cursorY + 4],
          [MARGIN_X + bannerW - 28, cursorY + 4 + bannerH],
          [MARGIN_X, cursorY + 4 + bannerH],
        )
        .fill(C.NAVY);
      doc
        .polygon(
          [MARGIN_X + bannerW - 13, cursorY + 4],
          [MARGIN_X + bannerW - 3, cursorY + 4],
          [MARGIN_X + bannerW - 13, cursorY + 4 + bannerH],
          [MARGIN_X + bannerW - 23, cursorY + 4 + bannerH],
        )
        .fill(C.PRIMARY_BLUE);

      const titleFontSize = payload.documentTitle.length > 22 ? 12 : 15;
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(titleFontSize)
        .text(payload.documentTitle.toUpperCase(), MARGIN_X + 12, cursorY + 11, {
          width: bannerW - 44,
        });

      // Right Metadata Box
      const metaX = MARGIN_X + bannerW + 14;
      doc
        .roundedRect(metaX, cursorY, metaBoxW, metaBoxH, 5)
        .fillAndStroke('#FFFFFF', '#CBD8E6');
      metaRows.forEach((mr, idx) => {
        const ry = cursorY + 4 + idx * metaRowH;
        if (idx % 2 === 1) {
          doc.rect(metaX + 2, ry, metaBoxW - 4, metaRowH).fill('#F7FAFD');
        }
        doc
          .fillColor(C.NAVY)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(`${mr.label}:`, metaX + 8, ry + 4, { width: 76 });

        if (mr.badge) {
          doc
            .roundedRect(metaX + 86, ry + 2, metaBoxW - 94, 12, 3)
            .fill(C.LIGHT_BLUE);
          doc
            .fillColor(C.NAVY)
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .text(mr.value, metaX + 90, ry + 4, { width: metaBoxW - 100 });
        } else {
          doc
            .fillColor('#0F172A')
            .font('Helvetica-Bold')
            .fontSize(8)
            .text(mr.value, metaX + 86, ry + 4, { width: metaBoxW - 92 });
        }
      });
      doc.restore();

      cursorY += Math.max(bannerH + 14, metaBoxH + 10);

      // =====================================================================
      // CUSTOMER (BILL TO) & PROJECT DETAILS TWO-COLUMN BLOCK
      // =====================================================================
      const colGap = 14;
      const halfW = (CONTENT_W - colGap) / 2;

      const leftLines: Array<{ label?: string; text: string; bold?: boolean }> = [];
      leftLines.push({
        text: payload.customer.companyName || payload.customer.name,
        bold: true,
      });
      if (payload.customer.companyName && payload.customer.name !== payload.customer.companyName) {
        leftLines.push({ label: 'Attn', text: payload.customer.name });
      }
      if (payload.customer.billingAddress) {
        leftLines.push({ text: payload.customer.billingAddress });
      }
      if (payload.customer.phone) {
        leftLines.push({ label: 'Phone', text: payload.customer.phone });
      }
      if (payload.customer.email) {
        leftLines.push({ label: 'Email', text: payload.customer.email });
      }
      if (payload.customer.gstin) {
        leftLines.push({ label: 'GSTIN', text: payload.customer.gstin });
      }

      const rightRows: Array<{ label: string; value: string }> = [];
      if (payload.customer.customerCode) {
        rightRows.push({ label: 'Customer ID', value: payload.customer.customerCode });
      }
      if (payload.project?.projectCode) {
        rightRows.push({ label: 'Project ID', value: payload.project.projectCode });
      }
      if (payload.project?.projectName) {
        rightRows.push({ label: 'Project', value: payload.project.projectName });
      }
      if (payload.project?.agreementRef) {
        rightRows.push({ label: 'Agreement Ref', value: payload.project.agreementRef });
      }
      if (payload.project?.division) {
        rightRows.push({
          label: 'Division',
          value: payload.project.division.replace(/_/g, ' '),
        });
      }
      if (payload.project?.projectLocation) {
        rightRows.push({ label: 'Location', value: payload.project.projectLocation });
      }
      if (payload.project?.placeOfSupply) {
        rightRows.push({ label: 'Place of Supply', value: payload.project.placeOfSupply });
      }

      // Calculate dynamic heights for both cards
      doc.font('Helvetica').fontSize(8.2);
      let leftH = 26;
      for (const l of leftLines) {
        const str = l.label ? `${l.label}: ${l.text}` : l.text;
        leftH += doc.heightOfString(str, { width: halfW - 16 }) + 3;
      }
      let rightH = 26;
      for (const r of rightRows) {
        rightH += Math.max(12, doc.heightOfString(r.value, { width: halfW - 102 }) + 3);
      }
      const infoBlockH = Math.max(leftH, rightH, 74) + 6;
      ensureSpace(infoBlockH + 8);

      // Left Card: Bill To / Customer
      doc.save();
      doc
        .roundedRect(MARGIN_X, cursorY, halfW, infoBlockH, 5)
        .fillAndStroke('#FFFFFF', '#D5E1EC');
      doc
        .roundedRect(MARGIN_X, cursorY, halfW, 20, 5)
        .fill(C.LIGHT_BLUE);
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Bill To / Customer Details', MARGIN_X + 10, cursorY + 5);

      let ly = cursorY + 26;
      for (const l of leftLines) {
        const str = l.label ? `${l.label}: ${l.text}` : l.text;
        doc
          .fillColor(l.bold ? C.NAVY : '#1E293B')
          .font(l.bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(l.bold ? 9 : 8.2);
        const h = doc.heightOfString(str, { width: halfW - 16 });
        doc.text(str, MARGIN_X + 8, ly, { width: halfW - 16 });
        ly += h + 3;
      }

      // Right Card: Project & Reference Details
      const rx = MARGIN_X + halfW + colGap;
      doc
        .roundedRect(rx, cursorY, halfW, infoBlockH, 5)
        .fillAndStroke('#FFFFFF', '#D5E1EC');
      doc.roundedRect(rx, cursorY, halfW, 20, 5).fill(C.LIGHT_BLUE);
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Project & Reference Details', rx + 10, cursorY + 5);

      let ry = cursorY + 26;
      for (const r of rightRows) {
        doc
          .fillColor(C.GREY)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(r.label, rx + 8, ry, { width: 82 });
        doc
          .fillColor(C.NAVY)
          .font('Helvetica')
          .fontSize(8.2);
        const vh = doc.heightOfString(r.value, { width: halfW - 100 });
        doc.text(`: ${r.value}`, rx + 90, ry, { width: halfW - 98 });
        ry += Math.max(12, vh + 3);
      }
      doc.restore();

      cursorY += infoBlockH + 12;

      // =====================================================================
      // STRUCTURED SECTIONS (Agreement clauses / Certificate / Service / AMC)
      // =====================================================================
      if (payload.sections && payload.sections.length > 0) {
        for (const section of payload.sections) {
          doc.font('Helvetica').fontSize(8.2);
          let secH = 24;
          for (const row of section.rows) {
            secH += Math.max(
              14,
              doc.heightOfString(row.value, { width: CONTENT_W - 148 }) + 4,
            );
          }
          ensureSpace(Math.min(secH + 8, 120));

          doc.save();
          doc
            .roundedRect(MARGIN_X, cursorY, CONTENT_W, 19, 4)
            .fill(C.LIGHT_BLUE);
          doc
            .fillColor(C.NAVY)
            .font('Helvetica-Bold')
            .fontSize(9)
            .text(section.title, MARGIN_X + 8, cursorY + 5);
          doc.restore();
          cursorY += 23;

          for (const row of section.rows) {
            doc.font('Helvetica').fontSize(8.2);
            const vh = Math.max(
              13,
              doc.heightOfString(row.value, { width: CONTENT_W - 148 }) + 4,
            );
            ensureSpace(vh + 4);
            doc.save();
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(8)
              .text(row.label, MARGIN_X + 8, cursorY, { width: 132 });
            doc
              .fillColor('#1E293B')
              .font('Helvetica')
              .fontSize(8.2)
              .text(row.value, MARGIN_X + 144, cursorY, {
                width: CONTENT_W - 150,
              });
            doc
              .lineWidth(0.4)
              .moveTo(MARGIN_X + 6, cursorY + vh - 1)
              .lineTo(PAGE_W - MARGIN_X - 6, cursorY + vh - 1)
              .stroke('#E5EDF5');
            doc.restore();
            cursorY += vh + 2;
          }
          cursorY += 8;
        }
      }

      // =====================================================================
      // SERVICE / INSPECTION CHECKLIST TABLE (if provided)
      // =====================================================================
      if (payload.checklist && payload.checklist.length > 0) {
        ensureSpace(50);
        doc.save();
        doc.roundedRect(MARGIN_X, cursorY, CONTENT_W, 20, 4).fill(C.NAVY);
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('#', MARGIN_X + 6, cursorY + 6, { width: 24 })
          .text('Inspection / Checklist Parameter', MARGIN_X + 32, cursorY + 6, {
            width: 240,
          })
          .text('Status', MARGIN_X + 276, cursorY + 6, { width: 80 })
          .text('Remarks / Notes', MARGIN_X + 360, cursorY + 6, { width: 156 });
        doc.restore();
        cursorY += 20;

        payload.checklist.forEach((chk, i) => {
          doc.font('Helvetica').fontSize(8);
          const h1 = doc.heightOfString(chk.label, { width: 236 });
          const h2 = doc.heightOfString(chk.remarks || '—', { width: 152 });
          const rowH = Math.max(18, h1 + 8, h2 + 8);
          ensureSpace(rowH);
          doc.save();
          if (i % 2 === 1) {
            doc.rect(MARGIN_X, cursorY, CONTENT_W, rowH).fill('#F8FBFE');
          }
          doc
            .rect(MARGIN_X, cursorY, CONTENT_W, rowH)
            .lineWidth(0.5)
            .stroke('#D5E1EC');
          doc
            .fillColor('#0F172A')
            .font('Helvetica')
            .fontSize(8)
            .text(String(i + 1), MARGIN_X + 6, cursorY + 5, { width: 24 })
            .text(chk.label, MARGIN_X + 32, cursorY + 5, { width: 236 })
            .font('Helvetica-Bold')
            .fillColor(C.PRIMARY_BLUE)
            .text(chk.status, MARGIN_X + 276, cursorY + 5, { width: 80 })
            .font('Helvetica')
            .fillColor('#334155')
            .text(chk.remarks || '—', MARGIN_X + 360, cursorY + 5, { width: 152 });
          doc.restore();
          cursorY += rowH;
        });
        cursorY += 10;
      }

      // =====================================================================
      // DYNAMIC ITEMIZED TABLE WITH REPEATING MULTI-PAGE HEADERS
      // =====================================================================
      if (payload.items && payload.items.length > 0) {
        const cols: Array<{
          key: string;
          label: string;
          x: number;
          w: number;
          align: 'left' | 'right' | 'center';
        }> = [
          { key: 'idx', label: '#', x: MARGIN_X, w: 24, align: 'center' },
          {
            key: 'desc',
            label: 'Description of Goods / Services',
            x: MARGIN_X + 24,
            w: 194,
            align: 'left',
          },
          {
            key: 'hsn',
            label: 'HSN/SAC',
            x: MARGIN_X + 218,
            w: 50,
            align: 'center',
          },
          { key: 'qty', label: 'Qty', x: MARGIN_X + 268, w: 38, align: 'right' },
          { key: 'unit', label: 'Unit', x: MARGIN_X + 306, w: 38, align: 'center' },
          { key: 'rate', label: 'Rate (Rs.)', x: MARGIN_X + 344, w: 66, align: 'right' },
          { key: 'disc', label: 'Disc %', x: MARGIN_X + 410, w: 38, align: 'right' },
          {
            key: 'amt',
            label: 'Taxable Amt',
            x: MARGIN_X + 448,
            w: CONTENT_W - 448,
            align: 'right',
          },
        ];

        const drawHeader = () => {
          cursorY = this.drawItemTableHeader(doc, cursorY, cols);
        };

        ensureSpace(46);
        drawHeader();

        payload.items.forEach((item, idx) => {
          doc.font('Helvetica').fontSize(8.2);
          const descText = item.itemType
            ? `${item.description} [${item.itemType}]`
            : item.description;
          const textH = doc.heightOfString(descText, { width: cols[1].w - 8 });
          const rowH = Math.max(20, textH + 8);

          ensureSpace(rowH, drawHeader);

          doc.save();
          if (idx % 2 === 1) {
            doc.rect(MARGIN_X, cursorY, CONTENT_W, rowH).fill('#F8FBFE');
          }
          doc
            .lineWidth(0.5)
            .rect(MARGIN_X, cursorY, CONTENT_W, rowH)
            .stroke('#D5E1EC');

          const ty = cursorY + 5;
          doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
          doc.text(String(idx + 1), cols[0].x + 2, ty, {
            width: cols[0].w - 4,
            align: 'center',
          });
          doc.text(descText, cols[1].x + 4, ty, {
            width: cols[1].w - 8,
            align: 'left',
          });
          doc.text(item.hsnSac || '—', cols[2].x + 2, ty, {
            width: cols[2].w - 4,
            align: 'center',
          });
          doc.text(String(item.quantity), cols[3].x + 2, ty, {
            width: cols[3].w - 6,
            align: 'right',
          });
          doc.text(item.unit || 'unit', cols[4].x + 2, ty, {
            width: cols[4].w - 4,
            align: 'center',
          });
          doc.text(
            item.unitPrice.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
            cols[5].x + 2,
            ty,
            { width: cols[5].w - 6, align: 'right' },
          );
          doc.text(
            item.discountPercent ? `${item.discountPercent}%` : '—',
            cols[6].x + 2,
            ty,
            { width: cols[6].w - 6, align: 'right' },
          );
          doc.font('Helvetica-Bold').text(
            item.lineTotal.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
            cols[7].x + 2,
            ty,
            { width: cols[7].w - 6, align: 'right' },
          );
          doc.restore();
          cursorY += rowH;
        });

        cursorY += 12;
      }

      // =====================================================================
      // FINANCIAL SUMMARY + AMOUNT IN WORDS
      // =====================================================================
      if (payload.financialSummary) {
        const fsData = payload.financialSummary;
        const summaryRows: Array<{ label: string; value: string; highlight?: boolean }> = [
          { label: 'Subtotal', value: formatInr(fsData.subtotal) },
        ];
        if ((fsData.discountAmount || 0) > 0) {
          summaryRows.push({
            label: `Discount${fsData.discountPercent ? ` (${fsData.discountPercent}%)` : ''}`,
            value: `- ${formatInr(fsData.discountAmount || 0)}`,
          });
        }
        if ((fsData.otherCharges || 0) > 0) {
          summaryRows.push({
            label: 'Other Charges',
            value: formatInr(fsData.otherCharges || 0),
          });
        }
        summaryRows.push({
          label: 'Taxable Value',
          value: formatInr(fsData.taxableValue),
        });

        const gstRate = fsData.gstRatePercent ?? 0;
        const halfRate = Math.round((gstRate / 2) * 100) / 100;
        if ((fsData.cgstAmount || 0) > 0 || (fsData.sgstAmount || 0) > 0) {
          summaryRows.push({
            label: `CGST @ ${halfRate}%`,
            value: formatInr(fsData.cgstAmount || 0),
          });
          summaryRows.push({
            label: `SGST @ ${halfRate}%`,
            value: formatInr(fsData.sgstAmount || 0),
          });
        } else if ((fsData.igstAmount || 0) > 0) {
          summaryRows.push({
            label: `IGST @ ${gstRate}%`,
            value: formatInr(fsData.igstAmount || 0),
          });
        } else if (gstRate > 0) {
          summaryRows.push({
            label: `GST @ ${gstRate}%`,
            value: formatInr(0),
          });
        }

        if (fsData.roundOff && Math.abs(fsData.roundOff) > 0) {
          summaryRows.push({
            label: 'Round-off',
            value: formatInr(fsData.roundOff),
          });
        }

        summaryRows.push({
          label: fsData.grandTotalLabel || 'Total Amount',
          value: formatInr(fsData.grandTotal),
          highlight: true,
        });

        if (fsData.paidAmount !== undefined && fsData.paidAmount > 0) {
          summaryRows.push({
            label: 'Amount Paid',
            value: formatInr(fsData.paidAmount),
          });
        }
        if (fsData.balanceDue !== undefined) {
          summaryRows.push({
            label: 'Balance Due',
            value: formatInr(fsData.balanceDue),
          });
        }

        const rightW = 228;
        const leftW = CONTENT_W - rightW - 14;
        const sumH = summaryRows.length * 18 + 6;
        const wordsText = amountInWordsInr(fsData.grandTotal);
        const wordsBoxH = Math.max(54, sumH);

        ensureSpace(wordsBoxH + 10);

        // Left: Amount in Words
        doc.save();
        doc
          .roundedRect(MARGIN_X, cursorY, leftW, wordsBoxH, 5)
          .fillAndStroke('#FFFFFF', '#D5E1EC');
        doc.roundedRect(MARGIN_X, cursorY, leftW, 20, 5).fill(C.LIGHT_BLUE);
        doc
          .fillColor(C.NAVY)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('Amount in Words', MARGIN_X + 10, cursorY + 5);
        doc
          .fillColor(C.NAVY)
          .font('Helvetica-Bold')
          .fontSize(8.8)
          .text(wordsText, MARGIN_X + 10, cursorY + 27, { width: leftW - 20 });

        if (
          (fsData.priorBilledAmount || 0) > 0 ||
          (fsData.advanceCreditedAmount || 0) > 0
        ) {
          doc
            .fillColor(C.GREY)
            .font('Helvetica')
            .fontSize(7.6)
            .text(
              `Adjusted Prior Invoices: ${formatInr(
                fsData.priorBilledAmount || 0,
              )}  |  Advance Adjusted: ${formatInr(fsData.advanceCreditedAmount || 0)}`,
              MARGIN_X + 10,
              cursorY + wordsBoxH - 16,
              { width: leftW - 20 },
            );
        }

        // Right: Totals Table
        const sx = MARGIN_X + leftW + 14;
        doc
          .roundedRect(sx, cursorY, rightW, sumH, 5)
          .fillAndStroke('#FFFFFF', '#CBD8E6');
        summaryRows.forEach((sr, idx) => {
          const ry = cursorY + 3 + idx * 18;
          if (sr.highlight) {
            doc.rect(sx + 1, ry, rightW - 2, 18).fill(C.PRIMARY_BLUE);
            doc
              .fillColor('#FFFFFF')
              .font('Helvetica-Bold')
              .fontSize(9)
              .text(sr.label, sx + 8, ry + 4.5, { width: 112 })
              .text(sr.value, sx + 118, ry + 4.5, {
                width: rightW - 126,
                align: 'right',
              });
          } else {
            if (idx % 2 === 1) {
              doc.rect(sx + 2, ry, rightW - 4, 18).fill('#F8FBFE');
            }
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(8.2)
              .text(sr.label, sx + 8, ry + 5, { width: 112 })
              .fillColor('#0F172A')
              .text(sr.value, sx + 118, ry + 5, {
                width: rightW - 126,
                align: 'right',
              });
          }
        });
        doc.restore();

        cursorY += Math.max(wordsBoxH, sumH) + 12;
      }

      // =====================================================================
      // DYNAMIC PAYMENT SECTION (Controlled strictly by Payment Settings)
      // =====================================================================
      const hasBankBlock =
        snapshot.showBankDetails &&
        Boolean(
          snapshot.bankName ||
            snapshot.accountNumber ||
            snapshot.ifscCode ||
            snapshot.accountHolderName,
        );
      const hasUpiBlock =
        (snapshot.showUpiQr && Boolean(upiQrBuf)) ||
        (snapshot.showUpiId && Boolean(snapshot.upiId));
      const hasInstructions =
        snapshot.showPaymentInstructions && Boolean(snapshot.paymentInstructions);

      if (hasBankBlock || hasUpiBlock || hasInstructions) {
        const payBlockH = hasBankBlock || hasUpiBlock ? 92 : 42;
        ensureSpace(payBlockH + (hasInstructions && (hasBankBlock || hasUpiBlock) ? 28 : 8));

        if (hasBankBlock && hasUpiBlock) {
          const leftW = CONTENT_W * 0.52;
          const rightW = CONTENT_W - leftW - 12;

          doc.save();
          // Bank card
          doc
            .roundedRect(MARGIN_X, cursorY, leftW, payBlockH, 5)
            .fillAndStroke('#FFFFFF', '#D5E1EC');
          doc.roundedRect(MARGIN_X, cursorY, leftW, 20, 5).fill(C.LIGHT_BLUE);
          doc
            .fillColor(C.NAVY)
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('Payment Details (Bank Transfer)', MARGIN_X + 10, cursorY + 5);

          const bRows = [
            ['Bank Name', snapshot.bankName],
            ['Account Name', snapshot.accountHolderName],
            ['Account No.', snapshot.accountNumber],
            ['IFSC Code', snapshot.ifscCode],
            ['Branch', snapshot.branchName],
          ].filter(([, v]) => Boolean(v));
          let by = cursorY + 26;
          for (const [k, v] of bRows) {
            doc
              .fillColor(C.GREY)
              .font('Helvetica-Bold')
              .fontSize(7.8)
              .text(k as string, MARGIN_X + 10, by, { width: 70 });
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(8)
              .text(`: ${v}`, MARGIN_X + 82, by, { width: leftW - 90 });
            by += 12;
          }

          // UPI card
          const ux = MARGIN_X + leftW + 12;
          doc
            .roundedRect(ux, cursorY, rightW, payBlockH, 5)
            .fillAndStroke('#FFFFFF', '#D5E1EC');
          doc.roundedRect(ux, cursorY, rightW, 20, 5).fill(C.LIGHT_BLUE);
          doc
            .fillColor(C.NAVY)
            .font('Helvetica-Bold')
            .fontSize(9)
            .text('UPI Payment', ux + 10, cursorY + 5);

          let textStartX = ux + 12;
          if (snapshot.showUpiQr && upiQrBuf) {
            try {
              doc.image(upiQrBuf, ux + 10, cursorY + 24, { fit: [62, 62] });
              textStartX = ux + 82;
            } catch {
              // Skip corrupted image cleanly
            }
          }
          if (snapshot.showUpiId && snapshot.upiId) {
            doc
              .fillColor(C.GREY)
              .font('Helvetica-Bold')
              .fontSize(8)
              .text('UPI ID', textStartX, cursorY + 34);
            doc
              .roundedRect(textStartX, cursorY + 46, ux + rightW - textStartX - 10, 18, 3)
              .fill(C.LIGHT_BLUE);
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(8.2)
              .text(snapshot.upiId, textStartX + 6, cursorY + 51, {
                width: ux + rightW - textStartX - 20,
              });
          }
          doc.restore();
          cursorY += payBlockH + 8;
        } else if (hasBankBlock || hasUpiBlock) {
          doc.save();
          doc
            .roundedRect(MARGIN_X, cursorY, CONTENT_W, payBlockH, 5)
            .fillAndStroke('#FFFFFF', '#D5E1EC');
          doc.roundedRect(MARGIN_X, cursorY, CONTENT_W, 20, 5).fill(C.LIGHT_BLUE);

          if (hasBankBlock) {
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(9)
              .text('Payment Details (Bank Transfer)', MARGIN_X + 10, cursorY + 5);
            const bRows = [
              ['Bank Name', snapshot.bankName],
              ['Account Name', snapshot.accountHolderName],
              ['Account No.', snapshot.accountNumber],
              ['IFSC Code', snapshot.ifscCode],
              ['Branch', snapshot.branchName],
            ].filter(([, v]) => Boolean(v));
            let by = cursorY + 26;
            for (const [k, v] of bRows) {
              doc
                .fillColor(C.GREY)
                .font('Helvetica-Bold')
                .fontSize(8)
                .text(k as string, MARGIN_X + 12, by, { width: 85 });
              doc
                .fillColor(C.NAVY)
                .font('Helvetica-Bold')
                .fontSize(8.2)
                .text(`: ${v}`, MARGIN_X + 100, by, { width: CONTENT_W - 116 });
              by += 12;
            }
          } else {
            doc
              .fillColor(C.NAVY)
              .font('Helvetica-Bold')
              .fontSize(9)
              .text('UPI Payment', MARGIN_X + 10, cursorY + 5);
            let tx = MARGIN_X + 14;
            if (snapshot.showUpiQr && upiQrBuf) {
              try {
                doc.image(upiQrBuf, MARGIN_X + 14, cursorY + 24, { fit: [62, 62] });
                tx = MARGIN_X + 90;
              } catch {
                // Skip invalid buffer
              }
            }
            if (snapshot.showUpiId && snapshot.upiId) {
              doc
                .fillColor(C.GREY)
                .font('Helvetica-Bold')
                .fontSize(8)
                .text('Verified UPI ID', tx, cursorY + 34);
              doc
                .fillColor(C.NAVY)
                .font('Helvetica-Bold')
                .fontSize(9.5)
                .text(snapshot.upiId, tx, cursorY + 48);
            }
          }
          doc.restore();
          cursorY += payBlockH + 8;
        }

        if (hasInstructions && snapshot.paymentInstructions) {
          doc.font('Helvetica').fontSize(8);
          const ih =
            doc.heightOfString(snapshot.paymentInstructions, {
              width: CONTENT_W - 20,
            }) + 16;
          ensureSpace(ih + 6);
          doc.save();
          doc
            .roundedRect(MARGIN_X, cursorY, CONTENT_W, ih, 4)
            .fillAndStroke('#F8FBFE', '#D5E1EC');
          doc
            .fillColor(C.NAVY)
            .font('Helvetica-Bold')
            .fontSize(7.8)
            .text('Payment Instructions: ', MARGIN_X + 8, cursorY + 6, {
              continued: true,
            })
            .font('Helvetica')
            .fillColor('#1E293B')
            .text(snapshot.paymentInstructions, { width: CONTENT_W - 18 });
          doc.restore();
          cursorY += ih + 8;
        }
      }

      // =====================================================================
      // TERMS & CONDITIONS + SIGNATURES / AUTHORIZATION
      // =====================================================================
      const termsList =
        payload.terms && payload.terms.length > 0
          ? payload.terms
          : payload.notes
            ? [payload.notes]
            : [];

      const termsW = CONTENT_W * 0.54;
      const sigW = CONTENT_W - termsW - 12;

      doc.font('Helvetica').fontSize(7.8);
      let termsH = 26;
      for (const t of termsList) {
        termsH += doc.heightOfString(`• ${t}`, { width: termsW - 18 }) + 3;
      }
      if (payload.notes && payload.terms && payload.terms.length > 0) {
        termsH +=
          doc.heightOfString(`Notes: ${payload.notes}`, { width: termsW - 18 }) + 6;
      }

      const sigH = Math.max(98, payload.showCustomerSignature ? 116 : 98, termsH);
      ensureSpace(sigH + 6);

      doc.save();
      // Left: Terms
      doc
        .roundedRect(MARGIN_X, cursorY, termsW, sigH, 5)
        .fillAndStroke('#FFFFFF', '#D5E1EC');
      doc.roundedRect(MARGIN_X, cursorY, termsW, 20, 5).fill(C.LIGHT_BLUE);
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('Terms & Conditions', MARGIN_X + 10, cursorY + 5);

      let ty = cursorY + 26;
      for (const t of termsList) {
        doc.circle(MARGIN_X + 12, ty + 4, 1.8).fill(C.PRIMARY_BLUE);
        doc.fillColor('#1E293B').font('Helvetica').fontSize(7.8);
        const th = doc.heightOfString(t, { width: termsW - 26 });
        doc.text(t, MARGIN_X + 18, ty, { width: termsW - 26 });
        ty += th + 3;
      }
      if (payload.notes && payload.terms && payload.terms.length > 0) {
        doc
          .fillColor(C.GREY)
          .font('Helvetica-Oblique')
          .fontSize(7.6)
          .text(`Note: ${payload.notes}`, MARGIN_X + 10, ty + 2, {
            width: termsW - 20,
          });
      }

      // Right: Signatures & Authorization (NEVER invent signatures or seals)
      const sx = MARGIN_X + termsW + 12;
      doc
        .roundedRect(sx, cursorY, sigW, sigH, 5)
        .fillAndStroke('#FFFFFF', '#D5E1EC');
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('For LIFTCRAFT WORKS', sx + 10, cursorY + 8, {
          width: sigW - 70,
        });

      // Embed ONLY configured seal image
      if (sealBuf) {
        try {
          doc.image(sealBuf, sx + sigW - 64, cursorY + 8, { fit: [52, 52] });
        } catch {
          // Ignore invalid buffer
        }
      }

      // Embed ONLY configured authorized signature image
      if (signatureBuf) {
        try {
          doc.image(signatureBuf, sx + 12, cursorY + 24, { fit: [110, 32] });
        } catch {
          // Ignore invalid buffer
        }
      }

      const authLineY = cursorY + 62;
      doc
        .lineWidth(0.7)
        .moveTo(sx + 10, authLineY)
        .lineTo(sx + sigW - 10, authLineY)
        .stroke('#94A3B8');
      doc
        .fillColor(C.NAVY)
        .font('Helvetica-Bold')
        .fontSize(7.8)
        .text(
          snapshot.authorizedSignatoryName || 'Authorized Signatory',
          sx + 10,
          authLineY + 4,
          { width: sigW - 20 },
        );

      const prep = payload.preparedBy || snapshot.preparedByDefault;
      const chk = payload.checkedBy || snapshot.checkedByDefault;
      let staffY = authLineY + 16;
      if (prep || chk) {
        doc
          .fillColor(C.GREY)
          .font('Helvetica')
          .fontSize(7.2)
          .text(
            `${prep ? `Prepared by: ${prep}` : ''}${
              prep && chk ? '   |   ' : ''
            }${chk ? `Checked by: ${chk}` : ''}`,
            sx + 10,
            staffY,
            { width: sigW - 20 },
          );
        staffY += 12;
      }

      if (payload.showCustomerSignature) {
        const custLineY = Math.max(staffY + 14, cursorY + sigH - 16);
        doc
          .lineWidth(0.6)
          .moveTo(sx + 10, custLineY)
          .lineTo(sx + sigW - 10, custLineY)
          .stroke('#CBD5E1');
        doc
          .fillColor(C.GREY)
          .font('Helvetica-Bold')
          .fontSize(7.4)
          .text(
            `Customer Acceptance${
              payload.customerSignatureName ? `: ${payload.customerSignatureName}` : ''
            }`,
            sx + 10,
            custLineY + 3,
            { width: sigW - 20 },
          );
      }
      doc.restore();

      // =====================================================================
      // STAMP CONSISTENT HEADER + FOOTER ACROSS EVERY GENERATED PAGE
      // =====================================================================
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        this.drawPageHeader(doc);
        this.drawPageFooter(
          doc,
          i - range.start + 1,
          range.count,
          payload.documentNumber,
        );
      }

      doc.end();
    });
  }
}
