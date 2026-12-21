import {
  amountInWordsInr,
  BusinessDivision,
  createDefaultWorksContractAgreementData,
  LCW_BRAND,
  LCW_SUPPORTED_ELEVATOR_CATEGORIES,
  LCW_WCA_CLAUSE_10_EXCLUSIONS,
  LCW_WCA_CLAUSE_11_VARIATION_EXAMPLES,
  LCW_WCA_CLAUSE_12_COMMISSIONING_STEPS,
  LCW_WCA_CLAUSE_14_AMC_OPTIONS,
  LCW_WCA_CLAUSE_15_SAFETY_ITEMS,
  LCW_WCA_CLAUSE_18_HANDOVER_DOCS,
  LCW_WCA_CLAUSE_19_CANCELLATION_STEPS,
  LCW_WCA_CLAUSE_21_PRIORITY_DOCS,
  LCW_WCA_CLAUSE_6_PAYMENT_NOTES,
  LCW_WCA_CLAUSE_8_CUSTOMER_RESP,
  LCW_WCA_CLAUSE_9_LCW_RESP,
  mergeWorksContractAgreementData,
  type WorksContractAgreementData,
} from '@lcw/shared';
import { buildDepartmentWorksContractPdfBytes } from './department-works-contract-pdf';
import {
  assemblePdfDocument,
  escapePdfText,
  type PdfPageAssemblyPlan,
  prepareImageXObject,
  wrapLine,
} from './pdf';

export interface WorkerWorksContractPdfInput {
  division?: string;
  documentNumber: string;
  status?: string;
  issueDate?: string;
  customer?: {
    name?: string;
    companyName?: string;
    code?: string;
    phone?: string;
    email?: string;
    billingAddress?: string;
    siteAddress?: string;
    gstin?: string;
  };
  project?: {
    projectCode?: string;
    projectName?: string;
    projectLocation?: string;
  };
  company?: {
    companyName?: string;
    companyAddress?: string;
    phone?: string;
    email?: string;
    website?: string;
    authorizedSignatory?: string;
  };
  pricing?: {
    subtotal?: number;
    discountAmount?: number;
    taxableAmount?: number;
    gstAmount?: number;
    otherCharges?: number;
    grandTotal?: number;
  };
  customFields?: Array<{ label: string; value: string }>;
  contractData?: Partial<WorksContractAgreementData> | Record<string, unknown>;
  signatureBytes?: Uint8Array;
  sealBytes?: Uint8Array;
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523
const TOP_CONTENT_Y = PAGE_H - 36; // 806
const FOOTER_Y = 44;
const MIN_Y = FOOTER_Y + 18; // 62

// Palette matching reference LCW Agreement & Quotation PDFs
const NAVY_FILL = '0.043 0.145 0.271 rg'; // #0B2545
const NAVY_STROKE = '0.043 0.145 0.271 RG';
const BLUE_FILL = '0.082 0.349 0.620 rg'; // #15599E
const ICE_FILL = '0.914 0.945 0.976 rg'; // #E9F1F9
const SOFT_FILL = '0.969 0.980 0.992 rg'; // #F7FAFD
const WHITE_FILL = '1 1 1 rg';
const BORDER_STROKE = '0.796 0.847 0.902 RG'; // #CBD8E6
const INK_TEXT = '0.086 0.125 0.196 rg'; // #162032
const BODY_TEXT = '0.176 0.224 0.298 rg'; // #2D394C
const MUTED_TEXT = '0.400 0.451 0.525 rg'; // #667386
const WATERMARK_FILL = '0.925 0.949 0.973 rg';

/** Normalize unicode punctuation to ASCII so Worker Type1 Helvetica renders cleanly. */
function cleanAscii(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ');
}

function formatAmountText(val: number | string | undefined, fallback = '[Amount]'): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return `Rs. ${val.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (typeof val === 'string' && val.trim()) {
    const cleaned = cleanAscii(val).trim();
    return cleaned.startsWith('Rs.') ? cleaned : `Rs. ${cleaned}`;
  }
  return `Rs. ${fallback}`;
}

function drawText(
  ops: string[],
  text: string,
  x: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  colorOp = BODY_TEXT,
) {
  const safe = escapePdfText(cleanAscii(text));
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`,
  );
}

function drawRightText(
  ops: string[],
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  colorOp = BODY_TEXT,
) {
  const safe = escapePdfText(cleanAscii(text));
  const estW = safe.length * size * (font === 'F2' ? 0.54 : 0.49);
  const x = Math.max(MARGIN_X, rightX - estW);
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`,
  );
}

function drawCenterText(
  ops: string[],
  text: string,
  centerX: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  colorOp = BODY_TEXT,
) {
  const safe = escapePdfText(cleanAscii(text));
  const estW = safe.length * size * (font === 'F2' ? 0.54 : 0.49);
  const x = Math.max(MARGIN_X, centerX - estW / 2);
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`,
  );
}

function wrapClean(text: string, maxChars: number): string[] {
  return wrapLine(cleanAscii(text), maxChars);
}

interface TableColumnSpec {
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export async function buildWorksContractAgreementPdfBytes(
  input: WorkerWorksContractPdfInput,
): Promise<Uint8Array> {
  if (
    input.division === BusinessDivision.CCTV_SECURITY ||
    input.division === BusinessDivision.ELECTRICAL
  ) {
    return buildDepartmentWorksContractPdfBytes({
      division: input.division,
      documentNumber: input.documentNumber,
      status: input.status,
      issueDate: input.issueDate,
      customer: input.customer,
      project: input.project,
      company: input.company,
      pricing: input.pricing,
      contractData: input.contractData as Record<string, unknown> | undefined,
      signatureBytes: input.signatureBytes,
      sealBytes: input.sealBytes,
    });
  }

  const [sigImg, sealImg] = await Promise.all([
    prepareImageXObject(input.signatureBytes),
    prepareImageXObject(input.sealBytes),
  ]);

  const fieldMap = new Map<string, string>();
  for (const f of input.customFields || []) {
    if (f.label && f.value?.trim()) {
      fieldMap.set(f.label.toLowerCase(), f.value.trim());
    }
  }

  const base = createDefaultWorksContractAgreementData();
  const data: WorksContractAgreementData = mergeWorksContractAgreementData(
    base,
    (input.contractData || {}) as Partial<WorksContractAgreementData>,
  );

  // Hydrate Document Control & Parties from top-level StudioDocument inputs when placeholders remain
  if (!data.documentControl.agreementNumber || data.documentControl.agreementNumber === 'LCW/WCA/2026/0001') {
    data.documentControl.agreementNumber = input.documentNumber || data.documentControl.agreementNumber;
  }
  if (input.issueDate && (!data.documentControl.agreementDate || data.documentControl.agreementDate === '[Date]')) {
    data.documentControl.agreementDate = input.issueDate.slice(0, 10);
  }
  if (input.status && data.documentControl.agreementStatus === 'Draft / Approved / Signed') {
    data.documentControl.agreementStatus = String(input.status).toUpperCase();
  }
  if (input.customer?.code && data.documentControl.customerId === '[Customer ID]') {
    data.documentControl.customerId = input.customer.code;
  }
  if (input.project?.projectName && data.documentControl.projectName === '[Project Name]') {
    data.documentControl.projectName = input.project.projectName;
  }
  if (input.project?.projectLocation && data.documentControl.projectAddress === '[Complete Address]') {
    data.documentControl.projectAddress = input.project.projectLocation;
  }
  const qRef = fieldMap.get('quotation number') || fieldMap.get('linked quotation no.');
  if (qRef && data.documentControl.quotationNumber === '[Quotation Number]') {
    data.documentControl.quotationNumber = qRef;
  }
  const woRef = fieldMap.get('work order number');
  if (woRef && data.documentControl.workOrderNumber === '[Work Order Number]') {
    data.documentControl.workOrderNumber = woRef;
  }
  const salesRep = fieldMap.get('sales representative');
  if (salesRep && data.documentControl.salesRepresentative === '[Employee Name]') {
    data.documentControl.salesRepresentative = salesRep;
  }

  if (input.customer?.name && data.parties.customerName === '[Name]') {
    data.parties.customerName = input.customer.name;
  }
  if (input.customer?.companyName && data.parties.customerCompanyName === '[Company Name]') {
    data.parties.customerCompanyName = input.customer.companyName;
  }
  if (
    (input.customer?.billingAddress || input.customer?.siteAddress) &&
    data.parties.customerAddress === '[Complete Address]'
  ) {
    data.parties.customerAddress =
      input.customer.billingAddress || input.customer.siteAddress || data.parties.customerAddress;
  }
  if (input.customer?.phone && data.parties.customerMobile === '[Mobile Number]') {
    data.parties.customerMobile = input.customer.phone;
  }
  if (input.customer?.email && data.parties.customerEmail === '[Email Address]') {
    data.parties.customerEmail = input.customer.email;
  }
  if (input.customer?.gstin && data.parties.customerGstin === '[GSTIN, if applicable]') {
    data.parties.customerGstin = input.customer.gstin;
  }

  const companyName = input.company?.companyName || data.parties.contractorName || 'LIFTCRAFTWORKS (LCW)';
  const companyOffice =
    input.company?.companyAddress && input.company.companyAddress !== 'Hyderabad, Telangana, India'
      ? input.company.companyAddress
      : data.parties.contractorOffice || LCW_BRAND.CONTACT.OFFICE_ADDRESS;
  const companyPhone = input.company?.phone || LCW_BRAND.CONTACT.MOBILE_DISPLAY;
  const companyEmail = input.company?.email || LCW_BRAND.CONTACT.EMAIL;
  const companyWebsite = input.company?.website || LCW_BRAND.DOMAINS.WEBSITE;

  // Hydrate Clause 5 Pricing from StudioDocument pricing if Contract Pricing is still 0
  if (input.pricing && (input.pricing.grandTotal || 0) > 0 && data.pricingSummary.totalContractValue === 0) {
    data.pricingSummary.basicContractValue = Number(input.pricing.subtotal || 0);
    data.pricingSummary.discount = Number(input.pricing.discountAmount || 0);
    data.pricingSummary.taxableAmount = Number(input.pricing.taxableAmount || 0);
    data.pricingSummary.gst = Number(input.pricing.gstAmount || 0);
    data.pricingSummary.additionalApprovedCharges = Number(input.pricing.otherCharges || 0);
    data.pricingSummary.totalContractValue = Number(input.pricing.grandTotal || 0);
    data.pricingSummary.amountInWords = amountInWordsInr(data.pricingSummary.totalContractValue);
  }

  const statusText = String(input.status || 'DRAFT').toUpperCase();
  const watermarkText =
    statusText === 'CANCELLED'
      ? 'CANCELLED'
      : statusText === 'DRAFT'
        ? 'LIFTCRAFTWORKS DRAFT'
        : '';

  const pages: PdfPageAssemblyPlan[] = [];
  let imgCounter = 0;

  const createPage = (): { page: PdfPageAssemblyPlan; y: number } => {
    const ops: string[] = [];
    if (watermarkText) {
      ops.push(
        `BT /F2 34 Tf ${WATERMARK_FILL} 0.866 0.5 -0.5 0.866 135 330 Tm (${escapePdfText(watermarkText)}) Tj ET`,
      );
    }
    const page: PdfPageAssemblyPlan = { ops, images: [] };
    pages.push(page);
    return { page, y: TOP_CONTENT_Y };
  };

  let cur = createPage();

  const ensureSpace = (needed: number) => {
    if (cur.y - needed < MIN_Y) {
      cur = createPage();
    }
  };

  const drawPartBanner = (title: string) => {
    ensureSpace(34);
    const h = 22;
    cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - h} ${CONTENT_W} ${h} re f`);
    drawText(cur.page.ops, title, MARGIN_X + 10, cur.y - 15, 11, 'F2', WHITE_FILL);
    cur.y -= h + 8;
  };

  const drawClauseHeading = (title: string) => {
    ensureSpace(34);
    const h = 16;
    cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - h} 3 ${h} re f`);
    drawText(cur.page.ops, title, MARGIN_X + 9, cur.y - 12, 10.2, 'F2', NAVY_FILL);
    cur.y -= h + 6;
  };

  const drawParagraph = (text: string, size = 8.8, color = BODY_TEXT, spaceAfter = 5) => {
    const lines = wrapClean(text, 94);
    for (const line of lines) {
      ensureSpace(14);
      drawText(cur.page.ops, line, MARGIN_X, cur.y - 9, size, 'F1', color);
      cur.y -= 12;
    }
    cur.y -= spaceAfter;
  };

  const drawBullets = (items: readonly string[], numbered = false, spaceAfter = 6) => {
    items.forEach((item, idx) => {
      const prefix = numbered ? `${idx + 1}. ` : '* ';
      const lines = wrapClean(`${prefix}${item}`, 90);
      lines.forEach((line, lIdx) => {
        ensureSpace(14);
        drawText(
          cur.page.ops,
          line,
          lIdx === 0 ? MARGIN_X + 10 : MARGIN_X + 20,
          cur.y - 9,
          8.7,
          'F1',
          BODY_TEXT,
        );
        cur.y -= 12;
      });
    });
    cur.y -= spaceAfter;
  };

  const drawTable = (
    columns: TableColumnSpec[],
    rows: Array<{ cells: string[]; highlight?: boolean; boldCells?: number[] }>,
    options?: { fontSize?: number; padY?: number },
  ) => {
    const fontSize = options?.fontSize ?? 8.4;
    const padY = options?.padY ?? 4.5;
    const headerH = 19;

    const drawHeader = () => {
      ensureSpace(headerH + 18);
      cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - headerH} ${CONTENT_W} ${headerH} re f`);
      let cx = MARGIN_X;
      for (const col of columns) {
        if (col.label) {
          if (col.align === 'right') {
            drawRightText(cur.page.ops, col.label, cx + col.width - 7, cur.y - 12.5, fontSize, 'F2', WHITE_FILL);
          } else {
            drawText(cur.page.ops, col.label, cx + 7, cur.y - 12.5, fontSize, 'F2', WHITE_FILL);
          }
        }
        cx += col.width;
      }
      cur.y -= headerH;
    };

    drawHeader();

    for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
      const row = rows[rIdx];
      const wrappedCols = columns.map((col, cIdx) => {
        const approxChars = Math.max(8, Math.floor((col.width - 14) / (fontSize * 0.52)));
        return wrapClean(row.cells[cIdx] ?? '', approxChars);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((w) => w.length));
      const rowH = maxLines * 11 + padY * 2;

      if (cur.y - rowH < MIN_Y) {
        cur = createPage();
        drawHeader();
      }

      if (row.highlight) {
        cur.page.ops.push(`${ICE_FILL} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re f`);
      } else if (rIdx % 2 === 1) {
        cur.page.ops.push(`${SOFT_FILL} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re f`);
      }

      cur.page.ops.push(`0.45 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re S`);
      let vx = MARGIN_X;
      for (let cIdx = 0; cIdx < columns.length - 1; cIdx += 1) {
        vx += columns[cIdx].width;
        cur.page.ops.push(`${vx} ${cur.y} m ${vx} ${cur.y - rowH} l S`);
      }

      let cx = MARGIN_X;
      columns.forEach((col, cIdx) => {
        const lines = wrappedCols[cIdx];
        const isBold = Boolean(row.highlight) || Boolean(row.boldCells?.includes(cIdx));
        const font: 'F1' | 'F2' = isBold ? 'F2' : 'F1';
        let ty = cur.y - padY - 7.5;
        for (const ln of lines) {
          if (col.align === 'right') {
            drawRightText(cur.page.ops, ln, cx + col.width - 7, ty, fontSize, font, INK_TEXT);
          } else {
            drawText(cur.page.ops, ln, cx + 7, ty, fontSize, font, INK_TEXT);
          }
          ty -= 11;
        }
        cx += col.width;
      });

      cur.y -= rowH;
    }
    cur.y -= 8;
  };

  const drawBoxCard = (
    title: string,
    lines: Array<{ text: string; boldPrefix?: string }>,
    accent = true,
  ) => {
    const wrapped: Array<{ text: string; boldPrefix?: string }> = [];
    for (const item of lines) {
      const full = item.boldPrefix ? `${item.boldPrefix} ${item.text}` : item.text;
      const parts = wrapClean(full, 88);
      parts.forEach((part, idx) => {
        if (idx === 0 && item.boldPrefix && part.startsWith(item.boldPrefix)) {
          wrapped.push({
            boldPrefix: item.boldPrefix,
            text: part.slice(item.boldPrefix.length).trimStart(),
          });
        } else {
          wrapped.push({ text: part });
        }
      });
    }
    const boxH = 24 + wrapped.length * 12 + 6;
    ensureSpace(boxH + 6);
    cur.page.ops.push(
      `${SOFT_FILL} ${MARGIN_X} ${cur.y - boxH} ${CONTENT_W} ${boxH} re f`,
      `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - boxH} ${CONTENT_W} ${boxH} re S`,
    );
    if (accent) {
      cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - boxH} 3 ${boxH} re f`);
    }
    drawText(cur.page.ops, title, MARGIN_X + 10, cur.y - 14, 9, 'F2', NAVY_FILL);
    let ly = cur.y - 28;
    for (const row of wrapped) {
      if (row.boldPrefix) {
        drawText(cur.page.ops, row.boldPrefix, MARGIN_X + 10, ly, 8.6, 'F2', INK_TEXT);
        const offsetX = row.boldPrefix.length * 4.7 + 4;
        drawText(cur.page.ops, row.text, MARGIN_X + 10 + offsetX, ly, 8.6, 'F1', BODY_TEXT);
      } else {
        drawText(cur.page.ops, row.text, MARGIN_X + 10, ly, 8.6, 'F1', BODY_TEXT);
      }
      ly -= 12;
    }
    cur.y -= boxH + 8;
  };

  const drawTwoSignBox = (
    leftTitle: string,
    leftSub: string,
    rightTitle: string,
    rightSub: string,
  ) => {
    const h = 42;
    ensureSpace(h + 8);
    cur.page.ops.push(
      `${SOFT_FILL} ${MARGIN_X} ${cur.y - h} ${CONTENT_W} ${h} re f`,
      `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - h} ${CONTENT_W} ${h} re S`,
    );
    drawText(cur.page.ops, leftTitle, MARGIN_X + 10, cur.y - 15, 8.6, 'F2', NAVY_FILL);
    drawText(cur.page.ops, leftSub, MARGIN_X + 10, cur.y - 31, 8.5, 'F1', BODY_TEXT);
    drawText(cur.page.ops, rightTitle, MARGIN_X + 270, cur.y - 15, 8.6, 'F2', NAVY_FILL);
    drawText(cur.page.ops, rightSub, MARGIN_X + 270, cur.y - 31, 8.5, 'F1', BODY_TEXT);
    cur.y -= h + 8;
  };

  // =========================================================================
  // PAGE 1 HEADER (MATCHING ATTACHED 15-PAGE AGREEMENT PDF)
  // =========================================================================
  drawText(cur.page.ops, companyName, MARGIN_X, cur.y - 14, 17, 'F2', NAVY_FILL);
  drawText(cur.page.ops, 'ELEVATOR WORKS CONTRACT AGREEMENT', MARGIN_X, cur.y - 32, 11.5, 'F2', BLUE_FILL);
  drawText(
    cur.page.ops,
    'Supply  |  Installation  |  Modernization  |  Maintenance',
    MARGIN_X,
    cur.y - 46,
    8.5,
    'F1',
    MUTED_TEXT,
  );
  drawText(
    cur.page.ops,
    `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`,
    MARGIN_X,
    cur.y - 60,
    8.2,
    'F1',
    INK_TEXT,
  );
  drawText(cur.page.ops, `Office: ${companyOffice}`, MARGIN_X, cur.y - 72, 8.2, 'F1', INK_TEXT);
  cur.page.ops.push(
    `1.5 w ${NAVY_STROKE} ${MARGIN_X} ${cur.y - 80} m ${PAGE_W - MARGIN_X} ${cur.y - 80} l S`,
  );
  cur.y -= 92;

  // DOCUMENT CONTROL
  drawClauseHeading('DOCUMENT CONTROL');
  drawTable(
    [
      { label: 'Field', width: 195 },
      { label: 'Details', width: CONTENT_W - 195 },
    ],
    [
      { cells: ['Agreement Number', data.documentControl.agreementNumber], boldCells: [0] },
      { cells: ['Quotation Number', data.documentControl.quotationNumber], boldCells: [0] },
      { cells: ['Work Order Number', data.documentControl.workOrderNumber], boldCells: [0] },
      { cells: ['Customer ID', data.documentControl.customerId], boldCells: [0] },
      { cells: ['Agreement Date', data.documentControl.agreementDate], boldCells: [0] },
      { cells: ['Project Name', data.documentControl.projectName], boldCells: [0] },
      { cells: ['Project Address', data.documentControl.projectAddress], boldCells: [0] },
      { cells: ['Sales Representative', data.documentControl.salesRepresentative], boldCells: [0] },
      { cells: ['Agreement Status', data.documentControl.agreementStatus], boldCells: [0] },
    ],
  );

  // PART I
  drawPartBanner('PART I - WORKS CONTRACT');

  // 1. PARTIES TO THE AGREEMENT
  drawClauseHeading('1. PARTIES TO THE AGREEMENT');
  drawParagraph('This agreement is entered into between:');
  drawBoxCard('FIRST PARTY - CONTRACTOR', [
    {
      boldPrefix: `${data.parties.contractorName},`,
      text: `having its registered/business office at ${data.parties.contractorOffice}, hereinafter referred to as the "Company" or "Contractor".`,
    },
  ]);
  drawBoxCard('SECOND PARTY - CUSTOMER', [
    { boldPrefix: 'Customer Name:', text: data.parties.customerName },
    { boldPrefix: 'Company Name:', text: data.parties.customerCompanyName },
    { boldPrefix: 'Address:', text: data.parties.customerAddress },
    { boldPrefix: 'Mobile:', text: `${data.parties.customerMobile}   |   Email: ${data.parties.customerEmail}` },
    { boldPrefix: 'GSTIN:', text: data.parties.customerGstin },
    { text: 'Hereinafter referred to as the "Customer".' },
  ]);
  drawParagraph('Both parties agree to the following terms and conditions.');

  // 2. PROJECT AND ELEVATOR CATEGORY
  drawClauseHeading('2. PROJECT AND ELEVATOR CATEGORY');
  drawParagraph('The project shall cover the elevator category selected in the approved quotation. Supported categories:');
  drawBullets(LCW_SUPPORTED_ELEVATOR_CATEGORIES, true, 6);
  drawParagraph('Project Details:', 9, INK_TEXT, 4);
  drawTable(
    [
      { label: 'Description', width: 195 },
      { label: 'Details', width: CONTENT_W - 195 },
    ],
    [
      { cells: ['Elevator Category', data.projectDetails.elevatorCategory], boldCells: [0] },
      { cells: ['Number of Elevators', data.projectDetails.numberOfElevators], boldCells: [0] },
      { cells: ['Building Type', data.projectDetails.buildingType], boldCells: [0] },
      { cells: ['Number of Floors', data.projectDetails.numberOfFloors], boldCells: [0] },
      { cells: ['Number of Stops', data.projectDetails.numberOfStops], boldCells: [0] },
      { cells: ['Number of Entrances', data.projectDetails.numberOfEntrances], boldCells: [0] },
      { cells: ['Project Type', data.projectDetails.projectType], boldCells: [0] },
    ],
  );

  // 3. SCOPE OF WORK
  drawClauseHeading('3. SCOPE OF WORK');
  drawParagraph(
    'LCW agrees to supply, install, test and commission the elevator system as per the mutually approved quotation and technical annexures. The scope may include:',
  );
  drawBullets(data.scopeOfWorkItems);
  drawParagraph(
    'Only items included in the approved quotation and technical specifications shall be treated as part of the contract.',
  );

  // 4. TECHNICAL SPECIFICATIONS
  drawClauseHeading('4. TECHNICAL SPECIFICATIONS');
  drawParagraph('The final specifications shall be recorded in Annexure A. The specification shall include:');
  drawBullets(data.technicalSpecChecklist);
  drawParagraph('No technical substitution or material change shall be made without the required approval and documentation.');

  // 5. CONTRACT PRICE AND TAXES
  drawClauseHeading('5. CONTRACT PRICE AND TAXES');
  drawTable(
    [
      { label: 'Particulars', width: 210 },
      { label: 'Amount (INR)', width: CONTENT_W - 210, align: 'right' },
    ],
    [
      { cells: ['Basic Contract Value', formatAmountText(data.pricingSummary.basicContractValue)], boldCells: [0] },
      { cells: ['Discount', formatAmountText(data.pricingSummary.discount)], boldCells: [0] },
      { cells: ['Taxable Amount', formatAmountText(data.pricingSummary.taxableAmount)], boldCells: [0] },
      { cells: ['GST', formatAmountText(data.pricingSummary.gst)], boldCells: [0] },
      { cells: ['Additional Approved Charges', formatAmountText(data.pricingSummary.additionalApprovedCharges)], boldCells: [0] },
      {
        cells: ['TOTAL CONTRACT VALUE', formatAmountText(data.pricingSummary.totalContractValue, '[Final Amount]')],
        highlight: true,
        boldCells: [0, 1],
      },
      { cells: ['Amount in Words', data.pricingSummary.amountInWords || '[Amount in Words]'], boldCells: [0] },
    ],
  );
  drawParagraph('Applicable taxes shall be charged as per prevailing laws and the agreed quotation.');

  // 6. PAYMENT TERMS
  drawClauseHeading('6. PAYMENT TERMS');
  drawParagraph('The payment schedule shall be as stated in the approved quotation. Illustrative milestone structure:');
  drawTable(
    [
      { label: 'Stage', width: 390 },
      { label: 'Percentage', width: CONTENT_W - 390, align: 'right' },
    ],
    [
      ...data.paymentMilestones.map((m) => ({
        cells: [m.stage, m.percentage],
      })),
      { cells: ['Total', '100%'], highlight: true, boldCells: [0, 1] },
    ],
  );
  drawParagraph('The actual percentages may be modified for individual projects by written agreement.');
  drawBullets(LCW_WCA_CLAUSE_6_PAYMENT_NOTES, true);

  // 7. DELIVERY AND INSTALLATION SCHEDULE
  drawClauseHeading('7. DELIVERY AND INSTALLATION SCHEDULE');
  drawTable(
    [
      { label: 'Milestone', width: 210 },
      { label: 'Expected Timeline', width: CONTENT_W - 210 },
    ],
    [
      { cells: ['Expected material delivery', data.deliverySchedule.expectedMaterialDeliveryWeeks], boldCells: [0] },
      { cells: ['Expected installation duration', data.deliverySchedule.expectedInstallationDurationDays], boldCells: [0] },
      { cells: ['Expected commissioning date', data.deliverySchedule.expectedCommissioningDate], boldCells: [0] },
    ],
  );
  drawParagraph(
    'The schedule shall commence after receipt of the required advance payment, final technical approval and confirmation of site readiness, as applicable.',
  );
  drawParagraph(
    'Delays arising from incomplete civil work, unavailable electrical supply, delayed customer approvals, payment defaults or circumstances beyond reasonable control may require a revised schedule.',
  );

  // 8. CUSTOMER RESPONSIBILITIES
  drawClauseHeading('8. CUSTOMER RESPONSIBILITIES');
  drawParagraph('The customer shall:');
  drawBullets(LCW_WCA_CLAUSE_8_CUSTOMER_RESP, true);
  drawParagraph('The responsibilities shall be verified through Annexure E.');

  // 9. LCW RESPONSIBILITIES
  drawClauseHeading('9. LCW RESPONSIBILITIES');
  drawParagraph('LCW shall:');
  drawBullets(LCW_WCA_CLAUSE_9_LCW_RESP, true);

  // 10. EXCLUSIONS
  drawClauseHeading('10. EXCLUSIONS');
  drawParagraph('Unless specifically included in the approved quotation, the following shall be excluded:');
  drawBullets(LCW_WCA_CLAUSE_10_EXCLUSIONS);

  // 11. ADDITIONAL WORK AND VARIATIONS
  drawClauseHeading('11. ADDITIONAL WORK AND VARIATIONS');
  drawParagraph('Any changes to the original scope shall be recorded through an approved variation order. Examples include:');
  drawBullets(LCW_WCA_CLAUSE_11_VARIATION_EXAMPLES);
  drawParagraph(
    'The variation order shall mention the additional scope, price, taxes and schedule impact. No additional charge shall be treated as approved without documented customer authorization.',
  );

  // 12. INSTALLATION AND COMMISSIONING
  drawClauseHeading('12. INSTALLATION AND COMMISSIONING');
  drawParagraph('Installation shall be carried out by suitably qualified personnel. Before handover:');
  drawBullets(LCW_WCA_CLAUSE_12_COMMISSIONING_STEPS, true);

  // 13. PROJECT-SPECIFIC WARRANTY
  drawClauseHeading('13. PROJECT-SPECIFIC WARRANTY');
  drawParagraph('Warranty shall be governed by the separate Warranty Schedule in Annexure G. The following shall be completed for every project:');
  drawTable(
    [
      { label: 'Warranty Item', width: 205 },
      { label: 'Project Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Warranty Duration', data.warrantySchedule.warrantyDuration], boldCells: [0] },
      { cells: ['Warranty Start Date', data.warrantySchedule.warrantyStartDate], boldCells: [0] },
      { cells: ['Warranty End Date', data.warrantySchedule.warrantyEndDate], boldCells: [0] },
      { cells: ['Machine Warranty', data.warrantySchedule.machineWarranty], boldCells: [0] },
      { cells: ['Controller Warranty', data.warrantySchedule.controllerWarranty], boldCells: [0] },
      { cells: ['Door System Warranty', data.warrantySchedule.doorSystemWarranty], boldCells: [0] },
      { cells: ['Other Components', data.warrantySchedule.otherComponentsWarranty], boldCells: [0] },
      { cells: ['Warranty Service Contact', data.warrantySchedule.warrantyServiceContact], boldCells: [0] },
    ],
  );
  drawParagraph(
    'Warranty duration and coverage shall not be assumed to be identical for all projects. Unless expressly included, warranty does not cover damage arising from misuse, negligence, unauthorized repair, unauthorized modifications, accidents, water ingress, abnormal power conditions or other excluded external causes. Consumables and normal wear-and-tear items may be excluded according to the signed warranty schedule.',
  );

  // 14. ANNUAL MAINTENANCE CONTRACT
  drawClauseHeading('14. ANNUAL MAINTENANCE CONTRACT');
  drawParagraph('Following warranty expiry, the customer may enter into a separate AMC agreement. Available options:');
  drawBullets(LCW_WCA_CLAUSE_14_AMC_OPTIONS);
  drawParagraph('The AMC shall specify service frequency, response arrangements, covered parts, exclusions, service charges and duration.');

  // 15. SAFETY RESPONSIBILITIES
  drawClauseHeading('15. SAFETY RESPONSIBILITIES');
  drawParagraph('The customer shall ensure:');
  drawBullets(LCW_WCA_CLAUSE_15_SAFETY_ITEMS);
  drawParagraph('Emergency rescue procedures shall be communicated to the building management.');

  // 16. DELAYS AND FORCE MAJEURE
  drawClauseHeading('16. DELAYS AND FORCE MAJEURE');
  drawParagraph(
    'Neither party shall be held responsible for qualifying delays caused by events beyond reasonable control, including natural disasters, government restrictions, transport disruptions, major supply-chain interruptions, strikes or other qualifying events. The affected party shall notify the other party and cooperate to minimize the impact.',
  );

  // 17. LIABILITY AND INSURANCE
  drawClauseHeading('17. LIABILITY AND INSURANCE');
  drawParagraph(
    'Each party shall be responsible for its respective contractual and statutory obligations. The Company shall take reasonable precautions during installation and maintain applicable insurance as required by law and the agreed project scope. Liability shall be determined according to applicable law and the circumstances of the loss. Nothing in this agreement shall exclude liability that cannot legally be excluded.',
  );

  // 18. HANDOVER AND ACCEPTANCE
  drawClauseHeading('18. HANDOVER AND ACCEPTANCE');
  drawParagraph('Following installation and successful completion of required tests, LCW shall arrange formal handover. Handover documents may include:');
  drawBullets(LCW_WCA_CLAUSE_18_HANDOVER_DOCS);
  drawParagraph('Any outstanding defects shall be recorded in a punch list with agreed rectification dates.');

  // 19. CANCELLATION AND TERMINATION
  drawClauseHeading('19. CANCELLATION AND TERMINATION');
  drawParagraph(
    'Either party may terminate the agreement for a material breach by the other party if the breach is not rectified within the agreed written notice period. If the customer cancels the project:',
  );
  drawBullets(LCW_WCA_CLAUSE_19_CANCELLATION_STEPS, true);

  // 20. DISPUTES AND JURISDICTION
  drawClauseHeading('20. DISPUTES AND JURISDICTION');
  drawParagraph(
    `Both parties shall attempt to resolve disputes through mutual discussion. If unresolved, the parties may pursue mediation or other remedies available under applicable law. Subject to applicable law, courts having jurisdiction over ${data.jurisdictionLocation} shall have jurisdiction over disputes arising from this agreement.`,
  );

  // 21. DOCUMENT PRIORITY AND AMENDMENTS
  drawClauseHeading('21. DOCUMENT PRIORITY AND AMENDMENTS');
  drawParagraph('The agreement shall be read with the following documents:');
  drawBullets(LCW_WCA_CLAUSE_21_PRIORITY_DOCS, true);
  drawParagraph('Amendments must be recorded in writing and signed by authorized representatives of both parties.');

  // 22. FINAL DECLARATION + SIGNATURES + WITNESSES
  drawClauseHeading('22. FINAL DECLARATION');
  drawParagraph(
    'Both parties confirm that they have reviewed the contract, quotation, technical specifications, commercial terms, responsibilities and exclusions. Both parties agree to comply with the mutually accepted conditions. This agreement becomes effective on execution by both parties.',
  );

  const sigGridH = 128;
  ensureSpace(sigGridH + 92);
  const colW = CONTENT_W / 2;
  const sigTop = cur.y;
  cur.page.ops.push(
    `${ICE_FILL} ${MARGIN_X} ${sigTop - 20} ${CONTENT_W} 20 re f`,
    `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${sigTop - sigGridH} ${CONTENT_W} ${sigGridH} re S`,
    `${MARGIN_X + colW} ${sigTop} m ${MARGIN_X + colW} ${sigTop - sigGridH} l S`,
  );
  drawText(cur.page.ops, 'CUSTOMER ACCEPTANCE', MARGIN_X + 8, sigTop - 13.5, 8.6, 'F2', NAVY_FILL);
  drawText(cur.page.ops, 'FOR LIFTCRAFTWORKS (LCW)', MARGIN_X + colW + 8, sigTop - 13.5, 8.6, 'F2', NAVY_FILL);

  const custRep = data.customerAcceptance.representativeName || '______________________';
  const lcwRep = data.lcwAcceptance.representativeName || input.company?.authorizedSignatory || '______________________';
  drawText(cur.page.ops, 'Customer / Authorized Representative:', MARGIN_X + 8, sigTop - 32, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, custRep, MARGIN_X + 8, sigTop - 46, 8.4, 'F1', BODY_TEXT);
  drawText(cur.page.ops, `Designation: ${data.customerAcceptance.designation || '______________________'}`, MARGIN_X + 8, sigTop - 64, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Signature: ${data.customerAcceptance.signatureLabel || '______________________'}`, MARGIN_X + 8, sigTop - 82, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Company Seal: ${data.customerAcceptance.companySealLabel || '______________________'}`, MARGIN_X + 8, sigTop - 100, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Date: ${data.customerAcceptance.date || '______________________'}`, MARGIN_X + 8, sigTop - 118, 8.4, 'F2', INK_TEXT);

  drawText(cur.page.ops, 'Authorized Representative:', MARGIN_X + colW + 8, sigTop - 32, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, lcwRep, MARGIN_X + colW + 8, sigTop - 46, 8.4, 'F1', BODY_TEXT);
  drawText(cur.page.ops, `Designation: ${data.lcwAcceptance.designation || '______________________'}`, MARGIN_X + colW + 8, sigTop - 64, 8.4, 'F2', INK_TEXT);
  if (sigImg) {
    const alias = `/Im${++imgCounter}`;
    cur.page.images.push({ alias, img: sigImg });
    cur.page.ops.push(`q 72 0 0 22 ${MARGIN_X + colW + 78} ${sigTop - 88} cm ${alias} Do Q`);
  }
  drawText(cur.page.ops, `Signature: ${data.lcwAcceptance.signatureLabel || '______________________'}`, MARGIN_X + colW + 8, sigTop - 82, 8.4, 'F2', INK_TEXT);
  if (sealImg) {
    const alias = `/Im${++imgCounter}`;
    cur.page.images.push({ alias, img: sealImg });
    cur.page.ops.push(`q 34 0 0 34 ${MARGIN_X + CONTENT_W - 44} ${sigTop - 112} cm ${alias} Do Q`);
  }
  drawText(cur.page.ops, `Company Seal: ${data.lcwAcceptance.companySealLabel || '______________________'}`, MARGIN_X + colW + 8, sigTop - 100, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Date: ${data.lcwAcceptance.date || '______________________'}`, MARGIN_X + colW + 8, sigTop - 118, 8.4, 'F2', INK_TEXT);
  cur.y -= sigGridH + 10;

  // WITNESSES
  const witH = 74;
  ensureSpace(witH + 10);
  const witTop = cur.y;
  cur.page.ops.push(
    `${ICE_FILL} ${MARGIN_X} ${witTop - 18} ${CONTENT_W} 18 re f`,
    `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${witTop - witH} ${CONTENT_W} ${witH} re S`,
    `${MARGIN_X + colW} ${witTop} m ${MARGIN_X + colW} ${witTop - witH} l S`,
  );
  drawText(cur.page.ops, 'WITNESS 1', MARGIN_X + 8, witTop - 12.5, 8.5, 'F2', NAVY_FILL);
  drawText(cur.page.ops, 'WITNESS 2', MARGIN_X + colW + 8, witTop - 12.5, 8.5, 'F2', NAVY_FILL);
  drawText(cur.page.ops, `Name: ${data.witness1.name || '______________________'}`, MARGIN_X + 8, witTop - 32, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Address: ${data.witness1.address || '______________________'}`, MARGIN_X + 8, witTop - 48, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Signature: ${data.witness1.signatureLabel || '______________________'}`, MARGIN_X + 8, witTop - 64, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Name: ${data.witness2.name || '______________________'}`, MARGIN_X + colW + 8, witTop - 32, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Address: ${data.witness2.address || '______________________'}`, MARGIN_X + colW + 8, witTop - 48, 8.4, 'F2', INK_TEXT);
  drawText(cur.page.ops, `Signature: ${data.witness2.signatureLabel || '______________________'}`, MARGIN_X + colW + 8, witTop - 64, 8.4, 'F2', INK_TEXT);
  cur.y -= witH + 12;

  // =========================================================================
  // PART II - CONTRACT ANNEXURES (A THROUGH J)
  // =========================================================================
  drawPartBanner('PART II - CONTRACT ANNEXURES');

  // ANNEXURE A
  drawClauseHeading('ANNEXURE A - TECHNICAL SPECIFICATION SHEET');
  drawTable(
    [
      { label: 'Field', width: 205 },
      { label: 'Project Value', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Lift Category', data.annexureA.liftCategory], boldCells: [0] },
      { cells: ['Capacity', data.annexureA.capacity], boldCells: [0] },
      { cells: ['Rated Speed', data.annexureA.ratedSpeed], boldCells: [0] },
      { cells: ['Floors', data.annexureA.floors], boldCells: [0] },
      { cells: ['Stops', data.annexureA.stops], boldCells: [0] },
      { cells: ['Entrances', data.annexureA.entrances], boldCells: [0] },
      { cells: ['Travel Height', data.annexureA.travelHeightMm], boldCells: [0] },
      { cells: ['Shaft Width', data.annexureA.shaftWidthMm], boldCells: [0] },
      { cells: ['Shaft Depth', data.annexureA.shaftDepthMm], boldCells: [0] },
      { cells: ['Pit Depth', data.annexureA.pitDepthMm], boldCells: [0] },
      { cells: ['Headroom', data.annexureA.headroomMm], boldCells: [0] },
      { cells: ['Cabin Width', data.annexureA.cabinWidthMm], boldCells: [0] },
      { cells: ['Cabin Depth', data.annexureA.cabinDepthMm], boldCells: [0] },
      { cells: ['Cabin Height', data.annexureA.cabinHeightMm], boldCells: [0] },
      { cells: ['Machine Room', data.annexureA.machineRoom], boldCells: [0] },
      { cells: ['Drive System', data.annexureA.driveSystem], boldCells: [0] },
      { cells: ['Power Supply', data.annexureA.powerSupply], boldCells: [0] },
      { cells: ['Door Operation', data.annexureA.doorOperation], boldCells: [0] },
      { cells: ['Door Dimensions', data.annexureA.doorDimensions], boldCells: [0] },
      { cells: ['Cabin Finish', data.annexureA.cabinFinish], boldCells: [0] },
    ],
  );
  drawTwoSignBox(
    'Technical Approval:',
    `Customer Signature: ${data.annexureA.customerSignature || '__________________'}   LCW Representative: ${data.annexureA.lcwRepresentative || '__________________'}`,
    '',
    `Date: ${data.annexureA.approvalDate || '____________'}`,
  );

  // ANNEXURE B
  drawClauseHeading('ANNEXURE B - APPROVED LAYOUT DRAWINGS');
  drawTable(
    [
      { label: 'Drawing Control', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Drawing Number', data.annexureB.drawingNumber], boldCells: [0] },
      { cells: ['Drawing Revision', data.annexureB.drawingRevision], boldCells: [0] },
      { cells: ['Drawing Date', data.annexureB.drawingDate], boldCells: [0] },
    ],
  );
  drawParagraph('Attachments:', 9, INK_TEXT, 3);
  drawBullets(data.annexureB.attachments);
  drawParagraph('Customer approval of drawings is mandatory before final manufacturing or material procurement where applicable.');

  // ANNEXURE C
  drawClauseHeading('ANNEXURE C - MATERIAL AND BRAND DECLARATION');
  drawTable(
    [
      { label: 'Sl.', width: 32 },
      { label: 'Equipment', width: 120 },
      { label: 'Brand', width: 120 },
      { label: 'Model', width: 110 },
      { label: 'Specification', width: CONTENT_W - 382 },
    ],
    data.annexureC.map((row) => ({
      cells: [String(row.sl), row.equipment, row.brand, row.model, row.specification],
      boldCells: [1],
    })),
    { fontSize: 8.1, padY: 4 },
  );
  drawParagraph('Final approved brands and models shall be binding for the agreed scope, subject to documented change approval.');

  // ANNEXURE D
  drawClauseHeading('ANNEXURE D - PAYMENT SCHEDULE');
  drawTable(
    [
      { label: 'Payment Stage', width: 165 },
      { label: 'Amount', width: 120 },
      { label: 'Due Date', width: 118 },
      { label: 'Status', width: CONTENT_W - 403 },
    ],
    [
      ...data.annexureD.rows.map((r) => ({
        cells: [r.stage, r.amount ? formatAmountText(r.amount) : 'Rs. [        ]', r.dueDate, r.status],
      })),
      {
        cells: ['Total', data.annexureD.totalAmount ? formatAmountText(data.annexureD.totalAmount) : 'Rs. [        ]', '', ''],
        highlight: true,
        boldCells: [0, 1],
      },
    ],
  );
  drawParagraph(
    `Receipt Number: ${data.annexureD.receiptNumber}   |   Outstanding Balance: ${formatAmountText(data.annexureD.outstandingBalance, '[Amount]')}`,
    8.8,
    INK_TEXT,
    8,
  );

  // ANNEXURE E
  drawClauseHeading('ANNEXURE E - CUSTOMER SITE READINESS CHECKLIST');
  drawTable(
    [
      { label: 'Site Requirement', width: 225 },
      { label: 'Responsibility', width: 140 },
      { label: 'Status', width: CONTENT_W - 365 },
    ],
    data.annexureE.items.map((it) => ({
      cells: [it.requirement, it.responsibility, it.status],
    })),
  );
  drawTwoSignBox(
    `Site Inspection Date: ${data.annexureE.siteInspectionDate}   |   Site Approved by LCW: ${data.annexureE.siteApprovedByLcw}`,
    `Customer Acknowledgement: ${data.annexureE.customerAcknowledgement || '________________________'}`,
    '',
    '',
  );

  // ANNEXURE F
  drawClauseHeading('ANNEXURE F - ADDITIONAL WORK / VARIATION ORDER');
  drawTable(
    [
      { label: 'Reference Field', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Variation Order Number', data.annexureF.variationOrderNumber], boldCells: [0] },
      { cells: ['Original Agreement Number', data.annexureF.originalAgreementNumber], boldCells: [0] },
      { cells: ['Project Name', data.annexureF.projectName], boldCells: [0] },
    ],
  );
  drawTable(
    [
      { label: 'Item', width: 105 },
      { label: 'Original Scope', width: 150 },
      { label: 'Revised Scope', width: 150 },
      { label: 'Additional Cost', width: CONTENT_W - 405 },
    ],
    data.annexureF.items.map((it) => ({
      cells: [it.item, it.originalScope, it.revisedScope, it.additionalCost ? formatAmountText(it.additionalCost) : 'Rs. [        ]'],
    })),
  );
  drawTable(
    [
      { label: 'Financial & Schedule Summary', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Original Contract Amount', formatAmountText(data.annexureF.originalContractAmount, '[Amount]')], boldCells: [0] },
      { cells: ['Additional Amount', formatAmountText(data.annexureF.additionalAmount, '[Amount]')], boldCells: [0] },
      { cells: ['Revised Contract Amount', formatAmountText(data.annexureF.revisedContractAmount, '[Amount]')], highlight: true, boldCells: [0, 1] },
      { cells: ['Schedule Impact', data.annexureF.scheduleImpact], boldCells: [0] },
    ],
  );
  drawTwoSignBox(
    `Customer Approval: ${data.annexureF.customerApproval || '____________________'}`,
    '',
    `LCW Approval: ${data.annexureF.lcwApproval || '____________________'}`,
    '',
  );

  // ANNEXURE G
  drawClauseHeading('ANNEXURE G - PROJECT-SPECIFIC WARRANTY CERTIFICATE');
  drawTable(
    [
      { label: 'Certificate Details', width: 205 },
      { label: 'Information', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Warranty Certificate Number', data.annexureG.warrantyCertificateNumber], boldCells: [0] },
      { cells: ['Customer Name', data.annexureG.customerName], boldCells: [0] },
      { cells: ['Project', data.annexureG.project], boldCells: [0] },
      { cells: ['Lift Category', data.annexureG.liftCategory], boldCells: [0] },
      { cells: ['Equipment Serial Number', data.annexureG.equipmentSerialNumber], boldCells: [0] },
      { cells: ['Warranty Start Date', data.annexureG.warrantyStartDate], boldCells: [0] },
      { cells: ['Warranty Expiry Date', data.annexureG.warrantyExpiryDate], boldCells: [0] },
    ],
  );
  drawParagraph('WARRANTY COVERAGE', 9, NAVY_FILL, 3);
  drawTable(
    [
      { label: 'Equipment', width: 175 },
      { label: 'Warranty Duration', width: 140 },
      { label: 'Coverage', width: CONTENT_W - 315 },
    ],
    data.annexureG.coverageRows.map((row) => ({
      cells: [row.equipment, row.warrantyDuration, row.coverage],
      boldCells: [0],
    })),
  );
  drawParagraph("All coverage shall follow the applicable manufacturer warranty and LCW's signed project warranty terms.");
  drawTwoSignBox(
    `Customer Signature: ${data.annexureG.customerSignature || '____________________'}`,
    '',
    `LCW Signature: ${data.annexureG.lcwSignature || '____________________'}`,
    '',
  );

  // ANNEXURE H
  drawClauseHeading('ANNEXURE H - INSTALLATION, TESTING AND COMMISSIONING REPORT');
  drawTable(
    [
      { label: 'Project & Schedule Details', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Project Name', data.annexureH.projectName], boldCells: [0] },
      { cells: ['Installation Start Date', data.annexureH.installationStartDate], boldCells: [0] },
      { cells: ['Installation Completion Date', data.annexureH.installationCompletionDate], boldCells: [0] },
      { cells: ['Testing Date', data.annexureH.testingDate], boldCells: [0] },
    ],
  );
  drawTable(
    [
      { label: 'Inspection Item', width: 200 },
      { label: 'Result', width: 110 },
      { label: 'Remarks', width: CONTENT_W - 310 },
    ],
    data.annexureH.inspectionItems.map((it) => ({
      cells: [it.item, it.result, it.remarks],
    })),
  );
  drawTwoSignBox(
    `Final Commissioning Status: ${data.annexureH.finalCommissioningStatus}`,
    `Authorized Technical Representative: ${data.annexureH.authorizedTechnicalRepresentative || '____________________'}`,
    '',
    `Date: ${data.annexureH.reportDate || '____________'}`,
  );

  // ANNEXURE I
  drawClauseHeading('ANNEXURE I - CUSTOMER HANDOVER AND ACCEPTANCE CERTIFICATE');
  drawTable(
    [
      { label: 'Handover Summary', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['Project Name', data.annexureI.projectName], boldCells: [0] },
      { cells: ['Agreement Number', data.annexureI.agreementNumber], boldCells: [0] },
      { cells: ['Elevator Category', data.annexureI.elevatorCategory], boldCells: [0] },
      { cells: ['Installation Status', data.annexureI.installationStatus], boldCells: [0] },
      { cells: ['Testing Status', data.annexureI.testingStatus], boldCells: [0] },
    ],
  );
  drawParagraph('Documents handed over:', 9, INK_TEXT, 3);
  drawBullets(data.annexureI.documentsHandedOver);
  drawParagraph('Outstanding items, if any:', 9, INK_TEXT, 2);
  drawParagraph(data.annexureI.outstandingItems, 8.7, BODY_TEXT, 4);
  drawParagraph('Customer confirms receipt of the above documents and acceptance of the handover subject to the recorded outstanding items.');
  drawTwoSignBox(
    `Customer Signature: ${data.annexureI.customerSignature || '________________'}`,
    `Date: ${data.annexureI.handoverDate || '____________'}`,
    `LCW Representative Signature: ${data.annexureI.lcwRepresentativeSignature || '________________'}`,
    '',
  );

  // ANNEXURE J
  drawClauseHeading('ANNEXURE J - AMC AND MAINTENANCE AGREEMENT');
  drawTable(
    [
      { label: 'AMC Field', width: 205 },
      { label: 'Details', width: CONTENT_W - 205 },
    ],
    [
      { cells: ['AMC Number', data.annexureJ.amcNumber], boldCells: [0] },
      { cells: ['Customer', data.annexureJ.customer], boldCells: [0] },
      { cells: ['Project', data.annexureJ.project], boldCells: [0] },
      { cells: ['AMC Type', data.annexureJ.amcType], boldCells: [0] },
      { cells: ['AMC Start Date', data.annexureJ.amcStartDate], boldCells: [0] },
      { cells: ['AMC End Date', data.annexureJ.amcEndDate], boldCells: [0] },
      { cells: ['AMC Amount', formatAmountText(data.annexureJ.amcAmount, '[Amount]')], boldCells: [0] },
      { cells: ['Service Frequency', data.annexureJ.serviceFrequency], boldCells: [0] },
      { cells: ['Emergency Contact', data.annexureJ.emergencyContact], boldCells: [0] },
    ],
  );
  drawParagraph('Service coverage and exclusions:', 9, INK_TEXT, 2);
  drawParagraph(data.annexureJ.serviceCoverageAndExclusions, 8.7, BODY_TEXT, 4);
  drawTwoSignBox(
    `Customer Signature: ${data.annexureJ.customerSignature || '____________________'}`,
    '',
    `LCW Signature: ${data.annexureJ.lcwSignature || '____________________'}`,
    '',
  );

  // END OF WORKS CONTRACT AGREEMENT CLOSING BANNER
  const endBoxH = 74;
  ensureSpace(endBoxH + 12);
  const endTop = cur.y;
  cur.page.ops.push(
    `1.4 w ${NAVY_STROKE} ${MARGIN_X} ${endTop} m ${PAGE_W - MARGIN_X} ${endTop} l S`,
    `1.4 w ${NAVY_STROKE} ${MARGIN_X} ${endTop - endBoxH} m ${PAGE_W - MARGIN_X} ${endTop - endBoxH} l S`,
  );
  drawCenterText(cur.page.ops, 'END OF WORKS CONTRACT AGREEMENT', PAGE_W / 2, endTop - 16, 10, 'F2', NAVY_FILL);
  drawCenterText(cur.page.ops, companyName, PAGE_W / 2, endTop - 29, 9.2, 'F2', NAVY_FILL);
  drawCenterText(
    cur.page.ops,
    'Elevator Solutions  |  Supply  |  Installation  |  Modernization  |  Maintenance',
    PAGE_W / 2,
    endTop - 42,
    8.2,
    'F1',
    BODY_TEXT,
  );
  drawCenterText(
    cur.page.ops,
    `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`,
    PAGE_W / 2,
    endTop - 54,
    8.2,
    'F1',
    BODY_TEXT,
  );
  drawCenterText(
    cur.page.ops,
    'All project-specific values must be completed and approved before execution.',
    PAGE_W / 2,
    endTop - 67,
    7.8,
    'F1',
    MUTED_TEXT,
  );

  // RUNNING FOOTER ON EVERY PAGE (matching reference Page X of Y)
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.ops.push(
      `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${FOOTER_Y} m ${PAGE_W - MARGIN_X} ${FOOTER_Y} l S`,
    );
    drawText(
      p.ops,
      `${companyName} - Elevator Works Contract Agreement (${data.documentControl.agreementNumber})`,
      MARGIN_X,
      FOOTER_Y - 14,
      7.6,
      'F1',
      MUTED_TEXT,
    );
    drawRightText(
      p.ops,
      `Page ${idx + 1} of ${totalPages}`,
      PAGE_W - MARGIN_X,
      FOOTER_Y - 14,
      7.6,
      'F2',
      MUTED_TEXT,
    );
  });

  return assemblePdfDocument(pages, PAGE_W, PAGE_H);
}
