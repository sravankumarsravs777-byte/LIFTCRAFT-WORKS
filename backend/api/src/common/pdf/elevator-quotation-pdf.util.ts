import {
  LCW_BRAND,
  QUOTE_COMPANY,
  freshQuoteLayout,
  visibleQuoteSections,
  type QuoteLayout,
  type QuotePriceLine,
} from '@lcw/shared';
import PDFDocument from 'pdfkit';

export interface ElevatorQuotationPdfInput {
  quotationCode: string;
  version: number;
  draft?: boolean;
  title: string;
  customer: {
    name: string;
    companyName?: string;
    billingAddress?: string;
    primaryMobile?: string;
    email?: string;
  };
  createdAt: Date | string;
  validUntil?: Date | string;
  projectDescription?: string;
  termsAndConditions?: string;
  layout?: QuoteLayout;
  items: Array<QuotePriceLine & { lineTotal: number }>;
  subtotal: number;
  discountPercent?: number;
  discountAmount: number;
  gstAmount: number;
  gstRatePercent: number;
  grandTotal: number;
}

const NAVY = '#0B2D52';
const BLUE = '#0E5A8A';
const PALE = '#E6EFF7';
const TINT = '#F3F7FB';
const INK = '#132337';
const BODY = '#2D3748';
const MUTED = '#64748B';
const RULE = '#CBD5E1';
const PALE_WHITE = '#E3F0FC';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const LEFT = 51;
const RIGHT = PAGE_W - LEFT;
const W = RIGHT - LEFT;
const TOP_START = 50;
const MAX_Y = PAGE_H - 66;

function normalizeText(value?: string): string {
  return String(value || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[✓✔☑]/g, '[x]')
    .replace(/[☐✗]/g, '[ ]');
}

function formatInrClean(amount: number): string {
  const v = Math.round((Number(amount || 0) + Number.EPSILON) * 100) / 100;
  return Number.isInteger(v)
    ? v.toLocaleString('en-IN')
    : v.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

function formatDisplayDate(input?: Date | string): string {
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

function formatValidity(
  createdAt?: Date | string,
  validUntil?: Date | string,
): string {
  if (!validUntil) return '';
  const end = new Date(validUntil);
  if (Number.isNaN(end.getTime())) return '';
  const endLabel = formatDisplayDate(end);
  if (createdAt) {
    const start = new Date(createdAt);
    if (!Number.isNaN(start.getTime())) {
      const days = Math.round((end.getTime() - start.getTime()) / 86400000);
      if (days > 0 && days <= 365) {
        return `${days} Days (Till ${endLabel})`;
      }
    }
  }
  return `Till ${endLabel}`;
}

export async function renderElevatorQuotationPdfBuffer(
  input: ElevatorQuotationPdfInput,
  assets: { logo?: Buffer; watermark?: Buffer } = {},
): Promise<Buffer> {
  const layout = input.layout || freshQuoteLayout('LIFTS_ELEVATORS');
  const allVisible = visibleQuoteSections(layout);
  const byId = new Map(allVisible.map((s) => [s.id, s]));
  const projectSec = byId.get('project');
  const elevatorSec = byId.get('elevator');
  const cabinSec = byId.get('cabin');
  const doorsSec = byId.get('doors');
  const safetySec = byId.get('safety');
  const hoistwaySec = byId.get('hoistway');
  const componentsSec = byId.get('components');
  const commercialSec = byId.get('commercial');

  const getField = (sec: typeof projectSec, id: string) =>
    sec?.fields.find((f) => f.id === id)?.value?.trim() || '';

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 20, bottom: 20, left: LEFT, right: LEFT },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: `Elevator Quotation - ${input.quotationCode}`,
        Author: LCW_BRAND.COMPANY_NAME,
        Subject: input.quotationCode,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let y = TOP_START;
    const drawWatermark = () => {
      const logo = assets.watermark || assets.logo;
      if (!logo) return;
      const oldX=doc.x, oldY=doc.y;
      doc.save().opacity(0.055);
      doc.image(logo,(PAGE_W-330)/2,(PAGE_H-110)/2,{fit:[330,110],align:'center',valign:'center'});
      doc.restore();
      doc.x=oldX;doc.y=oldY;
    };
    drawWatermark();
    doc.on('pageAdded', drawWatermark);

    const addNewPage = () => {
      doc.addPage();
      y = TOP_START;
    };

    const ensureSpace = (needed: number) => {
      if (y + needed > MAX_Y) {
        addNewPage();
      }
    };

    const drawBanner = (title: string) => {
      const h = 23;
      doc.save();
      doc.rect(LEFT, y, W, h).fill(PALE);
      doc.rect(LEFT, y, 3.2, h).fill(NAVY);
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(10.8)
        .text(normalizeText(title), LEFT + 11, y + 6, { width: W - 20 });
      doc.restore();
      y += h + 4;
    };

    // ==================== PAGE 1 ====================
    const compName = layout.company?.name?.trim() || QUOTE_COMPANY.name;
    const leftTitle =
      compName === 'LIFTCRAFT WORKS' ? 'LIFTCRAFT WORKS (LCW)' : compName;

    doc.save();
    if(assets.logo)doc.image(assets.logo,LEFT,15,{fit:[76,27]});
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(17.5)
      .text(leftTitle, LEFT, y + 2, { width: 290 });
    doc
      .fillColor(BLUE)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('ELEVATOR SOLUTIONS', LEFT, y + 24, {
        width: 290,
        characterSpacing: 0.8,
      });
    doc
      .fillColor(BODY)
      .font('Helvetica')
      .fontSize(8.2)
      .text(
        'Sales \u2022 Installation \u2022 Modernization \u2022 Service & AMC',
        LEFT,
        y + 39,
        { width: 295 },
      );

    const boxW = 192;
    const boxH = 47;
    const boxX = RIGHT - boxW;
    doc.rect(boxX, y + 2, boxW, boxH).fill(NAVY);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(input.draft ? 13 : 17.5)
      .text(input.draft?'DRAFT QUOTATION':'QUOTATION', boxX + 10, y + 10, {
        width: boxW - 22,
        align: 'right',
      });
    doc
      .fillColor(PALE_WHITE)
      .font('Helvetica')
      .fontSize(8.8)
      .text('Elevator Supply & Installation', boxX + 10, y + 31, {
        width: boxW - 22,
        align: 'right',
      });

    doc
      .lineWidth(1.4)
      .moveTo(LEFT, y + 61)
      .lineTo(RIGHT, y + 61)
      .stroke(NAVY);
    doc.restore();
    y += 76;

    // Customer & Quotation Two-Column Metadata
    const colSplitX = 306;
    const leftColW = colSplitX - LEFT - 14;
    let ly = y;
    doc.fillColor(BODY).font('Helvetica').fontSize(9.2).text('To,', LEFT, ly);
    ly += 14;

    const headline = input.customer.name || input.customer.companyName || 'Customer';
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(10.2)
      .text(normalizeText(headline), LEFT, ly, { width: leftColW });
    ly += doc.heightOfString(normalizeText(headline), { width: leftColW }) + 3;

    if (
      input.customer.companyName &&
      input.customer.companyName !== input.customer.name
    ) {
      doc
        .fillColor(BODY)
        .font('Helvetica')
        .fontSize(9)
        .text(normalizeText(input.customer.companyName), LEFT, ly, {
          width: leftColW,
        });
      ly +=
        doc.heightOfString(normalizeText(input.customer.companyName), {
          width: leftColW,
        }) + 3;
    }
    if (input.customer.billingAddress) {
      doc.fillColor(BODY).font('Helvetica').fontSize(9).text('Address:', LEFT, ly);
      ly += 12;
      doc.text(normalizeText(input.customer.billingAddress), LEFT, ly, {
        width: leftColW,
      });
      ly +=
        doc.heightOfString(normalizeText(input.customer.billingAddress), {
          width: leftColW,
        }) + 3;
    }
    if (layout.includeCustomerContact !== false) {
      if (input.customer.primaryMobile) {
        doc
          .fillColor(BODY)
          .font('Helvetica')
          .fontSize(9)
          .text(`Phone: ${input.customer.primaryMobile}`, LEFT, ly, {
            width: leftColW,
          });
        ly += 12;
      }
      if (input.customer.email) {
        doc
          .fillColor(BODY)
          .font('Helvetica')
          .fontSize(9)
          .text(`Email: ${input.customer.email}`, LEFT, ly, {
            width: leftColW,
          });
        ly += 12;
      }
    }

    const projectLabel =
      [getField(projectSec,'building'),getField(projectSec,'installation')].filter(Boolean).join(' / ');
    const locationLabel =
      [...new Set([getField(projectSec,'location'),getField(projectSec,'address')].filter(Boolean))].join(' / ');

    const metaRows: Array<[string, string, boolean]> = [
      ['Quotation No.', input.quotationCode, true],
      ['Date', formatDisplayDate(input.createdAt), false],
      ['Validity', formatValidity(input.createdAt, input.validUntil), false],
      ['Project', projectLabel, false],
      ['Location', locationLabel, false],
    ].filter(([, v]) => Boolean(v)) as Array<[string, string, boolean]>;

    let ry = y;
    const labelX = colSplitX + 12;
    const valX = labelX + 76;
    const valW = RIGHT - valX - 4;
    for (const [k, v, isBold] of metaRows) {
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.2).text(k, labelX, ry, {
        width: 74,
      });
      doc
        .fillColor(isBold ? NAVY : BODY)
        .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(9.2)
        .text(`: ${normalizeText(v)}`, valX, ry, { width: valW });
      const vh = doc.heightOfString(`: ${normalizeText(v)}`, { width: valW });
      ry += Math.max(14, vh + 3);
    }

    const infoBottom = Math.max(ly, ry);
    doc
      .lineWidth(0.7)
      .moveTo(colSplitX, y)
      .lineTo(colSplitX, infoBottom)
      .stroke(RULE);
    y = infoBottom + 14;

    // Main Proposal Heading
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(16.2)
      .text('Technical & Commercial Proposal', LEFT, y, { width: W });
    y += 20;
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(9.6)
      .text(normalizeText(input.title), LEFT, y, { width: W });
    y += doc.heightOfString(normalizeText(input.title), { width: W }) + 12;

    // Key Details Table
    const specLabelMap: Record<string, string> = {
      category: 'Elevator Type',
      buildingConfig: 'Building Configuration',
      capacity: 'Capacity',
      speed: 'Speed',
      drive: 'Drive System',
      controller: 'Controller',
      motor: 'Motor / Capacity / Type',
      machineRoom: 'Machine Room',
      doorType: 'Door Type',
      material: 'Cabin Material',
      finish: 'Cabin Finish',
      flooring: 'Flooring',
    };
    const keyRows: Array<[string, string]> = [];
    const seen = new Set<string>();
    const pushSpec = (lbl: string, val: string) => {
      const clean = lbl.trim();
      if (!val.trim() || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      keyRows.push([clean, val.trim()]);
    };

    if (elevatorSec) {
      for (const f of elevatorSec.fields) {
        pushSpec(specLabelMap[f.id] || f.label, f.value);
      }
    }
    if (!seen.has('building configuration') && projectSec) {
      const fl = getField(projectSec, 'floors');
      const st = getField(projectSec, 'stops');
      const en = getField(projectSec, 'entrances');
      if (fl || st || en) {
        const cfg = [
          fl,
          st || en
            ? `(${[st ? `${st} Stops` : '', en ? `${en} Openings` : '']
                .filter(Boolean)
                .join(' / ')})`
            : '',
        ]
          .filter(Boolean)
          .join(' ');
        if (cfg) keyRows.splice(Math.min(1, keyRows.length), 0, ['Building Configuration', cfg]);
      }
    }
    if(projectSec){for(const f of projectSec.fields){if(!['building','installation','location','address'].includes(f.id))pushSpec(f.label,f.value);}}
    if (doorsSec) {
      for (const f of doorsSec.fields) {
        pushSpec(specLabelMap[f.id] || f.label, f.value);
      }
    }
    const cabinTableIds = new Set([
      'wallPanel',
      'backPanel',
      'flooringOption1',
      'flooringOption2',
    ]);
    if (cabinSec) {
      for (const f of cabinSec.fields) {
        if (!cabinTableIds.has(f.id)) pushSpec(specLabelMap[f.id] || f.label, f.value);
      }
    }
    for (const extraSec of [hoistwaySec, componentsSec]) {
      if (extraSec) {
        for (const f of extraSec.fields) pushSpec(f.label, f.value);
      }
    }

    if (keyRows.length > 0) {
      const col1W = Math.round(W * 0.365);
      const col2W = W - col1W;
      const drawSpecHeader = () => {
        doc.rect(LEFT, y, W, 20).fill(NAVY);
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('Specification', LEFT + 8, y + 6, { width: col1W - 14 })
          .text('Details', LEFT + col1W + 8, y + 6, { width: col2W - 14 });
        y += 20;
      };
      drawBanner('Proposed Elevator \u2013 Key Details');
      drawSpecHeader();
      for (const [label, val] of keyRows) {
        doc.font('Helvetica').fontSize(9);
        const h1 = doc.heightOfString(normalizeText(label), { width: col1W - 14 });
        const h2 = doc.heightOfString(normalizeText(val), { width: col2W - 14 });
        const rowH = Math.max(21.5, h1 + 10, h2 + 10);
        if (y + rowH > MAX_Y) {
          addNewPage();
          drawBanner('Proposed Elevator \u2013 Key Details (Continued)');
          drawSpecHeader();
        }
        doc
          .lineWidth(0.6)
          .rect(LEFT, y, col1W, rowH)
          .stroke(RULE)
          .rect(LEFT + col1W, y, col2W, rowH)
          .stroke(RULE);
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(normalizeText(label), LEFT + 8, y + 6, { width: col1W - 14 });
        doc
          .fillColor(BODY)
          .font('Helvetica')
          .fontSize(9)
          .text(normalizeText(val), LEFT + col1W + 8, y + 6, { width: col2W - 14 });
        y += rowH;
      }
      y += 14;
    }

    if (cabinSec) {
      const preferred = [
        'wallPanel',
        'backPanel',
        'flooringOption1',
        'flooringOption2',
      ]
        .map((id) => cabinSec.fields.find((f) => f.id === id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f && f.value.trim()));
      const cols = preferred.length ? preferred : cabinSec.fields.slice(0, 4);
      if (cols.length) {
        const cw = W / cols.length;
        const rowH = 24;
        ensureSpace(27 + 20 + rowH + 6);
        drawBanner('Cabin Design & Finish (Proposed)');
        doc.rect(LEFT, y, W, 20).fill(NAVY);
        cols.forEach((c, idx) => {
          const cx = LEFT + idx * cw;
          doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(8.8)
            .text(c.label, cx + 4, y + 6, { width: cw - 8, align: 'center' });
        });
        y += 20;
        cols.forEach((c, idx) => {
          const cx = LEFT + idx * cw;
          doc.lineWidth(0.6).rect(cx, y, cw, rowH).stroke(RULE);
          doc
            .fillColor(BODY)
            .font('Helvetica')
            .fontSize(8.8)
            .text(normalizeText(c.value), cx + 4, y + 7, {
              width: cw - 8,
              align: 'center',
            });
        });
        y += rowH;
      }
    }

    const knownIds=new Set(['project','elevator','cabin','doors','safety','hoistway','components','commercial']);
    for(const section of allVisible.filter(sec=>!knownIds.has(sec.id))){
      ensureSpace(45);drawBanner(section.title);
      for(const field of section.fields){
        doc.font('Helvetica').fontSize(9);
        const line=normalizeText(field.label+': '+field.value);
        const height=doc.heightOfString(line,{width:W-16})+8;
        ensureSpace(height);
        doc.fillColor(BODY).text(line,LEFT+8,y,{width:W-16});
        y+=height;
      }
    }
    // ==================== PAGE 2 ====================
    addNewPage();

    if (safetySec && safetySec.fields.length > 0) {
      const features = safetySec.fields.map((f) => {
        const v = f.value.trim();
        const generic = /^(included|yes|standard|reviewed specification|true)$/i.test(v);
        return `\u2022 ${generic ? f.label : `${f.label}: ${v}`}`;
      });
      const halfRows = Math.ceil(features.length / 2);
      const colW = W / 2;
      drawBanner('Key Features & Safety');
      for (let i = 0; i < halfRows; i += 1) {
        const rowH = 20;
        ensureSpace(rowH);
        const leftTxt = features[i] || '';
        const rightTxt = features[i + halfRows] || '';
        doc
          .lineWidth(0.6)
          .rect(LEFT, y, colW, rowH)
          .stroke(RULE)
          .rect(LEFT + colW, y, colW, rowH)
          .stroke(RULE);
        doc
          .fillColor(BODY)
          .font('Helvetica')
          .fontSize(9)
          .text(normalizeText(leftTxt), LEFT + 8, y + 5.5, { width: colW - 16 })
          .text(normalizeText(rightTxt), LEFT + colW + 8, y + 5.5, {
            width: colW - 16,
          });
        y += rowH;
      }
      y += 12;
    }

    if (layout.includeScope && input.projectDescription?.trim()) {
      const scopeLines = input.projectDescription
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (scopeLines.length > 0) {
        ensureSpace(45);
        drawBanner('Scope of Supply');
        y += 2;
        for (const sLine of scopeLines) {
          const clean = sLine.replace(/^[\u2022\-*]\s*/, '');
          const h = doc.heightOfString(normalizeText(clean), { width: W - 18 });
          ensureSpace(h + 4);
          doc.fillColor(BODY).font('Helvetica-Bold').fontSize(9.5).text('\u2022', LEFT + 3, y);
          doc
            .font('Helvetica')
            .fontSize(9.2)
            .text(normalizeText(clean), LEFT + 15, y, { width: W - 18 });
          y += Math.max(14.5, h + 4);
        }
        y += 8;
      }
    }

    if (layout.pricingMode !== 'technical') {
      const serialW = 46;
      const amountW = 126;
      const descW = W - serialW - amountW;
      const itemized = layout.pricingMode === 'itemized';
      const drawOfferHeader = () => {
        drawBanner('Commercial Offer');
        if (itemized) {
          doc.rect(LEFT, y, W, 21).fill(NAVY);
          doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(8.8)
            .text('Sl. No.', LEFT + 4, y + 6, { width: serialW - 8, align: 'center' })
            .text('Description', LEFT + serialW + 8, y + 6, { width: descW - 14 });
          // Draw "Amount (₹)" right-aligned with crisp vector Rupee glyph
          const closeParen = ')';
          const closeW = doc.widthOfString(closeParen);
          const rupeeSpace = 5.4;
          const prefix = 'Amount (';
          const prefixW = doc.widthOfString(prefix);
          const rxEnd = RIGHT - 8;
          const closeX = rxEnd - closeW;
          const rupeeX = closeX - rupeeSpace;
          const prefixX = rupeeX - prefixW;
          doc.text(prefix, prefixX, y + 6, { lineBreak: false });
          doc
            .save()
            .strokeColor('#FFFFFF')
            .lineWidth(0.85)
            .moveTo(rupeeX, y + 7.4)
            .lineTo(rupeeX + 4.6, y + 7.4)
            .stroke()
            .moveTo(rupeeX, y + 9.6)
            .lineTo(rupeeX + 4.6, y + 9.6)
            .stroke()
            .moveTo(rupeeX + 0.2, y + 7.4)
            .bezierCurveTo(
              rupeeX + 3.6,
              y + 7.4,
              rupeeX + 3.6,
              y + 11.4,
              rupeeX + 0.3,
              y + 11.4,
            )
            .stroke()
            .moveTo(rupeeX + 0.4, y + 11.4)
            .lineTo(rupeeX + 3.8, y + 13.8)
            .stroke()
            .restore();
          doc
            .fillColor('#FFFFFF')
            .font('Helvetica-Bold')
            .fontSize(8.8)
            .text(closeParen, closeX, y + 6, { lineBreak: false });
          y += 21;
        }
      };
      ensureSpace(75);
      drawOfferHeader();
      if (itemized) {
        input.items.forEach((item, idx) => {
          doc.font('Helvetica').fontSize(9);
          const th = doc.heightOfString(normalizeText(item.description), {
            width: descW - 14,
          });
          const rowH = Math.max(20.5, th + 9);
          if (y + rowH > MAX_Y) {
            addNewPage();
            drawOfferHeader();
          }
          doc
            .lineWidth(0.6)
            .rect(LEFT, y, serialW, rowH)
            .stroke(RULE)
            .rect(LEFT + serialW, y, descW, rowH)
            .stroke(RULE)
            .rect(LEFT + serialW + descW, y, amountW, rowH)
            .stroke(RULE);
          doc
            .fillColor(BODY)
            .font('Helvetica')
            .fontSize(9)
            .text(String(idx + 1), LEFT + 4, y + 6, {
              width: serialW - 8,
              align: 'center',
            })
            .text(normalizeText(item.description), LEFT + serialW + 8, y + 6, {
              width: descW - 14,
            });
          if (item.lineTotal > 0 || input.items.length === 1) {
            doc.text(formatInrClean(item.lineTotal), LEFT + serialW + descW + 4, y + 6, {
              width: amountW - 12,
              align: 'right',
            });
          }
          y += rowH;
        });
      }

      const summaryRows: Array<[string, string, boolean]> = [
        ['Sub Total', formatInrClean(input.subtotal), true],
        ...(input.discountAmount > 0
          ? [
              [
                input.discountPercent ? `Discount (${input.discountPercent}%)` : 'Discount',
                `- ${formatInrClean(input.discountAmount)}`,
                false,
              ] as [string, string, boolean],
            ]
          : []),
        [`GST @ ${input.gstRatePercent}%`, formatInrClean(input.gstAmount), false],
      ];
      for (const [lbl, val, bold] of summaryRows) {
        const sh = 20;
        ensureSpace(sh);
        doc
          .lineWidth(0.6)
          .rect(LEFT, y, serialW + descW, sh)
          .stroke(RULE)
          .rect(LEFT + serialW + descW, y, amountW, sh)
          .stroke(RULE);
        doc
          .fillColor(bold ? INK : BODY)
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9)
          .text(lbl, LEFT + 8, y + 6, { width: serialW + descW - 16, align: 'right' })
          .text(val, LEFT + serialW + descW + 4, y + 6, {
            width: amountW - 12,
            align: 'right',
          });
        y += sh;
      }

      const gtH = 23;
      ensureSpace(gtH + 8);
      doc.rect(LEFT, y, W, gtH).fill(NAVY);
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Grand Total (INR)', LEFT + 8, y + 7, { width: serialW + descW - 16 })
        .fontSize(9.8)
        .text(formatInrClean(input.grandTotal), LEFT + serialW + descW + 4, y + 6.5, {
          width: amountW - 12,
          align: 'right',
        });
      y += gtH + 12;
    }

    const paymentField = getField(commercialSec, 'payment');
    if (paymentField) {
      const pieces = paymentField.split(/\s*(?:\/|;|\r?\n)\s*/).filter(Boolean);
      const parsed = pieces.map((p) => p.match(/^(\d+(?:\.\d+)?%)\s+(.+)$/));
      ensureSpace(75);
      drawBanner('Payment Terms (Proposed)');
      if (parsed.length >= 2 && parsed.length <= 5 && parsed.every(Boolean)) {
        const cw = W / parsed.length;
        const pctH = 21;
        doc.rect(LEFT, y, W, pctH).fill(TINT);
        parsed.forEach((m, i) => {
          const cx = LEFT + i * cw;
          doc.lineWidth(0.6).rect(cx, y, cw, pctH).stroke(RULE);
          doc
            .fillColor(NAVY)
            .font('Helvetica-Bold')
            .fontSize(10)
            .text(m![1], cx + 4, y + 5.5, { width: cw - 8, align: 'center' });
        });
        y += pctH;

        const descH = 34;
        ensureSpace(descH);
        parsed.forEach((m, i) => {
          const cx = LEFT + i * cw;
          doc.lineWidth(0.6).rect(cx, y, cw, descH).stroke(RULE);
          doc
            .fillColor(BODY)
            .font('Helvetica')
            .fontSize(8.8)
            .text(normalizeText(m![2]), cx + 6, y + 6, {
              width: cw - 12,
              align: 'center',
            });
        });
        y += descH + 12;
      }else{
        doc.font('Helvetica').fontSize(9);
        const h=doc.heightOfString(normalizeText(paymentField),{width:W-16})+12;
        ensureSpace(h);
        doc.fillColor(BODY).text(normalizeText(paymentField),LEFT+8,y+5,{width:W-16});
        y+=h;
      }
    }

    const warrantyVal = getField(commercialSec, 'warranty');
    const amcVal = getField(commercialSec, 'amc');
    const delivVal = [
      getField(commercialSec, 'delivery'),
      getField(commercialSec, 'installationSchedule'),
    ]
      .filter(Boolean)
      .join('\n');
    const wCols = [
      ['Warranty', warrantyVal],
      ['AMC (Optional)', amcVal],
      ['Delivery & Installation', delivVal],
    ].filter(([, v]) => Boolean(v)) as Array<[string, string]>;

    if (wCols.length > 0) {
      const cw = W / wCols.length;
      doc.font('Helvetica').fontSize(8.6);
      const bodyH = Math.max(
        40,
        ...wCols.map(([, v]) => doc.heightOfString(normalizeText(v), { width: cw - 16 }) + 16),
      );
      ensureSpace(27 + 20 + bodyH);
      drawBanner('Warranty, AMC & Delivery');
      doc.rect(LEFT, y, W, 20).fill(NAVY);
      wCols.forEach(([title], i) => {
        const cx = LEFT + i * cw;
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(8.8)
          .text(title, cx + 8, y + 6, { width: cw - 16 });
      });
      y += 20;
      wCols.forEach(([, val], i) => {
        const cx = LEFT + i * cw;
        doc.lineWidth(0.6).rect(cx, y, cw, bodyH).stroke(RULE);
        doc
          .fillColor(BODY)
          .font('Helvetica')
          .fontSize(8.6)
          .text(normalizeText(val), cx + 8, y + 7, { width: cw - 16 });
      });
      y += bodyH + 8;
    }

    const otherCommercial=commercialSec?.fields.filter(f=>!['payment','warranty','amc','delivery','installationSchedule'].includes(f.id))||[];
    if(otherCommercial.length){
      ensureSpace(45);drawBanner('Commercial Conditions');
      for(const field of otherCommercial){
        const line=normalizeText(field.label+': '+field.value);
        doc.font('Helvetica').fontSize(9);
        const h=doc.heightOfString(line,{width:W-16})+8;
        ensureSpace(h);doc.fillColor(BODY).text(line,LEFT+8,y,{width:W-16});y+=h;
      }
    }
    // ==================== PAGE 3 ====================
    addNewPage();

    if (layout.includeTerms && input.termsAndConditions?.trim()) {
      const termLines = input.termsAndConditions
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (termLines.length > 0) {
        drawBanner('Terms & Conditions (Summary)');
        y += 4;
        for (const tLine of termLines) {
          const clean = tLine.replace(/^[\u2022\-*]\s*/, '');
          const h = doc.heightOfString(normalizeText(clean), { width: W - 18 });
          ensureSpace(h + 6);
          doc.fillColor(BODY).font('Helvetica-Bold').fontSize(9.8).text('\u2022', LEFT + 3, y);
          doc
            .font('Helvetica')
            .fontSize(9.4)
            .text(normalizeText(clean), LEFT + 16, y, { width: W - 18 });
          y += Math.max(17, h + 6);
        }
        y += 14;
      }
    }

    const cBoxH = 58;
    ensureSpace(cBoxH + 10);
    const comp = layout.company || QUOTE_COMPANY;
    const compHeader = (comp.name?.trim() || QUOTE_COMPANY.name).includes('LCW')
      ? comp.name.trim()
      : `${comp.name?.trim() || QUOTE_COMPANY.name} (LCW)`;
    const compAddr = comp.address?.trim() || LCW_BRAND.CONTACT.OFFICE_ADDRESS;
    const compPhone = comp.phone?.trim() || LCW_BRAND.CONTACT.MOBILE_DISPLAY;
    const compEmail = comp.email?.trim() || LCW_BRAND.CONTACT.EMAIL;
    const rawWeb = (comp.website?.trim() || LCW_BRAND.CONTACT.WEBSITE).replace(
      /^https?:\/\//i,
      '',
    );
    const compWeb = rawWeb.startsWith('www.') ? rawWeb : `www.${rawWeb}`;

    doc.rect(LEFT, y, W, cBoxH).fill(NAVY);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9.8)
      .text(`${compHeader} \u2013 Elevator Solutions`, LEFT + 14, y + 10, {
        width: W - 28,
      });
    doc
      .fillColor(PALE_WHITE)
      .font('Helvetica')
      .fontSize(8.6)
      .text(compAddr, LEFT + 14, y + 25, { width: W - 28 })
      .text(
        `Phone: ${compPhone}  |  Email: ${compEmail}  |  Web: ${compWeb}`,
        LEFT + 14,
        y + 39,
        { width: W - 28 },
      );

    y+=cBoxH+18;
    if(layout.includeSignature){
      ensureSpace(44);
      const sigW=(W-24)/2;
      doc.lineWidth(0.75).moveTo(LEFT,y+12).lineTo(LEFT+sigW,y+12).stroke(MUTED);
      doc.moveTo(LEFT+sigW+24,y+12).lineTo(RIGHT,y+12).stroke(MUTED);
      doc.fillColor(BODY).font('Helvetica-Bold').fontSize(8.7)
        .text('Client acceptance / seal & date',LEFT,y+18,{width:sigW})
        .text('LCW authorized signatory / date',LEFT+sigW+24,y+18,{width:sigW});
    }
    // Stamp consistent Page X of Y footer across every generated page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const pNum = i - range.start + 1;
      doc.save();
      doc
        .lineWidth(0.6)
        .moveTo(LEFT, PAGE_H - 52)
        .lineTo(RIGHT, PAGE_H - 52)
        .stroke(RULE);
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(8)
        .text(
          `Liftcraft Works (LCW) \u2013 Elevator Quotation (${input.quotationCode})`,
          LEFT,
          PAGE_H - 42,
          { width: W - 80 },
        )
        .text(`Page ${pNum} of ${range.count}`, LEFT, PAGE_H - 42, {
          width: W,
          align: 'right',
        });
      if(assets.logo)doc.image(assets.logo,LEFT,PAGE_H-28,{fit:[42,14]});
      const footerContact=normalizeText(`${compPhone} | ${compEmail} | ${compWeb} | AMC SERVICE | 24/7 RESPONSE${input.draft?' | DRAFT / v'+input.version:''}`);
      doc.font('Helvetica').fontSize(6.5);
      const footerSize=Math.min(6.5,6.5*(W-48)/Math.max(1,doc.widthOfString(footerContact)));
      doc.fillColor(MUTED).fontSize(footerSize).text(footerContact,LEFT+48,PAGE_H-28,{width:W-48,lineBreak:false});
      doc.restore();
    }

    doc.end();
  });
}
