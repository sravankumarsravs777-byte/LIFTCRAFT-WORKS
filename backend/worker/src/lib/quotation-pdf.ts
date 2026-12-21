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
import {
  assemblePdfDocument,
  escapePdfText,
  type PdfPageAssemblyPlan,
  type PdfPreparedImage,
  prepareImageXObject,
  wrapLine,
} from './pdf';

export interface WorkerQuotationPdfInput {
  quotationNumber: string;
  isDraft: boolean;
  status: string;
  version: number;
  issueDate: string;
  validUntil?: string;
  title: string;
  projectDescription?: string;
  projectLocation?: string;
  division: string;
  placeOfSupply?: string;
  customer: {
    name: string;
    companyName?: string;
    customerCode?: string;
    billingAddress?: string;
    siteAddress?: string;
    phone?: string;
    email?: string;
    gstin?: string;
  };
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
  companyAddress?: string;
  authorizedSignatoryName?: string;
  paymentInstructions?: string;
  signatureBytes?: Uint8Array;
  sealBytes?: Uint8Array;
}

const PAGE_W = 595; // A4 Portrait (210mm)
const PAGE_H = 842; // A4 Portrait (297mm)
const MARGIN_X = 32;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM_Y = PAGE_H - 82; // 760
const FOOTER_TOP_Y = 66;
const MIN_CONTENT_Y = FOOTER_TOP_Y + 12; // 78

// Strictly LCW palette RGB (0..1)
const NAVY_FILL = '0.027 0.102 0.196 rg';
const NAVY_STROKE = '0.027 0.102 0.196 RG';
const BLUE_FILL = '0.027 0.545 0.816 rg';
const BLUE_STROKE = '0.027 0.545 0.816 RG';
const LIGHT_BLUE_FILL = '0.918 0.957 0.988 rg';
const SOFT_BG_FILL = '0.957 0.973 0.988 rg';
const ROW_ALT_FILL = '0.973 0.984 0.996 rg';
const WHITE_FILL = '1 1 1 rg';
const BORDER_STROKE = '0.796 0.847 0.902 RG';
const GREY_TEXT = '0.400 0.439 0.522 rg';
const INK_TEXT = '0.059 0.090 0.165 rg';
const BODY_TEXT = '0.118 0.161 0.231 rg';

function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatNum(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateLabel(raw?: string): string {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toISOString().slice(0, 10);
}

function decodeBase64Bytes(raw?: string): Uint8Array | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!cleaned) return undefined;
  try {
    const bin = atob(cleaned);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
    return arr;
  } catch {
    return undefined;
  }
}

/** Right-align helper matching Helvetica ~0.48 * fontSize avg char width cleanly. */
function drawRightText(
  ops: string[],
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  colorOp = INK_TEXT,
) {
  const safe = escapePdfText(text);
  const estW = safe.length * size * (font === 'F2' ? 0.54 : 0.49);
  const x = Math.max(MARGIN_X, rightX - estW);
  ops.push(`BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`);
}

function drawText(
  ops: string[],
  text: string,
  x: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  colorOp = INK_TEXT,
) {
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfText(text)}) Tj ET`,
  );
}

function drawSectionBanner(
  ops: string[],
  title: string,
  x: number,
  topY: number,
  w: number,
): number {
  const h = 19;
  ops.push(
    `${LIGHT_BLUE_FILL} ${x} ${topY - h} ${w} ${h} re f`,
    `${NAVY_FILL}`,
  );
  drawText(ops, title, x + 8, topY - 13.5, 9.5, 'F2', NAVY_FILL);
  return topY - 23;
}

export async function buildQuotationPdfBytes(
  input: WorkerQuotationPdfInput,
): Promise<Uint8Array> {
  const heroBytes = decodeBase64Bytes(input.cabinDesign?.heroImageBase64);
  const [heroImg, sigImg, sealImg] = await Promise.all([
    prepareImageXObject(heroBytes),
    prepareImageXObject(input.signatureBytes),
    prepareImageXObject(input.sealBytes),
  ]);

  const swatchesRaw = input.cabinDesign?.swatches || [];
  const swatchImgs = await Promise.all(
    swatchesRaw.slice(0, 3).map((sw) => prepareImageXObject(decodeBase64Bytes(sw.imageBase64))),
  );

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

  const pages: PdfPageAssemblyPlan[] = [];
  let imgCounter = 0;

  const createPage = (): { page: PdfPageAssemblyPlan; y: number } => {
    const ops: string[] = [
      // White header surface + top blue accent
      `${WHITE_FILL} 0 ${HEADER_BOTTOM_Y} ${PAGE_W} ${PAGE_H - HEADER_BOTTOM_Y} re f`,
      `${BLUE_FILL} 0 ${PAGE_H - 5} ${PAGE_W} 5 re f`,
      // Angled navy/blue quotation badge on right
      `${NAVY_FILL} ${PAGE_W - 235} ${PAGE_H - 5} m ${PAGE_W} ${PAGE_H - 5} l ${PAGE_W} ${PAGE_H - 68} l ${PAGE_W - 265} ${PAGE_H - 68} l f`,
      `${BLUE_FILL} ${PAGE_W - 246} ${PAGE_H - 5} m ${PAGE_W - 236} ${PAGE_H - 5} l ${PAGE_W - 266} ${PAGE_H - 68} l ${PAGE_W - 276} ${PAGE_H - 68} l f`,
      // LCW Emblem + Brand Header
      `${BLUE_FILL} ${MARGIN_X} ${PAGE_H - 42} 28 24 re f`,
      `${WHITE_FILL}`,
    ];
    drawText(ops, 'LCW', MARGIN_X + 4, PAGE_H - 34, 9.5, 'F2', WHITE_FILL);
    drawText(ops, 'LIFTCRAFTWORKS', MARGIN_X + 34, PAGE_H - 29, 13.5, 'F2', NAVY_FILL);
    drawText(ops, deptTagline, MARGIN_X + 34, PAGE_H - 41, 8, 'F2', BLUE_FILL);
    drawText(
      ops,
      'Sales  |  Installation  |  Modernization  |  Service & AMC',
      MARGIN_X,
      PAGE_H - 58,
      7.5,
      'F1',
      GREY_TEXT,
    );

    drawRightText(
      ops,
      input.isDraft ? 'DRAFT QUOTATION' : 'QUOTATION',
      PAGE_W - 18,
      PAGE_H - 28,
      15,
      'F2',
      WHITE_FILL,
    );
    drawRightText(
      ops,
      deptOfferSub,
      PAGE_W - 18,
      PAGE_H - 43,
      8.2,
      'F1',
      '0.918 0.957 0.988 rg',
    );
    drawRightText(
      ops,
      `${input.quotationNumber}  (v${input.version})`,
      PAGE_W - 18,
      PAGE_H - 56,
      7.5,
      'F2',
      '0.796 0.847 0.902 rg',
    );

    ops.push(
      `${BORDER_STROKE} 0.8 w ${MARGIN_X} ${HEADER_BOTTOM_Y + 2} m ${PAGE_W - MARGIN_X} ${HEADER_BOTTOM_Y + 2} l S`,
    );

    const page: PdfPageAssemblyPlan = { ops, images: [] };
    pages.push(page);
    return { page, y: HEADER_BOTTOM_Y - 10 };
  };

  let cur = createPage();

  const ensureSpace = (neededH: number, onNewPage?: () => void) => {
    if (cur.y - neededH >= MIN_CONTENT_Y) return;
    cur = createPage();
    if (onNewPage) onNewPage();
  };

  // ===========================================================================
  // CUSTOMER DETAILS (LEFT) & QUOTATION INFORMATION (RIGHT)
  // ===========================================================================
  const leftW = 262;
  const rightW = CONTENT_W - leftW - 14;
  const custLines: Array<{ text: string; bold?: boolean }> = [
    { text: 'To,' },
    { text: input.customer.companyName || input.customer.name, bold: true },
  ];
  if (
    input.customer.companyName &&
    input.customer.name &&
    input.customer.companyName !== input.customer.name
  ) {
    custLines.push({ text: `Attn: ${input.customer.name}` });
  }
  if (input.customer.billingAddress) {
    for (const part of wrapLine(input.customer.billingAddress, 44)) {
      custLines.push({ text: part });
    }
  }
  if (
    input.customer.siteAddress &&
    input.customer.siteAddress !== input.customer.billingAddress
  ) {
    for (const part of wrapLine(`Site: ${input.customer.siteAddress}`, 44)) {
      custLines.push({ text: part });
    }
  }
  if (input.customer.phone) custLines.push({ text: `Phone: ${input.customer.phone}` });
  if (input.customer.email) custLines.push({ text: `Email: ${input.customer.email}` });
  if (input.customer.gstin) custLines.push({ text: `GSTIN: ${input.customer.gstin}` });

  const metaRows: Array<[string, string]> = [
    ['Quotation No.', input.quotationNumber],
    ['Date', formatDateLabel(input.issueDate)],
    [
      'Validity',
      input.validUntil ? `Till ${formatDateLabel(input.validUntil)}` : '30 Days from Issue',
    ],
    ['Project', input.title],
    [
      'Location',
      input.projectLocation || input.customer.siteAddress || input.placeOfSupply || '-',
    ],
    ['Revision', `v${input.version}`],
    ['Status', input.isDraft ? 'DRAFT (Preview)' : input.status],
  ];

  const leftH = custLines.length * 12 + 16;
  const rightH = metaRows.length * 13 + 16;
  const topBoxH = Math.max(leftH, rightH, 92);
  const topBoxBottom = cur.y - topBoxH;

  cur.page.ops.push(
    `${WHITE_FILL} ${BORDER_STROKE} 0.8 w ${MARGIN_X} ${topBoxBottom} ${CONTENT_W} ${topBoxH} re B`,
    `${BORDER_STROKE} 0.6 w ${MARGIN_X + leftW + 6} ${cur.y - 6} m ${MARGIN_X + leftW + 6} ${topBoxBottom + 6} l S`,
  );

  let ly = cur.y - 14;
  for (const line of custLines) {
    drawText(
      cur.page.ops,
      line.text,
      MARGIN_X + 10,
      ly,
      line.bold ? 9.5 : 8,
      line.bold ? 'F2' : 'F1',
      line.bold ? NAVY_FILL : BODY_TEXT,
    );
    ly -= 12;
  }

  let ry = cur.y - 14;
  const rx = MARGIN_X + leftW + 14;
  for (const [k, v] of metaRows) {
    drawText(cur.page.ops, k, rx, ry, 8, 'F2', NAVY_FILL);
    const valClipped = wrapLine(v, 30)[0] || '-';
    drawText(cur.page.ops, `:  ${valClipped}`, rx + 76, ry, 8, 'F1', INK_TEXT);
    ry -= 13;
  }
  cur.y = topBoxBottom - 12;

  // ===========================================================================
  // SECTION 1: TECHNICAL & COMMERCIAL PROPOSAL
  // ===========================================================================
  ensureSpace(190);
  drawText(cur.page.ops, 'Technical & Commercial Proposal', MARGIN_X, cur.y - 12, 13, 'F2', NAVY_FILL);
  cur.y -= 18;
  const subLines = wrapLine(
    input.projectDescription?.trim() || `Commercial & Technical Proposal for ${input.title}`,
    96,
  );
  for (const sl of subLines) {
    drawText(cur.page.ops, sl, MARGIN_X, cur.y - 10, 8.5, 'F1', BODY_TEXT);
    cur.y -= 12;
  }
  cur.y -= 4;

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
                specs.numberOfOpenings ? `${specs.numberOfOpenings} Openings` : undefined,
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
                [specs.persons ? `${specs.persons} Persons` : undefined, specs.ratedLoad]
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

  if (specRows.length > 0 || heroImg) {
    const effectiveSpecs: Array<[string, string]> =
      specRows.length > 0
        ? specRows
        : [['Proposal Scope', `${input.division.replace(/_/g, ' ')} - ${input.title}`]];
    const showLiftVisual = !isCctv && !isElectrical;
    const imgW = showLiftVisual || heroImg ? 192 : 0;
    const tblW = imgW > 0 ? CONTENT_W - imgW - 12 : CONTENT_W;
    const specRowH = 14.5;
    const specBoxH = Math.max(showLiftVisual || heroImg ? 156 : 80, effectiveSpecs.length * specRowH + 24);
    ensureSpace(specBoxH + 8);
    const blockTop = cur.y;
    const blockBottom = blockTop - specBoxH;

    if (imgW > 0) {
      cur.page.ops.push(
        `${SOFT_BG_FILL} ${BORDER_STROKE} 0.8 w ${MARGIN_X} ${blockBottom} ${imgW} ${specBoxH} re B`,
      );
      if (heroImg) {
        imgCounter += 1;
        const alias = `/Im${imgCounter}`;
        cur.page.images.push({ alias, img: heroImg });
        const scale = Math.min((imgW - 12) / heroImg.width, (specBoxH - 12) / heroImg.height);
        const dw = heroImg.width * scale;
        const dh = heroImg.height * scale;
        const dx = MARGIN_X + (imgW - dw) / 2;
        const dy = blockBottom + (specBoxH - dh) / 2;
        cur.page.ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm ${alias} Do Q`);
      } else {
        const cx = MARGIN_X + 20;
        const cy = blockBottom + 24;
        const cw = imgW - 40;
        const ch = specBoxH - 42;
        cur.page.ops.push(
          `0.863 0.902 0.945 rg 0.580 0.639 0.722 RG 0.8 w ${cx} ${cy} ${cw} ${ch} re B`,
          `0.910 0.937 0.969 rg 0.392 0.455 0.545 RG 0.8 w ${cx + 12} ${cy + 6} ${cw - 24} ${ch - 18} re B`,
          `${NAVY_STROKE} 1 w ${cx + cw / 2} ${cy + 6} m ${cx + cw / 2} ${cy + ch - 12} l S`,
          `0.580 0.639 0.722 rg ${cx + 18} ${cy + ch * 0.45} ${cw - 36} 3 re f`,
          `${NAVY_FILL} ${cx + cw - 11} ${cy + 28} 7 34 re f`,
          `${BLUE_FILL} ${cx + cw - 9} ${cy + 48} 3 3 re f`,
        );
        drawText(
          cur.page.ops,
          wrapLine(specs.cabinFinish || specs.cabinMaterial || 'Proposed Elevator Cabin', 28)[0] || '',
          MARGIN_X + 16,
          blockBottom + 8,
          7.5,
          'F2',
          NAVY_FILL,
        );
      }
    }

    const specX = imgW > 0 ? MARGIN_X + imgW + 12 : MARGIN_X;
    const specHeading = isCctv
      ? 'Proposed CCTV & Security System - Key Details'
      : isElectrical
        ? 'Proposed Electrical Services - Key Details'
        : 'Proposed Elevator - Key Details';
    let sy = drawSectionBanner(cur.page.ops, specHeading, specX, blockTop, tblW);
    effectiveSpecs.forEach(([label, val], idx) => {
      if (idx % 2 === 1) {
        cur.page.ops.push(`${ROW_ALT_FILL} ${specX} ${sy - specRowH} ${tblW} ${specRowH} re f`);
      }
      cur.page.ops.push(
        `0.886 0.910 0.941 RG 0.4 w ${specX} ${sy - specRowH} m ${specX + tblW} ${sy - specRowH} l S`,
      );
      drawText(cur.page.ops, label, specX + 6, sy - 10.5, 7.6, 'F2', NAVY_FILL);
      drawText(
        cur.page.ops,
        wrapLine(val, imgW > 0 ? 40 : 68)[0] || '',
        specX + (imgW > 0 ? 98 : 135),
        sy - 10.5,
        7.6,
        'F1',
        INK_TEXT,
      );
      sy -= specRowH;
    });

    cur.y = Math.min(blockBottom, sy) - 12;
  }

  // Multi-elevator summary
  if (input.elevatorUnits && input.elevatorUnits.length > 1) {
    ensureSpace(50);
    cur.y = drawSectionBanner(
      cur.page.ops,
      `Proposed Elevator Units Summary (${input.elevatorUnits.length} Units)`,
      MARGIN_X,
      cur.y,
      CONTENT_W,
    );
    input.elevatorUnits.forEach((unit, idx) => {
      const desc = [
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
      const lines = wrapLine(desc, 94);
      const rh = lines.length * 11 + 6;
      ensureSpace(rh);
      cur.page.ops.push(
        `${idx % 2 ? ROW_ALT_FILL : WHITE_FILL} ${BORDER_STROKE} 0.5 w ${MARGIN_X} ${cur.y - rh} ${CONTENT_W} ${rh} re B`,
      );
      lines.forEach((l, li) => {
        drawText(cur.page.ops, l, MARGIN_X + 8, cur.y - 11 - li * 11, 7.8, 'F1', INK_TEXT);
      });
      cur.y -= rh;
    });
    cur.y -= 10;
  }

  // ===========================================================================
  // SECTION 2 & 3: CABIN DESIGN & FINISH + KEY FEATURES & SAFETY
  // ===========================================================================
  const swatches = !isCctv && !isElectrical
    ? swatchesRaw.length
      ? swatchesRaw
      : [
          { title: specs.cabinMaterial || 'SS 304 Hairline Finish' },
          { title: 'Mirror Back Panel' },
          { title: specs.flooring || 'Granite Flooring' },
        ]
    : swatchesRaw;
  const features = input.safetyFeatures?.filter(Boolean) || [];
  if (swatches.length > 0 || features.length > 0) {
    const showCabinLeft = swatches.length > 0;
    const leftColW = showCabinLeft ? 248 : 0;
    const rightColW = showCabinLeft ? CONTENT_W - leftColW - 14 : CONTENT_W;
    const fRowsCount = Math.ceil(Math.max(features.length, 2) / 2);
    const blockH = Math.max(showCabinLeft ? 94 : 60, fRowsCount * 18 + 26);
    ensureSpace(blockH + 8);
    const secTop = cur.y;

    if (showCabinLeft) {
      drawSectionBanner(cur.page.ops, 'Cabin Design & Finish', MARGIN_X, secTop, leftColW);
      const swCount = Math.min(3, swatches.length);
      const swGap = 8;
      const swW = (leftColW - swGap * (swCount - 1)) / swCount;
      swatches.slice(0, 3).forEach((sw, idx) => {
        const sx = MARGIN_X + idx * (swW + swGap);
        const syTop = secTop - 24;
        const syBottom = syTop - 42;
        cur.page.ops.push(
          `0.863 0.902 0.945 rg ${BORDER_STROKE} 0.6 w ${sx} ${syBottom} ${swW} 42 re B`,
        );
        const prepared = swatchImgs[idx];
        if (prepared) {
          imgCounter += 1;
          const alias = `/Im${imgCounter}`;
          cur.page.images.push({ alias, img: prepared });
          const sc = Math.min((swW - 4) / prepared.width, 38 / prepared.height);
          const dw = prepared.width * sc;
          const dh = prepared.height * sc;
          cur.page.ops.push(
            `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${(sx + (swW - dw) / 2).toFixed(2)} ${(syBottom + (42 - dh) / 2).toFixed(2)} cm ${alias} Do Q`,
          );
        } else {
          const tone =
            idx === 0
              ? '0.796 0.835 0.882 rg'
              : idx === 1
                ? '0.886 0.910 0.941 rg'
                : '0.200 0.255 0.333 rg';
          cur.page.ops.push(`${tone} ${sx + 3} ${syBottom + 3} ${swW - 6} 36 re f`);
        }
        drawText(
          cur.page.ops,
          wrapLine(sw.title, 18)[0] || '',
          sx + 4,
          syBottom - 10,
          7.2,
          'F2',
          NAVY_FILL,
        );
      });
    }

    const fX = showCabinLeft ? MARGIN_X + leftColW + 14 : MARGIN_X;
    const featBannerTitle = isCctv
      ? 'Key Surveillance Features'
      : isElectrical
        ? 'Electrical Safety & Protection'
        : 'Key Features & Safety';
    drawSectionBanner(cur.page.ops, featBannerTitle, fX, secTop, rightColW);
    const halfF = (rightColW - 8) / 2;
    (features.length > 0
      ? features
      : isCctv
        ? [
            '24x7 HD / IP Recording',
            'Mobile App Remote Viewing',
            'Night Vision IR / ColorVu',
            'Motion Detection Alerts',
          ]
        : isElectrical
          ? [
              'MCB / MCCB Overload Protection',
              'RCCB / RCBO Earth Leakage Safety',
              'Dedicated Copper/GI Earthing',
              'Megger & Polarity Verification',
            ]
          : [
              'Automatic Rescue Device (ARD)',
              'Overload Protection',
              'Door Interlock Safety',
              'Infrared Door Sensor',
            ]
    ).forEach((feat, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const fx = fX + col * (halfF + 8);
      const fy = secTop - 34 - row * 18;
      cur.page.ops.push(`${LIGHT_BLUE_FILL} ${BLUE_STROKE} 0.6 w ${fx} ${fy - 2} 9 9 re B`);
      drawText(cur.page.ops, '+', fx + 2.2, fy, 7.5, 'F2', BLUE_FILL);
      drawText(
        cur.page.ops,
        wrapLine(feat, showCabinLeft ? 24 : 46)[0] || '',
        fx + 13,
        fy,
        7.5,
        'F1',
        BODY_TEXT,
      );
    });

    cur.y = secTop - blockH - 8;
  }

  // ===========================================================================
  // SECTION 4: SCOPE OF SUPPLY
  // ===========================================================================
  const scopeList = (input.scopeOfSupply || [])
    .map((s) =>
      typeof s === 'string'
        ? { label: s, included: true }
        : { label: s.label, included: s.included !== false },
    )
    .filter((s) => s.label && s.included);

  if (scopeList.length > 0) {
    const scopeRows = Math.ceil(scopeList.length / 2);
    ensureSpace(26 + scopeRows * 15);
    cur.y = drawSectionBanner(cur.page.ops, 'Scope of Supply', MARGIN_X, cur.y, CONTENT_W);
    const colW = (CONTENT_W - 14) / 2;
    scopeList.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = MARGIN_X + col * (colW + 14);
      const sy = cur.y - 10 - row * 15;
      drawText(cur.page.ops, '*', sx + 4, sy, 8.5, 'F2', BLUE_FILL);
      drawText(cur.page.ops, wrapLine(item.label, 48)[0] || '', sx + 14, sy, 8, 'F1', INK_TEXT);
    });
    cur.y -= scopeRows * 15 + 10;
  }

  // ===========================================================================
  // SECTION 5: COMMERCIAL OFFER TABLE (MULTI-PAGE REPEATING HEADERS)
  // ===========================================================================
  ensureSpace(84);
  cur.y = drawSectionBanner(cur.page.ops, 'Commercial Offer', MARGIN_X, cur.y, CONTENT_W);

  const drawOfferTableHeader = () => {
    cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - 20} ${CONTENT_W} 20 re f`);
    const hy = cur.y - 13.5;
    drawText(cur.page.ops, 'Sl.No', MARGIN_X + 6, hy, 8, 'F2', WHITE_FILL);
    drawText(cur.page.ops, 'Description', MARGIN_X + 36, hy, 8, 'F2', WHITE_FILL);
    drawText(cur.page.ops, 'HSN/SAC', MARGIN_X + 240, hy, 8, 'F2', WHITE_FILL);
    drawRightText(cur.page.ops, 'Qty', MARGIN_X + 324, hy, 8, 'F2', WHITE_FILL);
    drawText(cur.page.ops, 'Unit', MARGIN_X + 334, hy, 8, 'F2', WHITE_FILL);
    drawRightText(cur.page.ops, 'Rate (Rs.)', MARGIN_X + 444, hy, 8, 'F2', WHITE_FILL);
    drawRightText(cur.page.ops, 'Amount (Rs.)', MARGIN_X + CONTENT_W - 6, hy, 8, 'F2', WHITE_FILL);
    cur.y -= 20;
  };

  drawOfferTableHeader();

  input.pricing.items.forEach((item, idx) => {
    const descFull = item.itemType
      ? `${item.description} (${item.itemType})`
      : item.description;
    const descLines = wrapLine(descFull, 40);
    const rowH = Math.max(20, descLines.length * 11 + 8);
    ensureSpace(rowH + 4, drawOfferTableHeader);

    const rowBottom = cur.y - rowH;
    cur.page.ops.push(
      `${idx % 2 === 1 ? ROW_ALT_FILL : WHITE_FILL} ${BORDER_STROKE} 0.5 w ${MARGIN_X} ${rowBottom} ${CONTENT_W} ${rowH} re B`,
    );
    const textY = cur.y - 13;
    drawText(cur.page.ops, String(idx + 1), MARGIN_X + 10, textY, 8, 'F1', INK_TEXT);
    descLines.forEach((dl, di) => {
      drawText(cur.page.ops, dl, MARGIN_X + 36, textY - di * 11, 8, 'F1', INK_TEXT);
    });
    drawText(cur.page.ops, item.hsnSac || '-', MARGIN_X + 242, textY, 7.8, 'F1', BODY_TEXT);
    drawRightText(cur.page.ops, String(item.quantity), MARGIN_X + 324, textY, 8, 'F1', INK_TEXT);
    drawText(cur.page.ops, item.unit || 'unit', MARGIN_X + 334, textY, 7.8, 'F1', BODY_TEXT);
    drawRightText(cur.page.ops, formatNum(item.unitPrice), MARGIN_X + 444, textY, 8, 'F1', INK_TEXT);
    drawRightText(
      cur.page.ops,
      formatNum(item.lineTotal),
      MARGIN_X + CONTENT_W - 6,
      textY,
      8,
      'F2',
      INK_TEXT,
    );
    cur.y = rowBottom;
  });

  // Totals block
  const summaryRows: Array<[string, string]> = [
    ['Sub Total', formatInr(input.pricing.subtotal)],
  ];
  if (input.pricing.discountAmount > 0 || input.pricing.discountPercent > 0) {
    summaryRows.push([
      `Discount (${input.pricing.discountPercent}%)`,
      `- ${formatInr(input.pricing.discountAmount)}`,
    ]);
  }
  if (input.pricing.otherCharges > 0) {
    summaryRows.push(['Other Charges', formatInr(input.pricing.otherCharges)]);
  }
  summaryRows.push(['Taxable Amount', formatInr(input.pricing.taxableAmount)]);
  if (input.pricing.supplyType === GstSupplyType.INTER_STATE) {
    summaryRows.push([`IGST @ ${input.pricing.gstRatePercent}%`, formatInr(input.pricing.igstAmount)]);
  } else if (input.pricing.supplyType === GstSupplyType.EXEMPT) {
    summaryRows.push(['GST (Exempt)', formatInr(0)]);
  } else {
    const half = input.pricing.gstRatePercent / 2;
    summaryRows.push([`CGST @ ${half}%`, formatInr(input.pricing.cgstAmount)]);
    summaryRows.push([`SGST @ ${half}%`, formatInr(input.pricing.sgstAmount)]);
  }
  if (input.pricing.roundOff !== 0) {
    summaryRows.push([
      'Round Off',
      `${input.pricing.roundOff >= 0 ? '+' : ''} ${formatInr(input.pricing.roundOff)}`,
    ]);
  }

  const finH = summaryRows.length * 17 + 34;
  ensureSpace(finH + 8);
  const finTop = cur.y - 6;
  const sumW = 240;
  const wordsW = CONTENT_W - sumW - 12;

  // Amount in words box on left
  cur.page.ops.push(
    `${SOFT_BG_FILL} ${BORDER_STROKE} 0.6 w ${MARGIN_X} ${finTop - finH + 10} ${wordsW} ${finH - 10} re B`,
  );
  drawText(cur.page.ops, 'COMMERCIAL VALUE IN WORDS', MARGIN_X + 10, finTop - 16, 7.8, 'F2', NAVY_FILL);
  wrapLine(`Amount in Words: ${amountInWordsInr(input.pricing.grandTotal)}`, 46).forEach((wl, wi) => {
    drawText(cur.page.ops, wl, MARGIN_X + 10, finTop - 30 - wi * 12, 8.2, 'F2', INK_TEXT);
  });

  // Totals right table
  const sumX = MARGIN_X + wordsW + 12;
  let sy = finTop;
  summaryRows.forEach(([label, val]) => {
    cur.page.ops.push(
      `${WHITE_FILL} ${BORDER_STROKE} 0.5 w ${sumX} ${sy - 17} ${sumW} 17 re B`,
    );
    drawText(cur.page.ops, label, sumX + 8, sy - 12, 8, 'F1', BODY_TEXT);
    drawRightText(cur.page.ops, val, sumX + sumW - 8, sy - 12, 8, 'F2', INK_TEXT);
    sy -= 17;
  });
  cur.page.ops.push(`${NAVY_FILL} ${sumX} ${sy - 24} ${sumW} 24 re f`);
  drawText(cur.page.ops, 'Grand Total (INR)', sumX + 8, sy - 15.5, 9, 'F2', WHITE_FILL);
  drawRightText(
    cur.page.ops,
    formatInr(input.pricing.grandTotal),
    sumX + sumW - 8,
    sy - 15.5,
    10,
    'F2',
    WHITE_FILL,
  );
  cur.y = Math.min(finTop - finH, sy - 24) - 12;

  // ===========================================================================
  // SECTION 6: PAYMENT TERMS (CONFIGURABLE MILESTONES — NEVER HARDCODED)
  // ===========================================================================
  const milestones = input.paymentMilestones?.filter((m) => m.label) || [];
  if (milestones.length > 0 || input.paymentInstructions) {
    ensureSpace(64);
    cur.y = drawSectionBanner(cur.page.ops, 'Payment Terms', MARGIN_X, cur.y, CONTENT_W);
    if (milestones.length > 0) {
      const cols = Math.min(4, milestones.length);
      const gap = 8;
      const cardW = (CONTENT_W - gap * (cols - 1)) / cols;
      const rowsNeeded = Math.ceil(milestones.length / 4);
      for (let row = 0; row < rowsNeeded; row += 1) {
        ensureSpace(46);
        const slice = milestones.slice(row * 4, (row + 1) * 4);
        slice.forEach((m, idx) => {
          const mx = MARGIN_X + idx * (cardW + gap);
          const cardBottom = cur.y - 40;
          cur.page.ops.push(
            `${ROW_ALT_FILL} ${BORDER_STROKE} 0.6 w ${mx} ${cardBottom} ${cardW} 40 re B`,
          );
          drawText(
            cur.page.ops,
            m.percentage !== undefined ? `${m.percentage}%` : 'Milestone',
            mx + 10,
            cur.y - 15,
            10,
            'F2',
            NAVY_FILL,
          );
          drawText(
            cur.page.ops,
            wrapLine(m.label, 24)[0] || '',
            mx + 10,
            cur.y - 29,
            7.4,
            'F1',
            BODY_TEXT,
          );
        });
        cur.y -= 46;
      }
    } else if (input.paymentInstructions) {
      const lines = wrapLine(input.paymentInstructions, 94);
      const h = lines.length * 11 + 8;
      ensureSpace(h);
      cur.page.ops.push(
        `${ROW_ALT_FILL} ${BORDER_STROKE} 0.6 w ${MARGIN_X} ${cur.y - h} ${CONTENT_W} ${h} re B`,
      );
      lines.forEach((l, li) => {
        drawText(cur.page.ops, l, MARGIN_X + 8, cur.y - 12 - li * 11, 8, 'F1', BODY_TEXT);
      });
      cur.y -= h + 8;
    }
  }

  // ===========================================================================
  // SECTION 7, 8, 9: WARRANTY | AMC (OPTIONAL) | DELIVERY & INSTALLATION
  // ===========================================================================
  const hasTri =
    Boolean(input.warranty && (input.warranty.period || input.warranty.coverage)) ||
    Boolean(input.amc && (input.amc.annualCharges !== undefined || input.amc.coverage || input.amc.optional !== undefined)) ||
    Boolean(
      input.deliverySchedule &&
        (input.deliverySchedule.estimatedDelivery ||
          input.deliverySchedule.installationDuration ||
          input.deliverySchedule.siteReadinessConditions),
    );

  if (hasTri) {
    const gap = 10;
    const cardW = (CONTENT_W - gap * 2) / 3;
    const wLines = [
      input.warranty?.period ? `Period: ${input.warranty.period}` : '',
      input.warranty?.startDate ? `Start: ${input.warranty.startDate}` : '',
      input.warranty?.coverage || '',
      input.warranty?.exclusions ? `Excl: ${input.warranty.exclusions}` : '',
    ]
      .filter(Boolean)
      .flatMap((line) => wrapLine(line, 28));
    if (wLines.length === 0) wLines.push('As per LCW Standard Terms');

    const aLines = [
      input.amc?.optional ? 'Optional AMC Available' : '',
      input.amc?.annualCharges !== undefined
        ? `Charges: ${formatInr(input.amc.annualCharges)} / yr`
        : '',
      input.amc?.serviceFrequency ? `Frequency: ${input.amc.serviceFrequency}` : '',
      input.amc?.coverage || '',
      input.amc?.exclusions ? `Excl: ${input.amc.exclusions}` : '',
    ]
      .filter(Boolean)
      .flatMap((line) => wrapLine(line, 28));
    if (aLines.length === 0) aLines.push('Optional AMC on request');

    const dLines = [
      input.deliverySchedule?.estimatedDelivery
        ? `Delivery: ${input.deliverySchedule.estimatedDelivery}`
        : '',
      input.deliverySchedule?.installationDuration
        ? `Install: ${input.deliverySchedule.installationDuration}`
        : '',
      input.deliverySchedule?.siteReadinessConditions
        ? `Site: ${input.deliverySchedule.siteReadinessConditions}`
        : '',
    ]
      .filter(Boolean)
      .flatMap((line) => wrapLine(line, 28));
    if (dLines.length === 0) dLines.push('Subject to PO & site readiness');

    const maxLines = Math.max(wLines.length, aLines.length, dLines.length);
    const triH = Math.max(60, maxLines * 11 + 26);
    ensureSpace(triH + 8);

    [
      { title: 'Warranty', lines: wLines },
      { title: 'AMC (Optional)', lines: aLines },
      { title: 'Delivery & Installation', lines: dLines },
    ].forEach((card, idx) => {
      const cx = MARGIN_X + idx * (cardW + gap);
      const bottom = cur.y - triH;
      cur.page.ops.push(
        `${WHITE_FILL} ${BORDER_STROKE} 0.6 w ${cx} ${bottom} ${cardW} ${triH} re B`,
        `${LIGHT_BLUE_FILL} ${cx} ${cur.y - 18} ${cardW} 18 re f`,
      );
      drawText(cur.page.ops, card.title, cx + 8, cur.y - 12.5, 8.2, 'F2', NAVY_FILL);
      card.lines.forEach((line, li) => {
        drawText(cur.page.ops, line, cx + 7, cur.y - 29 - li * 11, 7.3, 'F1', BODY_TEXT);
      });
    });

    cur.y -= triH + 10;
  }

  // ===========================================================================
  // SECTION 10: TERMS & CONDITIONS (DYNAMIC FROM CRM / SETTINGS)
  // ===========================================================================
  if (input.termsAndConditions.length > 0) {
    ensureSpace(44);
    cur.y = drawSectionBanner(cur.page.ops, 'Terms & Conditions', MARGIN_X, cur.y, CONTENT_W);
    input.termsAndConditions.forEach((term, idx) => {
      const wrapped = wrapLine(`${idx + 1}. ${term}`, 98);
      const h = wrapped.length * 10.5 + 2;
      ensureSpace(h);
      wrapped.forEach((wl, wi) => {
        drawText(cur.page.ops, wl, MARGIN_X + 8, cur.y - 9 - wi * 10.5, 7.6, 'F1', BODY_TEXT);
      });
      cur.y -= h;
    });
    cur.y -= 8;
  }

  // ===========================================================================
  // SECTION 11: SIGNATURES (CUSTOMER & LCW AUTHORIZED SIGNATORY)
  // ===========================================================================
  ensureSpace(88);
  cur.y = drawSectionBanner(
    cur.page.ops,
    'Acceptance & Authorized Signatories',
    MARGIN_X,
    cur.y,
    CONTENT_W,
  );
  const sigW = (CONTENT_W - 14) / 2;
  const sigH = 64;
  const sigBottom = cur.y - sigH;

  // Customer Acceptance box
  cur.page.ops.push(
    `${WHITE_FILL} ${BORDER_STROKE} 0.6 w ${MARGIN_X} ${sigBottom} ${sigW} ${sigH} re B`,
  );
  drawText(cur.page.ops, 'Customer Acceptance', MARGIN_X + 10, cur.y - 14, 8.5, 'F2', NAVY_FILL);
  drawText(
    cur.page.ops,
    `Name: ${input.signatory?.customerName || input.customer.name || '________________'}`,
    MARGIN_X + 10,
    cur.y - 28,
    7.6,
    'F1',
    BODY_TEXT,
  );
  drawText(
    cur.page.ops,
    `Designation: ${input.signatory?.customerDesignation || '________________'}`,
    MARGIN_X + 10,
    cur.y - 40,
    7.6,
    'F1',
    BODY_TEXT,
  );
  drawText(
    cur.page.ops,
    'Signature: ___________________   Date: ___________',
    MARGIN_X + 10,
    cur.y - 54,
    7.6,
    'F1',
    BODY_TEXT,
  );

  // LCW Authorized Signatory box
  const rSigX = MARGIN_X + sigW + 14;
  cur.page.ops.push(
    `${WHITE_FILL} ${BORDER_STROKE} 0.6 w ${rSigX} ${sigBottom} ${sigW} ${sigH} re B`,
  );
  drawText(
    cur.page.ops,
    `For ${LCW_BRAND.COMPANY_NAME}`,
    rSigX + 10,
    cur.y - 14,
    8.5,
    'F2',
    NAVY_FILL,
  );
  if (sigImg) {
    imgCounter += 1;
    const alias = `/Im${imgCounter}`;
    cur.page.images.push({ alias, img: sigImg });
    const sc = Math.min(92 / sigImg.width, 24 / sigImg.height);
    cur.page.ops.push(
      `q ${(sigImg.width * sc).toFixed(2)} 0 0 ${(sigImg.height * sc).toFixed(2)} ${rSigX + 10} ${sigBottom + 22} cm ${alias} Do Q`,
    );
  }
  if (sealImg) {
    imgCounter += 1;
    const alias = `/Im${imgCounter}`;
    cur.page.images.push({ alias, img: sealImg });
    const sc = Math.min(44 / sealImg.width, 40 / sealImg.height);
    cur.page.ops.push(
      `q ${(sealImg.width * sc).toFixed(2)} 0 0 ${(sealImg.height * sc).toFixed(2)} ${rSigX + sigW - 56} ${sigBottom + 12} cm ${alias} Do Q`,
    );
  }
  drawText(
    cur.page.ops,
    input.signatory?.authorizedPerson ||
      input.authorizedSignatoryName ||
      'Authorized Signatory',
    rSigX + 10,
    sigBottom + 16,
    7.6,
    'F2',
    BODY_TEXT,
  );
  drawText(
    cur.page.ops,
    input.signatory?.authorizedDesignation || 'Sales & Commercials',
    rSigX + 10,
    sigBottom + 6,
    7.2,
    'F1',
    GREY_TEXT,
  );

  // Add repeating Navy branded Footer with dynamic Page X of Y on EVERY page
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.ops.push(`${NAVY_FILL} 0 0 ${PAGE_W} ${FOOTER_TOP_Y} re f`);
    drawText(p.ops, 'LIFTCRAFTWORKS', MARGIN_X, 42, 10, 'F2', WHITE_FILL);
    drawText(p.ops, deptTagline, MARGIN_X, 30, 7.2, 'F1', '0.918 0.957 0.988 rg');
    drawText(
      p.ops,
      wrapLine(input.companyAddress || 'Hyderabad, Telangana, India', 34)[0] || '',
      MARGIN_X + 140,
      43,
      7.4,
      'F1',
      WHITE_FILL,
    );
    drawText(p.ops, LCW_BRAND.CONTACT.EMAIL, MARGIN_X + 140, 32, 7.4, 'F1', WHITE_FILL);
    drawText(p.ops, LCW_BRAND.CONTACT.MOBILE, MARGIN_X + 140, 21, 7.4, 'F1', WHITE_FILL);
    drawText(
      p.ops,
      `www.${LCW_BRAND.CONTACT.WEBSITE}`,
      MARGIN_X + 325,
      36,
      7.5,
      'F1',
      '0.918 0.957 0.988 rg',
    );
    drawRightText(
      p.ops,
      `Page ${idx + 1} of ${totalPages}`,
      PAGE_W - MARGIN_X,
      41,
      8,
      'F2',
      '0.918 0.957 0.988 rg',
    );
    drawRightText(
      p.ops,
      'Confidential Commercial Proposal',
      PAGE_W - MARGIN_X,
      26,
      6.8,
      'F1',
      '0.796 0.847 0.902 rg',
    );
  });

  return assemblePdfDocument(pages, PAGE_W, PAGE_H);
}
