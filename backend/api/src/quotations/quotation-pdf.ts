import {
  amountInWordsInr,
  BusinessDivision,
  type ComputedPricingTotals,
  GstSupplyType,
  LCW_BRAND,
  type QuotationAmcDetails,
  type QuotationCabinDesign,
  type QuotationCctvSpecs,
  type QuotationDeliverySchedule,
  type QuotationElectricalSpecs,
  type QuotationElevatorSpecs,
  type QuotationPaymentMilestone,
  type QuotationSignatoryDetails,
  type QuotationWarrantyDetails,
} from '@lcw/shared';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import type { ResolvedPdfPaymentSnapshot } from '../settings/settings.service';

export interface QuotationPdfCustomerInput {
  name: string;
  companyName?: string;
  customerCode?: string;
  billingAddress?: string;
  siteAddress?: string;
  phone?: string;
  email?: string;
  gstin?: string;
}

export interface QuotationPdfInput {
  quotationNumber: string;
  isDraft: boolean;
  status: string;
  version: number;
  issueDate: Date | string;
  validUntil?: Date | string;
  title: string;
  projectDescription?: string;
  projectCode?: string;
  projectLocation?: string;
  division: string;
  placeOfSupply?: string;
  customer: QuotationPdfCustomerInput;
  pricing: ComputedPricingTotals;
  elevatorSpecs?: QuotationElevatorSpecs;
  elevatorUnits?: QuotationElevatorSpecs[];
  cctvSpecs?: QuotationCctvSpecs;
  electricalSpecs?: QuotationElectricalSpecs;
  cabinDesign?: QuotationCabinDesign;
  safetyFeatures?: string[];
  scopeOfSupply?: Array<string | { label: string; included?: boolean }>;
  paymentMilestones?: QuotationPaymentMilestone[];
  warranty?: QuotationWarrantyDetails;
  amc?: QuotationAmcDetails;
  deliverySchedule?: QuotationDeliverySchedule;
  termsAndConditions: string[];
  signatory?: QuotationSignatoryDetails;
  paymentSnapshot?: ResolvedPdfPaymentSnapshot;
  signatureBuffer?: Buffer;
  sealBuffer?: Buffer;
}

const C = {
  navy: LCW_BRAND.PDF_COLORS.NAVY,
  blue: LCW_BRAND.PDF_COLORS.PRIMARY_BLUE,
  lightBlue: LCW_BRAND.PDF_COLORS.LIGHT_BLUE,
  softBg: '#F4F8FC',
  white: LCW_BRAND.PDF_COLORS.WHITE,
  grey: LCW_BRAND.PDF_COLORS.GREY,
  ink: '#0F172A',
  body: '#1E293B',
  border: '#CBD8E6',
  rowAlt: '#F8FBFE',
};

const PAGE_W = 595.28; // A4 portrait 210 mm
const PAGE_H = 841.89; // A4 portrait 297 mm
const MARGIN_X = 32;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM_Y = 82;
const FOOTER_TOP_Y = 774;
const MAX_CONTENT_Y = FOOTER_TOP_Y - 10;

function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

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

function decodeBase64Image(raw?: string): Buffer | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const cleaned = trimmed.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  try {
    const buf = Buffer.from(cleaned, 'base64');
    if (buf.length < 8) return undefined;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng =
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    return isJpeg || isPng ? buf : undefined;
  } catch {
    return undefined;
  }
}

function loadBrandLogo(): Buffer | undefined {
  const candidates = [
    path.resolve(process.cwd(), 'assets/lcw-logo.png'),
    path.resolve(process.cwd(), 'backend/api/assets/lcw-logo.png'),
    path.resolve(
      process.cwd(),
      'packages/shared/assets/brand/logo/lcw-logo-original.png',
    ),
    path.resolve(
      process.cwd(),
      '../../packages/shared/assets/brand/logo/lcw-logo-original.png',
    ),
    path.resolve(__dirname, '../../../assets/lcw-logo.png'),
    path.resolve(__dirname, '../../../../assets/lcw-logo.png'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return fs.readFileSync(c);
    }
  }
  return undefined;
}

function loadSymbolLogo(): Buffer | undefined {
  const candidates = [
    path.resolve(process.cwd(), 'assets/lcw-logo-symbol.png'),
    path.resolve(process.cwd(), 'backend/api/assets/lcw-logo-symbol.png'),
    path.resolve(
      process.cwd(),
      'packages/shared/assets/brand/logo/lcw-logo-symbol.png',
    ),
    path.resolve(
      process.cwd(),
      '../../packages/shared/assets/brand/logo/lcw-logo-symbol.png',
    ),
    path.resolve(__dirname, '../../../assets/lcw-logo-symbol.png'),
    path.resolve(__dirname, '../../../../assets/lcw-logo-symbol.png'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return fs.readFileSync(c);
    }
  }
  return loadBrandLogo();
}

export async function generatePremiumQuotationPdf(
  input: QuotationPdfInput,
): Promise<Buffer> {
  const logoBuffer = loadBrandLogo();
  const symbolBuffer = loadSymbolLogo();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      bufferPages: true,
      info: {
        Title: `${input.quotationNumber} - ${input.title}`,
        Author: LCW_BRAND.COMPANY_NAME,
        Subject: 'Commercial Quotation — Elevator Solutions',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const isCctv = input.division === BusinessDivision.CCTV_SECURITY;
    const isElectrical = input.division === BusinessDivision.ELECTRICAL;
    const deptTagline = isCctv
      ? 'CCTV & SECURITY SYSTEMS'
      : isElectrical
        ? 'ELECTRICAL SERVICES'
        : 'ELEVATOR SOLUTIONS';
    const deptOfferSub = isCctv
      ? 'CCTV & Surveillance Supply & Installation'
      : isElectrical
        ? 'Electrical Engineering & Supply'
        : 'Elevator Supply & Installation';

    const drawHeaderOnPage = () => {
      doc.save();
      // Full-bleed white header band with angled LCW Navy/Blue architectural motif
      doc.rect(0, 0, PAGE_W, HEADER_BOTTOM_Y).fill(C.white);
      doc.rect(0, 0, PAGE_W, 5).fill(C.blue);

      // Right angled banner
      doc
        .polygon(
          [PAGE_W - 235, 5],
          [PAGE_W, 5],
          [PAGE_W, 68],
          [PAGE_W - 265, 68],
        )
        .fill(C.navy);
      doc
        .polygon(
          [PAGE_W - 246, 5],
          [PAGE_W - 236, 5],
          [PAGE_W - 266, 68],
          [PAGE_W - 276, 68],
        )
        .fill(C.blue);

      if (logoBuffer) {
        try {
          doc.image(logoBuffer, MARGIN_X, 13, { fit: [135, 38] });
        } catch {
          doc
            .fillColor(C.navy)
            .font('Helvetica-Bold')
            .fontSize(15)
            .text('LCW | LIFTCRAFTWORKS', MARGIN_X, 18);
        }
      } else {
        doc
          .fillColor(C.navy)
          .font('Helvetica-Bold')
          .fontSize(15)
          .text('LCW | LIFTCRAFTWORKS', MARGIN_X, 18);
      }

      doc
        .fillColor(C.navy)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(deptTagline, MARGIN_X + 2, 52, { lineBreak: false })
        .fillColor(C.grey)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          'Sales  |  Installation  |  Modernization  |  Service & AMC',
          MARGIN_X + 2,
          62,
          { lineBreak: false },
        );

      // Right header title
      doc
        .fillColor(C.white)
        .font('Helvetica-Bold')
        .fontSize(17)
        .text(
          input.isDraft ? 'DRAFT QUOTATION' : 'QUOTATION',
          PAGE_W - 255,
          16,
          { width: 225, align: 'right' },
        );
      doc
        .fillColor(C.lightBlue)
        .font('Helvetica')
        .fontSize(8.5)
        .text(deptOfferSub, PAGE_W - 255, 38, {
          width: 225,
          align: 'right',
        });
      doc
        .fillColor('#CBD8E6')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(
          `${input.quotationNumber}  •  v${input.version}`,
          PAGE_W - 255,
          52,
          { width: 225, align: 'right' },
        );

      doc
        .moveTo(MARGIN_X, HEADER_BOTTOM_Y - 2)
        .lineTo(PAGE_W - MARGIN_X, HEADER_BOTTOM_Y - 2)
        .lineWidth(0.8)
        .stroke(C.border);
      doc.restore();
    };

    const drawWatermark = () => {
      if (!symbolBuffer) return;
      doc.save();
      doc.opacity(LCW_BRAND.WATERMARK_OPACITY.PDF);
      try {
        doc.image(symbolBuffer, PAGE_W / 2 - 110, PAGE_H / 2 - 90, {
          fit: [220, 220],
          align: 'center',
          valign: 'center',
        });
      } catch {
        // Optional watermark
      }
      doc.restore();
    };

    const drawFooterOnPage = (pageNum: number, totalPages: number) => {
      doc.save();
      // Main Navy bottom bar matching LCW reference footer
      doc.rect(0, FOOTER_TOP_Y, PAGE_W, PAGE_H - FOOTER_TOP_Y).fill(C.navy);

      doc
        .fillColor(C.white)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text('LIFTCRAFTWORKS', MARGIN_X, FOOTER_TOP_Y + 12, { lineBreak: false })
        .fillColor(C.lightBlue)
        .font('Helvetica')
        .fontSize(7.5)
        .text(deptTagline, MARGIN_X, FOOTER_TOP_Y + 25, { lineBreak: false });

      const companyAddr =
        input.paymentSnapshot?.companyAddress || 'Hyderabad, Telangana, India';
      doc
        .fillColor('#E2E8F0')
        .font('Helvetica')
        .fontSize(7.5)
        .text(companyAddr, MARGIN_X + 145, FOOTER_TOP_Y + 12, {
          width: 175,
          lineBreak: false,
        })
        .text(LCW_BRAND.CONTACT.EMAIL, MARGIN_X + 145, FOOTER_TOP_Y + 24, {
          width: 175,
          lineBreak: false,
        })
        .text(LCW_BRAND.CONTACT.MOBILE, MARGIN_X + 145, FOOTER_TOP_Y + 35, {
          width: 175,
          lineBreak: false,
        });

      doc
        .fillColor('#E2E8F0')
        .font('Helvetica')
        .fontSize(7.5)
        .text(`www.${LCW_BRAND.CONTACT.WEBSITE}`, MARGIN_X + 330, FOOTER_TOP_Y + 18, {
          width: 110,
          lineBreak: false,
        });

      doc
        .fillColor(C.lightBlue)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN_X - 95, FOOTER_TOP_Y + 14, {
          width: 95,
          align: 'right',
          lineBreak: false,
        })
        .fillColor('#CBD8E6')
        .font('Helvetica')
        .fontSize(6.5)
        .text(
          'Confidential Commercial Proposal',
          PAGE_W - MARGIN_X - 130,
          FOOTER_TOP_Y + 28,
          { width: 130, align: 'right', lineBreak: false },
        );

      doc.restore();
    };

    drawWatermark();
    drawHeaderOnPage();
    let y = HEADER_BOTTOM_Y + 8;

    const ensureSpace = (neededH: number, onNewPage?: () => void) => {
      if (y + neededH <= MAX_CONTENT_Y) return;
      doc.addPage();
      drawWatermark();
      drawHeaderOnPage();
      y = HEADER_BOTTOM_Y + 10;
      if (onNewPage) onNewPage();
    };

    const drawSectionBanner = (
      title: string,
      x = MARGIN_X,
      w = CONTENT_W,
      atY = y,
    ): number => {
      doc.save();
      doc.roundedRect(x, atY, w, 19, 4).fill(C.lightBlue);
      doc
        .fillColor(C.navy)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(title, x + 9, atY + 5, { width: w - 18 });
      doc.restore();
      return atY + 23;
    };

    // =========================================================================
    // TOP BLOCK: CUSTOMER DETAILS (LEFT) & QUOTATION INFORMATION (RIGHT)
    // =========================================================================
    const leftW = 262;
    const rightW = CONTENT_W - leftW - 14;
    const leftLines: Array<{ text: string; bold?: boolean }> = [
      { text: 'To,', bold: false },
      { text: input.customer.companyName || input.customer.name, bold: true },
    ];
    if (
      input.customer.companyName &&
      input.customer.name &&
      input.customer.companyName !== input.customer.name
    ) {
      leftLines.push({ text: `Attn: ${input.customer.name}` });
    }
    if (input.customer.billingAddress) {
      leftLines.push({ text: input.customer.billingAddress });
    }
    if (
      input.customer.siteAddress &&
      input.customer.siteAddress !== input.customer.billingAddress
    ) {
      leftLines.push({ text: `Site: ${input.customer.siteAddress}` });
    }
    if (input.customer.phone) {
      leftLines.push({ text: `Phone: ${input.customer.phone}` });
    }
    if (input.customer.email) {
      leftLines.push({ text: `Email: ${input.customer.email}` });
    }
    if (input.customer.gstin) {
      leftLines.push({ text: `GSTIN: ${input.customer.gstin}` });
    }

    const validityStr = input.validUntil
      ? `Till ${formatDate(input.validUntil)}`
      : '30 Days from Issue';

    const metaRows: Array<[string, string]> = [
      ['Quotation No.', input.quotationNumber],
      ['Date', formatDate(input.issueDate)],
      ['Validity', validityStr],
      ['Project', input.title],
      [
        'Location',
        input.projectLocation || input.customer.siteAddress || input.placeOfSupply || '-',
      ],
      ['Revision', `v${input.version}`],
      ['Status', input.isDraft ? 'DRAFT (Preview)' : input.status],
    ];

    doc.font('Helvetica').fontSize(8.2);
    let leftH = 12;
    for (const l of leftLines) {
      leftH += doc.heightOfString(l.text, { width: leftW - 14 }) + 2.5;
    }
    let rightH = 12;
    for (const [, val] of metaRows) {
      rightH += Math.max(13, doc.heightOfString(val, { width: rightW - 95 }) + 2.5);
    }
    const topH = Math.max(leftH, rightH, 92);

    doc.save();
    doc
      .roundedRect(MARGIN_X, y, CONTENT_W, topH + 6, 5)
      .fillAndStroke('#FFFFFF', C.border);
    doc
      .moveTo(MARGIN_X + leftW + 6, y + 8)
      .lineTo(MARGIN_X + leftW + 6, y + topH - 2)
      .lineWidth(0.6)
      .stroke(C.border);

    let ly = y + 8;
    for (const l of leftLines) {
      doc
        .fillColor(l.bold ? C.navy : C.body)
        .font(l.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(l.bold ? 9.5 : 8.2);
      const h = doc.heightOfString(l.text, { width: leftW - 14 });
      doc.text(l.text, MARGIN_X + 10, ly, { width: leftW - 14 });
      ly += h + 2.5;
    }

    const rx = MARGIN_X + leftW + 14;
    let ry = y + 8;
    for (const [label, val] of metaRows) {
      doc
        .fillColor(C.navy)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(label, rx, ry, { width: 78 });
      doc
        .fillColor(C.ink)
        .font('Helvetica')
        .fontSize(8.2);
      const vh = doc.heightOfString(val, { width: rightW - 92 });
      doc.text(`:  ${val}`, rx + 80, ry, { width: rightW - 88 });
      ry += Math.max(13, vh + 2.5);
    }
    doc.restore();
    y += topH + 14;

    // =========================================================================
    // SECTION 1: TECHNICAL & COMMERCIAL PROPOSAL
    // =========================================================================
    ensureSpace(190);
    doc.save();
    doc
      .fillColor(C.navy)
      .font('Helvetica-Bold')
      .fontSize(13.5)
      .text('Technical & Commercial Proposal', MARGIN_X, y);
    y += 17;
    const subHeadline =
      input.projectDescription?.trim() ||
      `Commercial & Technical Proposal for ${input.title}`;
    doc
      .fillColor(C.body)
      .font('Helvetica')
      .fontSize(9)
      .text(subHeadline, MARGIN_X, y, { width: CONTENT_W });
    y += doc.heightOfString(subHeadline, { width: CONTENT_W }) + 8;
    doc.restore();

    const specs = input.elevatorSpecs || {};
    const cctv = input.cctvSpecs || {};
    const elec = input.electricalSpecs || {};

    const specRows: Array<[string, string]> = isCctv
      ? (
          [
            ['System Type', cctv.systemType || ''],
            ['Camera Tech', cctv.cameraTechnology || ''],
            ['Camera Qty', cctv.cameraQuantity || ''],
            ['Resolution', cctv.cameraResolution || ''],
            ['Camera Type', cctv.cameraType || ''],
            ['Camera Brand', cctv.cameraBrand || ''],
            ['Camera Model', cctv.cameraModel || ''],
            ['DVR / NVR', cctv.dvrNvr || ''],
            ['Channels', cctv.recordingChannels || ''],
            ['Hard Disk', cctv.hardDisk || ''],
            ['PoE Switch', cctv.poeSwitch || ''],
            ['Network Cable', cctv.networkCable || ''],
            ['Power Supply', cctv.powerSupply || ''],
            ['Location', cctv.installationLocation || ''],
            ['Remote View', cctv.remoteViewing || ''],
            ['Retention', cctv.retentionRequirement || ''],
          ] satisfies Array<[string, string]>
        ).filter(([, v]) => Boolean(v && v.trim()))
      : isElectrical
        ? (
            [
              ['Work Category', elec.workCategory || ''],
              ['Supply Type', elec.supplyType || ''],
              ['Supply Voltage', elec.supplyVoltage || ''],
              ['Connected Load', elec.connectedLoad || ''],
              ['Wiring Type', elec.wiringType || ''],
              ['Cable Material', elec.cableMaterial || ''],
              ['Cable Size', elec.cableSize || ''],
              ['Conduit Type', elec.conduitType || ''],
              ['Panel Type', elec.distributionPanel || ''],
              ['MCB / MCCB', [elec.mcb, elec.mccb].filter(Boolean).join(' / ')],
              ['RCCB / RCBO', elec.rccbRcbo || ''],
              ['Earthing System', elec.earthingSystem || ''],
              ['Lighting', elec.lighting || ''],
              ['Switches & Sockets', elec.switchesAndSockets || ''],
              ['Generator / UPS', [elec.generatorConnection ? `Gen: ${elec.generatorConnection}` : '', elec.upsInverter ? `UPS: ${elec.upsInverter}` : ''].filter(Boolean).join(' | ')],
            ] satisfies Array<[string, string]>
          ).filter(([, v]) => Boolean(v && v.trim()))
        : (
            [
              ['Elevator Type', specs.elevatorType || ''],
              [
                'Building Config',
                [
                  specs.buildingConfiguration,
                  specs.numberOfStops ? `${specs.numberOfStops} Stops` : undefined,
                  specs.numberOfOpenings
                    ? `${specs.numberOfOpenings} Openings`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(' / '),
              ],
              [
                'Floors',
                specs.numberOfFloors !== undefined && specs.numberOfFloors !== ''
                  ? String(specs.numberOfFloors)
                  : '',
              ],
              [
                'Capacity',
                specs.capacity ||
                  [
                    specs.persons ? `${specs.persons} Persons` : undefined,
                    specs.ratedLoad,
                  ]
                    .filter(Boolean)
                    .join(' / '),
              ],
              ['Speed', specs.speed || ''],
              ['Drive System', specs.driveSystem || ''],
              ['Machine Room', specs.machineRoomType || ''],
              ['Door Type', specs.doorType || ''],
              ['Cabin Material', specs.cabinMaterial || ''],
              ['Cabin Finish', specs.cabinFinish || ''],
              ['Flooring', specs.flooring || ''],
              ['Power Supply', specs.powerSupply || ''],
              ['Controller', specs.controller || ''],
            ] satisfies Array<[string, string]>
          ).filter(([, v]) => Boolean(v && v.trim()));

    const cabinHeroBuf = decodeBase64Image(input.cabinDesign?.heroImageBase64);
    const showLiftVisual = !isCctv && !isElectrical;
    const hasHeroOrSpecs = specRows.length > 0 || Boolean(cabinHeroBuf);

    if (hasHeroOrSpecs) {
      const imgW = showLiftVisual || cabinHeroBuf ? 195 : 0;
      const tblW = imgW > 0 ? CONTENT_W - imgW - 12 : CONTENT_W;
      const effectiveRows: Array<[string, string]> =
        specRows.length > 0
          ? specRows
          : [['Proposal Scope', `${input.division.replace(/_/g, ' ')} — ${input.title}`]];
      const specRowH = 15;
      const specBoxH = Math.max(showLiftVisual || cabinHeroBuf ? 158 : 80, effectiveRows.length * specRowH + 26);

      ensureSpace(specBoxH + 10);
      const blockStartY = y;

      if (imgW > 0) {
        doc.save();
        doc
          .roundedRect(MARGIN_X, blockStartY, imgW, specBoxH, 5)
          .fillAndStroke(C.softBg, C.border);
        if (cabinHeroBuf) {
          try {
            doc.image(cabinHeroBuf, MARGIN_X + 6, blockStartY + 6, {
              fit: [imgW - 12, specBoxH - 12],
              align: 'center',
              valign: 'center',
            });
          } catch {
            // fallback vector drawn below if needed
          }
        } else {
          const cx = MARGIN_X + 18;
          const cy = blockStartY + 14;
          const cw = imgW - 36;
          const ch = specBoxH - 38;
          doc.rect(cx, cy, cw, ch).fillAndStroke('#DCE6F1', '#94A3B8');
          doc.rect(cx + 12, cy + 12, cw - 24, ch - 18).fillAndStroke('#E8EFF7', '#64748B');
          doc.moveTo(cx + cw / 2, cy + 12).lineTo(cx + cw / 2, cy + ch - 6).lineWidth(1).stroke(C.navy);
          doc.rect(cx + 24, cy + 4, cw - 48, 5).fill(C.lightBlue);
          doc.rect(cx + 18, cy + ch * 0.56, cw - 36, 3).fill('#94A3B8');
          doc.rect(cx + cw - 11, cy + 28, 7, 36).fill(C.navy);
          doc.circle(cx + cw - 7.5, cy + 34, 1.5).fill(C.blue);
          doc
            .fillColor(C.navy)
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .text(
              specs.cabinFinish || specs.cabinMaterial || 'Proposed Elevator Cabin',
              MARGIN_X + 8,
              blockStartY + specBoxH - 18,
              { width: imgW - 16, align: 'center' },
            );
        }
        doc.restore();
      }

      const specX = imgW > 0 ? MARGIN_X + imgW + 12 : MARGIN_X;
      const specBannerTitle = isCctv
        ? 'Proposed CCTV & Security System — Key Details'
        : isElectrical
          ? 'Proposed Electrical Services — Key Details'
          : 'Proposed Elevator — Key Details';
      drawSectionBanner(specBannerTitle, specX, tblW, blockStartY);
      let sy = blockStartY + 22;
      effectiveRows.forEach(([k, v], idx) => {
        doc.save();
        if (idx % 2 === 1) {
          doc.rect(specX, sy, tblW, specRowH).fill(C.rowAlt);
        }
        doc
          .moveTo(specX, sy + specRowH)
          .lineTo(specX + tblW, sy + specRowH)
          .lineWidth(0.4)
          .stroke('#E2E8F0');
        doc
          .fillColor(C.navy)
          .font('Helvetica-Bold')
          .fontSize(7.8)
          .text(k, specX + 6, sy + 4, { width: imgW > 0 ? 92 : 130 });
        doc
          .fillColor(C.ink)
          .font('Helvetica')
          .fontSize(7.8)
          .text(v, specX + (imgW > 0 ? 100 : 140), sy + 4, { width: tblW - (imgW > 0 ? 104 : 144) });
        doc.restore();
        sy += specRowH;
      });

      y = Math.max(blockStartY + specBoxH, sy) + 12;
    }

    // Multi-elevator additional units table if multiple units specified
    if (input.elevatorUnits && input.elevatorUnits.length > 1) {
      ensureSpace(64);
      y = drawSectionBanner(
        `Proposed Elevator Units Summary (${input.elevatorUnits.length} Units)`,
      );
      input.elevatorUnits.forEach((unit, idx) => {
        const line = [
          `Unit ${idx + 1}:`,
          unit.elevatorType,
          unit.buildingConfiguration,
          unit.capacity || (unit.persons ? `${unit.persons} Persons` : ''),
          unit.speed,
          unit.cabinMaterial,
          unit.doorType,
        ]
          .filter(Boolean)
          .join(' | ');
        doc.font('Helvetica').fontSize(8);
        const h = Math.max(16, doc.heightOfString(line, { width: CONTENT_W - 16 }) + 6);
        ensureSpace(h);
        doc.save();
        doc.rect(MARGIN_X, y, CONTENT_W, h).fillAndStroke(idx % 2 ? C.rowAlt : C.white, C.border);
        doc.fillColor(C.ink).text(line, MARGIN_X + 8, y + 4, { width: CONTENT_W - 16 });
        doc.restore();
        y += h;
      });
      y += 10;
    }

    // =========================================================================
    // SECTION 2 & SECTION 3: CABIN DESIGN & FINISH (LEFT) + KEY FEATURES & SAFETY (RIGHT)
    // =========================================================================
    const swatches = !isCctv && !isElectrical
      ? input.cabinDesign?.swatches?.length
        ? input.cabinDesign.swatches
        : [
            {
              title: specs.cabinMaterial || 'SS 304 Hairline Finish',
              caption: specs.cabinFinish || 'Hairline Stainless Steel',
            },
            {
              title: 'Mirror Back Panel',
              caption: input.cabinDesign?.ceilingDesign || 'Full / Center Mirror',
            },
            {
              title: specs.flooring || 'Granite Flooring',
              caption: input.cabinDesign?.cabinLighting || 'LED Designer Ceiling',
            },
          ]
      : (input.cabinDesign?.swatches || []);
    const features = input.safetyFeatures?.filter(Boolean) || [];

    if (swatches.length > 0 || features.length > 0) {
      const showCabinLeft = swatches.length > 0;
      const leftColW = showCabinLeft ? 248 : 0;
      const rightColW = showCabinLeft ? CONTENT_W - leftColW - 14 : CONTENT_W;
      const featureRowsCount = Math.ceil(Math.max(features.length, 2) / 2);
      const blockH = Math.max(showCabinLeft ? 96 : 62, featureRowsCount * 20 + 28);
      ensureSpace(blockH + 8);
      const sec2Y = y;

      if (showCabinLeft) {
        drawSectionBanner('Cabin Design & Finish', MARGIN_X, leftColW, sec2Y);
        const swatchCount = Math.min(3, swatches.length);
        const swGap = 8;
        const swW = (leftColW - swGap * (swatchCount - 1)) / swatchCount;
        swatches.slice(0, 3).forEach((sw, idx) => {
          const sx = MARGIN_X + idx * (swW + swGap);
          const sy = sec2Y + 25;
          const imgBuf = decodeBase64Image(sw.imageBase64);
          doc.save();
          doc.roundedRect(sx, sy, swW, 44, 4).fillAndStroke('#DCE6F1', C.border);
          if (imgBuf) {
            try {
              doc.image(imgBuf, sx + 2, sy + 2, {
                fit: [swW - 4, 40],
                align: 'center',
                valign: 'center',
              });
            } catch {
              // Keep neutral fill
            }
          } else {
            const tone = idx === 0 ? '#CBD5E1' : idx === 1 ? '#E2E8F0' : '#334155';
            doc.roundedRect(sx + 3, sy + 3, swW - 6, 38, 3).fill(tone);
            if (idx === 1) {
              doc.polygon([sx + 10, sy + 3], [sx + 26, sy + 3], [sx + 12, sy + 41], [sx + 3, sy + 41]).fill('#F8FAFC');
            }
          }
          doc
            .fillColor(C.navy)
            .font('Helvetica-Bold')
            .fontSize(7.3)
            .text(sw.title, sx, sy + 47, { width: swW, align: 'center' });
          doc.restore();
        });

        const cabinExtras = [
          input.cabinDesign?.ceilingDesign ? `Ceiling: ${input.cabinDesign.ceilingDesign}` : '',
          input.cabinDesign?.cabinLighting ? `Lighting: ${input.cabinDesign.cabinLighting}` : '',
          input.cabinDesign?.copAndLop ? `COP/LOP: ${input.cabinDesign.copAndLop}` : '',
        ]
          .filter(Boolean)
          .join('  •  ');
        if (cabinExtras) {
          doc
            .fillColor(C.grey)
            .font('Helvetica')
            .fontSize(7.2)
            .text(cabinExtras, MARGIN_X, sec2Y + 86, { width: leftColW });
        }
      }

      const fX = showCabinLeft ? MARGIN_X + leftColW + 14 : MARGIN_X;
      const featTitle = isCctv
        ? 'Key Surveillance Features'
        : isElectrical
          ? 'Electrical Safety & Protection'
          : 'Key Features & Safety';
      drawSectionBanner(featTitle, fX, rightColW, sec2Y);
      const halfF = (rightColW - 8) / 2;
      (features.length > 0
        ? features
        : isCctv
          ? ['24x7 HD / IP Recording', 'Mobile App Remote Viewing', 'Night Vision IR / ColorVu', 'Motion Detection Alerts']
          : isElectrical
            ? ['MCB / MCCB Overload Protection', 'RCCB / RCBO Earth Leakage Safety', 'Dedicated Copper/GI Earthing', 'Megger & Polarity Verification']
            : ['Automatic Rescue Device (ARD)', 'Overload Protection', 'Door Interlock Safety', 'Infrared Door Sensor']
      ).forEach((feat, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const fx = fX + col * (halfF + 8);
        const fy = sec2Y + 26 + row * 19;
        doc.save();
        doc.circle(fx + 5, fy + 5, 4.2).fill(C.lightBlue).stroke(C.blue);
        doc
          .fillColor(C.blue)
          .font('Helvetica-Bold')
          .fontSize(6.5)
          .text('✓', fx + 2.8, fy + 2);
        doc
          .fillColor(C.body)
          .font('Helvetica')
          .fontSize(7.6)
          .text(feat, fx + 13, fy + 1.5, { width: halfF - 14 });
        doc.restore();
      });

      y = sec2Y + blockH + 10;
    }

    // =========================================================================
    // SECTION 4: SCOPE OF SUPPLY
    // =========================================================================
    const scopeList = (input.scopeOfSupply || [])
      .map((s) =>
        typeof s === 'string'
          ? { label: s, included: true }
          : { label: s.label, included: s.included !== false },
      )
      .filter((s) => s.label && s.included);

    if (scopeList.length > 0) {
      const scopeRows = Math.ceil(scopeList.length / 2);
      const scopeH = 26 + scopeRows * 16;
      ensureSpace(scopeH + 6);
      y = drawSectionBanner('Scope of Supply');
      const colW = (CONTENT_W - 14) / 2;
      scopeList.forEach((item, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const sx = MARGIN_X + col * (colW + 14);
        const sy = y + row * 16;
        doc.save();
        doc
          .fillColor(C.blue)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('✓', sx + 4, sy);
        doc
          .fillColor(C.ink)
          .font('Helvetica')
          .fontSize(8.2)
          .text(item.label, sx + 18, sy, { width: colW - 20 });
        doc.restore();
      });
      y += scopeRows * 16 + 10;
    }

    // =========================================================================
    // SECTION 5: COMMERCIAL OFFER TABLE (MULTI-PAGE WITH REPEATING HEADERS)
    // =========================================================================
    ensureSpace(85);
    y = drawSectionBanner('Commercial Offer');

    const cols = [
      { label: 'Sl.No', x: MARGIN_X, w: 32, align: 'center' as const },
      { label: 'Description', x: MARGIN_X + 32, w: 204, align: 'left' as const },
      { label: 'HSN/SAC', x: MARGIN_X + 236, w: 54, align: 'center' as const },
      { label: 'Qty', x: MARGIN_X + 290, w: 40, align: 'right' as const },
      { label: 'Unit', x: MARGIN_X + 330, w: 44, align: 'center' as const },
      { label: 'Rate (Rs.)', x: MARGIN_X + 374, w: 76, align: 'right' as const },
      {
        label: 'Amount (Rs.)',
        x: MARGIN_X + 450,
        w: CONTENT_W - 450,
        align: 'right' as const,
      },
    ];

    const drawCommercialTableHeader = () => {
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, 21).fill(C.navy);
      doc.fillColor(C.white).font('Helvetica-Bold').fontSize(8);
      for (const col of cols) {
        doc.text(col.label, col.x + 4, y + 6, {
          width: col.w - 8,
          align: col.align,
        });
      }
      doc.restore();
      y += 21;
    };

    drawCommercialTableHeader();

    input.pricing.items.forEach((item, idx) => {
      const descLabel = item.itemType
        ? `${item.description} (${item.itemType})`
        : item.description;
      doc.font('Helvetica').fontSize(8.2);
      const descH = doc.heightOfString(descLabel, { width: cols[1].w - 8 });
      const rowH = Math.max(20, descH + 9);

      ensureSpace(rowH + 4, drawCommercialTableHeader);

      doc.save();
      if (idx % 2 === 1) {
        doc.rect(MARGIN_X, y, CONTENT_W, rowH).fill(C.rowAlt);
      }
      doc.rect(MARGIN_X, y, CONTENT_W, rowH).lineWidth(0.5).stroke(C.border);

      const ty = y + 5;
      doc.fillColor(C.ink).font('Helvetica').fontSize(8);
      doc.text(String(idx + 1), cols[0].x + 3, ty, {
        width: cols[0].w - 6,
        align: 'center',
      });
      doc.text(descLabel, cols[1].x + 4, ty, {
        width: cols[1].w - 8,
        align: 'left',
      });
      doc.text(item.hsnSac || '-', cols[2].x + 3, ty, {
        width: cols[2].w - 6,
        align: 'center',
      });
      doc.text(String(item.quantity), cols[3].x + 3, ty, {
        width: cols[3].w - 6,
        align: 'right',
      });
      doc.text(item.unit || 'unit', cols[4].x + 3, ty, {
        width: cols[4].w - 6,
        align: 'center',
      });
      doc.text(
        item.unitPrice.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        cols[5].x + 3,
        ty,
        { width: cols[5].w - 6, align: 'right' },
      );
      doc.font('Helvetica-Bold').text(
        item.lineTotal.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        cols[6].x + 3,
        ty,
        { width: cols[6].w - 6, align: 'right' },
      );
      doc.restore();
      y += rowH;
    });

    // Financial Summary aligned with backend pricing totals
    const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
      { label: 'Sub Total', value: formatInr(input.pricing.subtotal) },
    ];
    if (input.pricing.discountAmount > 0 || input.pricing.discountPercent > 0) {
      summaryRows.push({
        label: `Discount (${input.pricing.discountPercent}%)`,
        value: `- ${formatInr(input.pricing.discountAmount)}`,
      });
    }
    if (input.pricing.otherCharges > 0) {
      summaryRows.push({
        label: 'Additional / Other Charges',
        value: formatInr(input.pricing.otherCharges),
      });
    }
    summaryRows.push({
      label: 'Taxable Amount',
      value: formatInr(input.pricing.taxableAmount),
    });

    if (input.pricing.supplyType === GstSupplyType.INTER_STATE) {
      summaryRows.push({
        label: `IGST @ ${input.pricing.gstRatePercent}%`,
        value: formatInr(input.pricing.igstAmount),
      });
    } else if (input.pricing.supplyType === GstSupplyType.EXEMPT) {
      summaryRows.push({ label: 'GST (Exempt)', value: formatInr(0) });
    } else {
      const halfRate = input.pricing.gstRatePercent / 2;
      summaryRows.push({
        label: `CGST @ ${halfRate}%`,
        value: formatInr(input.pricing.cgstAmount),
      });
      summaryRows.push({
        label: `SGST @ ${halfRate}%`,
        value: formatInr(input.pricing.sgstAmount),
      });
    }
    if (input.pricing.roundOff !== 0) {
      summaryRows.push({
        label: 'Round Off',
        value: `${input.pricing.roundOff >= 0 ? '+' : ''} ${formatInr(input.pricing.roundOff)}`,
      });
    }

    const finH = summaryRows.length * 17 + 44;
    ensureSpace(finH + 8);

    const wordsStr = `Amount in Words: ${amountInWordsInr(input.pricing.grandTotal)}`;
    const sumBoxW = 240;
    const wordsBoxW = CONTENT_W - sumBoxW - 12;

    // Left: INR in Words Box
    doc.save();
    doc
      .roundedRect(MARGIN_X, y + 6, wordsBoxW, finH - 8, 5)
      .fillAndStroke(C.softBg, C.border);
    doc
      .fillColor(C.navy)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('COMMERCIAL VALUE IN WORDS', MARGIN_X + 10, y + 14, {
        width: wordsBoxW - 20,
      })
      .fillColor(C.ink)
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text(wordsStr, MARGIN_X + 10, y + 28, { width: wordsBoxW - 20 });

    // Right: Totals Breakdown + Grand Total Navy Highlight
    const sumX = MARGIN_X + wordsBoxW + 12;
    let sy = y + 6;
    summaryRows.forEach((sr) => {
      doc
        .rect(sumX, sy, sumBoxW, 17)
        .fillAndStroke(C.white, C.border);
      doc
        .fillColor(C.body)
        .font(sr.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.2)
        .text(sr.label, sumX + 8, sy + 4, { width: 132 });
      doc
        .fillColor(C.ink)
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .text(sr.value, sumX + 138, sy + 4, { width: sumBoxW - 146, align: 'right' });
      sy += 17;
    });

    doc.rect(sumX, sy, sumBoxW, 24).fill(C.navy);
    doc
      .fillColor(C.white)
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('Grand Total (INR)', sumX + 8, sy + 7, { width: 120 })
      .fontSize(10.5)
      .text(formatInr(input.pricing.grandTotal), sumX + 125, sy + 6.5, {
        width: sumBoxW - 133,
        align: 'right',
      });
    doc.restore();
    y = Math.max(y + finH + 8, sy + 32);

    // =========================================================================
    // SECTION 6: PAYMENT TERMS (CONFIGURABLE MILESTONES — NEVER HARDCODED)
    // =========================================================================
    const milestones = input.paymentMilestones?.filter((m) => m.label) || [];
    const fallbackInstructions = input.paymentSnapshot?.paymentInstructions;
    if (milestones.length > 0 || fallbackInstructions) {
      ensureSpace(64);
      y = drawSectionBanner('Payment Terms');
      if (milestones.length > 0) {
        const count = Math.min(4, milestones.length);
        const gap = 8;
        const cardW = (CONTENT_W - gap * (count - 1)) / count;
        const rowsNeeded = Math.ceil(milestones.length / 4);
        for (let row = 0; row < rowsNeeded; row += 1) {
          ensureSpace(46);
          const slice = milestones.slice(row * 4, (row + 1) * 4);
          slice.forEach((m, idx) => {
            const mx = MARGIN_X + idx * (cardW + gap);
            doc.save();
            doc
              .roundedRect(mx, y, cardW, 42, 4)
              .fillAndStroke(C.rowAlt, C.border);
            doc
              .fillColor(C.navy)
              .font('Helvetica-Bold')
              .fontSize(10.5)
              .text(
                m.percentage !== undefined ? `${m.percentage}%` : 'Milestone',
                mx + 6,
                y + 6,
                { width: cardW - 12, align: 'center' },
              );
            doc
              .fillColor(C.body)
              .font('Helvetica')
              .fontSize(7.5)
              .text(m.label, mx + 6, y + 20, {
                width: cardW - 12,
                align: 'center',
              });
            doc.restore();
          });
          y += 48;
        }
      } else if (fallbackInstructions) {
        doc.font('Helvetica').fontSize(8.2);
        const h = doc.heightOfString(fallbackInstructions, { width: CONTENT_W - 16 }) + 10;
        ensureSpace(h);
        doc.save();
        doc.roundedRect(MARGIN_X, y, CONTENT_W, h, 4).fillAndStroke(C.rowAlt, C.border);
        doc.fillColor(C.body).text(fallbackInstructions, MARGIN_X + 8, y + 5, {
          width: CONTENT_W - 16,
        });
        doc.restore();
        y += h + 6;
      }
      y += 4;
    }

    // =========================================================================
    // SECTION 7, 8, 9: WARRANTY | AMC (OPTIONAL) | DELIVERY & INSTALLATION
    // =========================================================================
    const hasWarranty = Boolean(
      input.warranty &&
        (input.warranty.period || input.warranty.coverage || input.warranty.startDate),
    );
    const hasAmc = Boolean(
      input.amc &&
        (input.amc.annualCharges !== undefined ||
          input.amc.coverage ||
          input.amc.serviceFrequency ||
          input.amc.optional !== undefined),
    );
    const hasDelivery = Boolean(
      input.deliverySchedule &&
        (input.deliverySchedule.estimatedDelivery ||
          input.deliverySchedule.installationDuration ||
          input.deliverySchedule.siteReadinessConditions),
    );

    if (hasWarranty || hasAmc || hasDelivery) {
      const colGap = 10;
      const cardW = (CONTENT_W - colGap * 2) / 3;
      const warrantyText = [
        input.warranty?.period ? `Period: ${input.warranty.period}` : '',
        input.warranty?.startDate ? `Starts: ${input.warranty.startDate}` : '',
        input.warranty?.coverage || '',
        input.warranty?.exclusions ? `Excl: ${input.warranty.exclusions}` : '',
      ]
        .filter(Boolean)
        .join('\n') || 'As per LCW Standard Terms';

      const amcText = [
        input.amc?.optional ? 'Optional AMC Available' : '',
        input.amc?.annualCharges !== undefined
          ? `Charges: ${formatInr(input.amc.annualCharges)} / yr`
          : '',
        input.amc?.serviceFrequency ? `Frequency: ${input.amc.serviceFrequency}` : '',
        input.amc?.coverage || '',
        input.amc?.exclusions ? `Excl: ${input.amc.exclusions}` : '',
      ]
        .filter(Boolean)
        .join('\n') || 'Optional AMC on request';

      const delivText = [
        input.deliverySchedule?.estimatedDelivery
          ? `Delivery: ${input.deliverySchedule.estimatedDelivery}`
          : '',
        input.deliverySchedule?.installationDuration
          ? `Installation: ${input.deliverySchedule.installationDuration}`
          : '',
        input.deliverySchedule?.siteReadinessConditions
          ? `Site Ready: ${input.deliverySchedule.siteReadinessConditions}`
          : '',
      ]
        .filter(Boolean)
        .join('\n') || 'Subject to site readiness & PO';

      doc.font('Helvetica').fontSize(7.6);
      const h1 = doc.heightOfString(warrantyText, { width: cardW - 14 });
      const h2 = doc.heightOfString(amcText, { width: cardW - 14 });
      const h3 = doc.heightOfString(delivText, { width: cardW - 14 });
      const triH = Math.max(66, h1 + 28, h2 + 28, h3 + 28);
      ensureSpace(triH + 8);

      [
        { title: 'Warranty', body: warrantyText },
        { title: 'AMC (Optional)', body: amcText },
        { title: 'Delivery & Installation', body: delivText },
      ].forEach((card, idx) => {
        const cx = MARGIN_X + idx * (cardW + colGap);
        doc.save();
        doc
          .roundedRect(cx, y, cardW, triH, 4)
          .fillAndStroke(C.white, C.border);
        doc.roundedRect(cx, y, cardW, 18, 4).fill(C.lightBlue);
        doc
          .fillColor(C.navy)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(card.title, cx + 8, y + 4.5, { width: cardW - 16 });
        doc
          .fillColor(C.body)
          .font('Helvetica')
          .fontSize(7.6)
          .text(card.body, cx + 7, y + 22, { width: cardW - 14 });
        doc.restore();
      });

      y += triH + 10;
    }

    // =========================================================================
    // SECTION 10: TERMS & CONDITIONS (DYNAMIC FROM CRM / SETTINGS)
    // =========================================================================
    if (input.termsAndConditions.length > 0) {
      ensureSpace(44);
      y = drawSectionBanner('Terms & Conditions');
      input.termsAndConditions.forEach((term, idx) => {
        const line = `${idx + 1}. ${term}`;
        doc.font('Helvetica').fontSize(7.8);
        const th = doc.heightOfString(line, { width: CONTENT_W - 16 }) + 3;
        ensureSpace(th + 2);
        doc
          .fillColor(C.body)
          .font('Helvetica')
          .fontSize(7.8)
          .text(line, MARGIN_X + 8, y, { width: CONTENT_W - 16 });
        y += th;
      });
      y += 8;
    }

    // =========================================================================
    // SECTION 11: SIGNATURES (CUSTOMER ACCEPTANCE & LCW AUTHORIZED SIGNATORY)
    // =========================================================================
    ensureSpace(88);
    y = drawSectionBanner('Acceptance & Authorized Signatories');
    const sigBoxW = (CONTENT_W - 14) / 2;
    const sigBoxH = 66;
    doc.save();
    // Customer Acceptance Box
    doc
      .roundedRect(MARGIN_X, y, sigBoxW, sigBoxH, 4)
      .fillAndStroke(C.white, C.border);
    doc
      .fillColor(C.navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('Customer Acceptance', MARGIN_X + 10, y + 7)
      .fillColor(C.body)
      .font('Helvetica')
      .fontSize(7.6)
      .text(
        `Name: ${input.signatory?.customerName || input.customer.name || '________________'}`,
        MARGIN_X + 10,
        y + 22,
      )
      .text(
        `Designation: ${input.signatory?.customerDesignation || '________________'}`,
        MARGIN_X + 10,
        y + 34,
      )
      .text('Signature: ___________________   Date: ___________', MARGIN_X + 10, y + 48);

    // LCW Authorized Signatory Box
    const rightSigX = MARGIN_X + sigBoxW + 14;
    doc
      .roundedRect(rightSigX, y, sigBoxW, sigBoxH, 4)
      .fillAndStroke(C.white, C.border);
    doc
      .fillColor(C.navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`For ${LCW_BRAND.COMPANY_NAME}`, rightSigX + 10, y + 7);

    if (input.signatureBuffer) {
      try {
        doc.image(input.signatureBuffer, rightSigX + 10, y + 18, {
          fit: [100, 26],
        });
      } catch {
        // Optional image
      }
    }
    if (input.sealBuffer) {
      try {
        doc.image(input.sealBuffer, rightSigX + sigBoxW - 60, y + 10, {
          fit: [48, 44],
        });
      } catch {
        // Optional image
      }
    }

    doc
      .fillColor(C.body)
      .font('Helvetica')
      .fontSize(7.6)
      .text(
        input.signatory?.authorizedPerson ||
          input.paymentSnapshot?.authorizedSignatoryName ||
          'Authorized Signatory',
        rightSigX + 10,
        y + 45,
      )
      .text(
        input.signatory?.authorizedDesignation || 'Sales & Commercials',
        rightSigX + 10,
        y + 55,
      );
    doc.restore();

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      drawFooterOnPage(i + 1, range.count);
    }

    doc.end();
  });
}
