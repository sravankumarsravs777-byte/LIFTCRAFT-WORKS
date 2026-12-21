import { LCW_BRAND } from '@lcw/shared';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';

export interface TechnicianDossierPdfDocumentItem {
  source: 'KYC' | 'REGISTRATION';
  category: string;
  documentType: string;
  maskedDocumentNumber?: string;
  mimeType: string;
  sizeBytes?: number;
  reviewStatus?: string;
  uploadedAt?: Date | string;
  buffer?: Buffer;
}

export interface TechnicianDossierPdfInput {
  title: string;
  subtitle: string;
  referenceCode: string;
  generatedAt: Date;
  fullName: string;
  mobile: string;
  pinConfigured?: boolean;
  email?: string;
  address?: string;
  emergencyContact?: string;
  department?: string;
  designation?: string;
  joiningDate?: string;
  experienceYears?: number;
  skills?: string[];
  specializations?: string[];
  serviceAreas?: string[];
  statusLabel: string;
  verificationLabel: string;
  sourceLabel?: string;
  rejectionReason?: string;
  requestedInfoMessage?: string;
  profilePhoto?: { buffer: Buffer; mimeType: string };
  documents: TechnicianDossierPdfDocumentItem[];
}

const C = {
  primary: LCW_BRAND.PDF_COLORS.PRIMARY_BLUE,
  primaryDark: LCW_BRAND.PDF_COLORS.NAVY,
  white: LCW_BRAND.PDF_COLORS.WHITE,
  ink: '#0F172A',
  muted: LCW_BRAND.PDF_COLORS.GREY,
  border: '#D0D7DE',
};
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM_Y = 90;
const FOOTER_TOP_Y = 782;

function formatDate(input?: Date | string): string {
  if (!input) return '-';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function loadBrandLogo(): Buffer | undefined {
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
      return fs.readFileSync(candidate);
    }
  }
  return undefined;
}

function isEmbeddableRasterImage(mimeType?: string, buffer?: Buffer): boolean {
  if (!buffer || buffer.length < 8) return false;
  const normalized = (mimeType || '').toLowerCase();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg' || normalized === 'image/png') {
    return true;
  }
  // Magic byte fallback for JPEG / PNG
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  return isJpeg || isPng;
}

export async function buildTechnicianDossierPdf(
  input: TechnicianDossierPdfInput,
): Promise<Buffer> {
  const logoBuffer = loadBrandLogo();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      bufferPages: true,
      info: {
        Title: `${input.referenceCode} - ${input.fullName} Dossier`,
        Author: LCW_BRAND.COMPANY_NAME,
        Subject: input.title,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const drawHeader = (pageTitle: string) => {
      doc.rect(0, 0, PAGE_W, 8).fill(C.primary);
      doc.rect(0, 8, PAGE_W, HEADER_BOTTOM_Y - 12).fill(C.white);

      if (logoBuffer) {
        try {
          doc.image(logoBuffer, MARGIN_X, 18, { fit: [155, 48] });
        } catch {
          doc
            .font('Helvetica-Bold')
            .fontSize(15)
            .fillColor(C.primary)
            .text(LCW_BRAND.COMPANY_NAME, MARGIN_X, 24);
        }
      } else {
        doc
          .font('Helvetica-Bold')
          .fontSize(15)
          .fillColor(C.primary)
          .text(LCW_BRAND.COMPANY_NAME, MARGIN_X, 24);
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor(C.ink)
        .text(pageTitle.toUpperCase(), PAGE_W - MARGIN_X - 240, 20, {
          width: 240,
          align: 'right',
        });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(C.muted)
        .text(`Ref: ${input.referenceCode}`, PAGE_W - MARGIN_X - 240, 38, {
          width: 240,
          align: 'right',
        })
        .text(
          `Generated: ${formatDate(input.generatedAt)}`,
          PAGE_W - MARGIN_X - 240,
          50,
          { width: 240, align: 'right' },
        );

      doc
        .moveTo(MARGIN_X, HEADER_BOTTOM_Y - 4)
        .lineTo(PAGE_W - MARGIN_X, HEADER_BOTTOM_Y - 4)
        .lineWidth(1)
        .strokeColor(C.border)
        .stroke();
    };

    const drawFooter = (pageNo: number, totalPages: number) => {
      doc
        .moveTo(MARGIN_X, FOOTER_TOP_Y)
        .lineTo(PAGE_W - MARGIN_X, FOOTER_TOP_Y)
        .lineWidth(0.75)
        .strokeColor(C.border)
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(C.muted)
        .text(
          `${LCW_BRAND.COMPANY_NAME} — Confidential Technician Dossier`,
          MARGIN_X,
          FOOTER_TOP_Y + 8,
          { width: 340 },
        );
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(C.muted)
        .text(
          `Page ${pageNo} of ${totalPages}`,
          PAGE_W - MARGIN_X - 100,
          FOOTER_TOP_Y + 8,
          { width: 100, align: 'right' },
        );
    };

    drawHeader(input.title);

    let y = HEADER_BOTTOM_Y + 10;

    // Top Summary Card + Profile Photo on right
    const photoBoxW = 104;
    const photoBoxH = 120;
    const leftSummaryW = CONTENT_W - photoBoxW - 14;

    doc
      .roundedRect(MARGIN_X, y, leftSummaryW, photoBoxH, 6)
      .fillAndStroke('#F4F8FC', C.border);

    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor(C.primaryDark || C.primary)
      .text(input.fullName, MARGIN_X + 12, y + 12, { width: leftSummaryW - 24 });

    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(C.muted)
      .text(input.subtitle, MARGIN_X + 12, y + 32, { width: leftSummaryW - 24 });

    // Login Credentials highlight bar inside summary card
    doc
      .roundedRect(MARGIN_X + 12, y + 52, leftSummaryW - 24, 56, 4)
      .fillAndStroke('#FFFFFF', '#BFD6EC');

    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(C.primary)
      .text('TECHNICIAN APP LOGIN CREDENTIALS', MARGIN_X + 20, y + 58);

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(C.muted)
      .text('Login Mobile Number', MARGIN_X + 20, y + 73)
      .text('6-Digit Login PIN', MARGIN_X + 185, y + 73)
      .text('Status', MARGIN_X + 305, y + 73);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(C.ink)
      .text(input.mobile || '-', MARGIN_X + 20, y + 86)
      .text(
        input.pinConfigured !== false ? 'Secured (Hashed)' : 'Not Set',
        MARGIN_X + 185,
        y + 86,
      )
      .fontSize(9.5)
      .text(input.statusLabel, MARGIN_X + 305, y + 87, {
        width: leftSummaryW - 320,
      });

    // Profile Photo Card
    const photoX = MARGIN_X + leftSummaryW + 14;
    doc
      .roundedRect(photoX, y, photoBoxW, photoBoxH, 6)
      .fillAndStroke('#F8FAFC', C.border);

    if (
      input.profilePhoto &&
      isEmbeddableRasterImage(
        input.profilePhoto.mimeType,
        input.profilePhoto.buffer,
      )
    ) {
      try {
        doc.image(input.profilePhoto.buffer, photoX + 6, y + 6, {
          fit: [photoBoxW - 12, photoBoxH - 24],
          align: 'center',
          valign: 'center',
        });
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor(C.muted)
          .text('Profile Photo', photoX + 4, y + photoBoxH - 14, {
            width: photoBoxW - 8,
            align: 'center',
          });
      } catch {
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor(C.muted)
          .text('Photo Unavailable', photoX + 8, y + 52, {
            width: photoBoxW - 16,
            align: 'center',
          });
      }
    } else {
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(C.muted)
        .text('No Profile Photo', photoX + 8, y + 52, {
          width: photoBoxW - 16,
          align: 'center',
        });
    }

    y += photoBoxH + 16;

    // Personal & Employment Details Section
    const drawSectionHeader = (title: string) => {
      doc.rect(MARGIN_X, y, CONTENT_W, 22).fill(C.primary);
      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor(C.white)
        .text(title, MARGIN_X + 10, y + 6);
      y += 26;
    };

    const drawKeyValueRows = (
      rows: Array<[string, string]>,
    ) => {
      for (const [label, value] of rows) {
        const displayVal = value || '-';
        const rowH = Math.max(
          20,
          doc.heightOfString(displayVal, { width: CONTENT_W - 160 }) + 8,
        );
        if (y + rowH > FOOTER_TOP_Y - 14) {
          doc.addPage();
          drawHeader(input.title);
          y = HEADER_BOTTOM_Y + 12;
        }
        doc
          .rect(MARGIN_X, y, CONTENT_W, rowH)
          .fillAndStroke('#FFFFFF', C.border);
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(C.muted)
          .text(label, MARGIN_X + 10, y + 5, { width: 140 });
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor(C.ink)
          .text(displayVal, MARGIN_X + 152, y + 5, { width: CONTENT_W - 162 });
        y += rowH;
      }
    };

    drawSectionHeader('PERSONAL & EMPLOYMENT PROFILE');
    drawKeyValueRows([
      ['Technician / Request ID', input.referenceCode],
      ['Full Name', input.fullName],
      ['Registered Mobile', input.mobile],
      [
        '6-Digit App Login PIN',
        input.pinConfigured !== false
          ? 'Secured (One-Way Hash Configured - Reset via CRM if forgotten)'
          : 'Not Set (Reset in CRM)',
      ],
      ['Email Address', input.email || '-'],
      ['Emergency Contact', input.emergencyContact || '-'],
      ['Residential Address', input.address || '-'],
      ['Department', input.department || '-'],
      ['Designation', input.designation || '-'],
      ['Joining Date', input.joiningDate || '-'],
      [
        'Experience',
        typeof input.experienceYears === 'number'
          ? `${input.experienceYears} years`
          : '-',
      ],
      ['Skills', input.skills?.length ? input.skills.join(', ') : '-'],
      [
        'Specializations',
        input.specializations?.length ? input.specializations.join(', ') : '-',
      ],
      [
        'Service Areas',
        input.serviceAreas?.length ? input.serviceAreas.join(', ') : '-',
      ],
      ['Verification Status', input.verificationLabel],
      ['Account Status', input.statusLabel],
      ...(input.sourceLabel ? [['Onboarding Source', input.sourceLabel] as [string, string]] : []),
      ...(input.rejectionReason ? [['Rejection Reason', input.rejectionReason] as [string, string]] : []),
      ...(input.requestedInfoMessage
        ? [['Requested Info', input.requestedInfoMessage] as [string, string]]
        : []),
    ]);

    y += 14;
    if (y + 60 > FOOTER_TOP_Y - 14) {
      doc.addPage();
      drawHeader(input.title);
      y = HEADER_BOTTOM_Y + 12;
    }

    drawSectionHeader(`UPLOADED DOCUMENTS (${input.documents.length})`);
    if (input.documents.length === 0) {
      drawKeyValueRows([['Documents', 'No documents uploaded yet']]);
    } else {
      drawKeyValueRows(
        input.documents.map((item, idx) => [
          `Document #${idx + 1}`,
          [
            `${item.category} - ${item.documentType}`,
            item.maskedDocumentNumber ? `No: ${item.maskedDocumentNumber}` : null,
            item.reviewStatus ? `Status: ${item.reviewStatus}` : null,
            item.mimeType,
            item.uploadedAt ? `Uploaded: ${formatDate(item.uploadedAt)}` : null,
          ]
            .filter(Boolean)
            .join(' | '),
        ]),
      );
    }

    // Embedded Document Images on dedicated pages
    for (let i = 0; i < input.documents.length; i += 1) {
      const item = input.documents[i];
      doc.addPage();
      drawHeader(`${input.title} — Document Attachment ${i + 1}`);
      let docY = HEADER_BOTTOM_Y + 14;

      doc
        .roundedRect(MARGIN_X, docY, CONTENT_W, 44, 5)
        .fillAndStroke('#F4F8FC', C.border);
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(C.primaryDark || C.primary)
        .text(
          `${item.category} — ${item.documentType}`,
          MARGIN_X + 12,
          docY + 8,
        );
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(C.muted)
        .text(
          [
            `Source: ${item.source}`,
            item.maskedDocumentNumber ? `Doc No: ${item.maskedDocumentNumber}` : null,
            item.reviewStatus ? `Review: ${item.reviewStatus}` : null,
            `Type: ${item.mimeType}`,
            item.uploadedAt ? `Uploaded: ${formatDate(item.uploadedAt)}` : null,
          ]
            .filter(Boolean)
            .join('   •   '),
          MARGIN_X + 12,
          docY + 25,
          { width: CONTENT_W - 24 },
        );

      docY += 58;
      const boxH = FOOTER_TOP_Y - docY - 12;
      doc
        .roundedRect(MARGIN_X, docY, CONTENT_W, boxH, 6)
        .fillAndStroke('#FFFFFF', C.border);

      if (item.buffer && isEmbeddableRasterImage(item.mimeType, item.buffer)) {
        try {
          doc.image(item.buffer, MARGIN_X + 12, docY + 12, {
            fit: [CONTENT_W - 24, boxH - 24],
            align: 'center',
            valign: 'center',
          });
        } catch {
          doc
            .font('Helvetica')
            .fontSize(10)
            .fillColor(C.muted)
            .text(
              'Document image could not be rendered inline in PDF.',
              MARGIN_X + 20,
              docY + boxH / 2 - 10,
              { width: CONTENT_W - 40, align: 'center' },
            );
        }
      } else {
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor(C.muted)
          .text(
            item.mimeType === 'application/pdf'
              ? 'Uploaded file is a PDF document (metadata recorded above; view original attachment in CRM).'
              : 'Document binary preview is unavailable.',
            MARGIN_X + 24,
            docY + boxH / 2 - 14,
            { width: CONTENT_W - 48, align: 'center' },
          );
      }
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      drawFooter(i + 1, range.count);
    }

    doc.end();
  });
}
