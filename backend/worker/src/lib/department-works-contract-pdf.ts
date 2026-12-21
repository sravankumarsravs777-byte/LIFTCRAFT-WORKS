import {
  amountInWordsInr,
  BusinessDivision,
  createDefaultCctvWorksContractData,
  createDefaultElectricalWorksContractData,
  LCW_BRAND,
  LCW_CCTV_CUSTOMER_RESP,
  LCW_CCTV_DELIVERY_ITEMS,
  LCW_CCTV_EXCLUSIONS,
  LCW_CCTV_LCW_RESP,
  LCW_CCTV_PRIVACY_ITEMS,
  LCW_CCTV_TESTING_ITEMS,
  LCW_ELEC_CUSTOMER_RESP,
  LCW_ELEC_EXCLUSIONS,
  LCW_ELEC_LCW_RESP,
  LCW_ELEC_MATERIALS_LIST,
  LCW_ELEC_SAFETY_COMPLIANCE,
  LCW_ELEC_TESTING_ITEMS,
  mergeCctvWorksContractData,
  mergeElectricalWorksContractData,
  type CctvWorksContractData,
  type ElectricalWorksContractData,
} from '@lcw/shared';
import {
  assemblePdfDocument,
  escapePdfText,
  type PdfPageAssemblyPlan,
  prepareImageXObject,
  wrapLine,
} from './pdf';

export interface WorkerDeptWorksContractInput {
  division: BusinessDivision;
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
  contractData?: Record<string, unknown>;
  signatureBytes?: Uint8Array;
  sealBytes?: Uint8Array;
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_CONTENT_Y = PAGE_H - 36;
const FOOTER_Y = 44;
const MIN_Y = FOOTER_Y + 18;

const NAVY_FILL = '0.043 0.145 0.271 rg';
const NAVY_STROKE = '0.043 0.145 0.271 RG';
const BLUE_FILL = '0.082 0.349 0.620 rg';
const ICE_FILL = '0.914 0.945 0.976 rg';
const SOFT_FILL = '0.969 0.980 0.992 rg';
const BORDER_STROKE = '0.796 0.847 0.902 RG';
const INK_TEXT = '0.086 0.125 0.196 rg';
const BODY_TEXT = '0.176 0.224 0.298 rg';
const MUTED_TEXT = '0.400 0.451 0.525 rg';
const WHITE_FILL = '1 1 1 rg';
const WATERMARK_FILL = '0.925 0.949 0.973 rg';

function cleanAscii(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00B2/g, '2')
    .replace(/\u00A0/g, ' ');
}

function formatAmt(val: number | string | undefined, fallback = '[Amount]'): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return `Rs. ${val.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (typeof val === 'string' && val.trim()) {
    const c = cleanAscii(val).trim();
    return c.startsWith('Rs.') ? c : `Rs. ${c}`;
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
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfText(cleanAscii(text))}) Tj ET`,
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
  ops.push(`BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`);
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
  ops.push(`BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`);
}

function wrapClean(text: string, maxChars: number): string[] {
  return wrapLine(cleanAscii(text), maxChars);
}

interface ColSpec {
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export async function buildDepartmentWorksContractPdfBytes(
  input: WorkerDeptWorksContractInput,
): Promise<Uint8Array> {
  const isCctv = input.division === BusinessDivision.CCTV_SECURITY;
  const [sigImg, sealImg] = await Promise.all([
    prepareImageXObject(input.signatureBytes),
    prepareImageXObject(input.sealBytes),
  ]);

  const companyName = input.company?.companyName || 'LIFTCRAFTWORKS (LCW)';
  const companyOffice =
    input.company?.companyAddress && input.company.companyAddress !== 'Hyderabad, Telangana, India'
      ? input.company.companyAddress
      : LCW_BRAND.CONTACT.OFFICE_ADDRESS;
  const companyPhone = input.company?.phone || LCW_BRAND.CONTACT.MOBILE_DISPLAY;
  const companyEmail = input.company?.email || LCW_BRAND.CONTACT.EMAIL;
  const companyWebsite = input.company?.website || LCW_BRAND.DOMAINS.WEBSITE;
  const statusText = String(input.status || 'DRAFT').toUpperCase();
  const watermarkText =
    statusText === 'CANCELLED' ? 'CANCELLED' : statusText === 'DRAFT' ? 'LIFTCRAFTWORKS DRAFT' : '';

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
    if (cur.y - needed < MIN_Y) cur = createPage();
  };

  const drawClauseHeading = (title: string) => {
    ensureSpace(32);
    const h = 16;
    cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - h} 3 ${h} re f`);
    drawText(cur.page.ops, title, MARGIN_X + 9, cur.y - 12, 10.2, 'F2', NAVY_FILL);
    cur.y -= h + 6;
  };

  const drawBanner = (title: string) => {
    ensureSpace(34);
    const h = 22;
    cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - h} ${CONTENT_W} ${h} re f`);
    drawText(cur.page.ops, title, MARGIN_X + 10, cur.y - 15, 11, 'F2', WHITE_FILL);
    cur.y -= h + 8;
  };

  const drawPara = (text: string, size = 8.8, color = BODY_TEXT, spaceAfter = 5) => {
    for (const line of wrapClean(text, 94)) {
      ensureSpace(14);
      drawText(cur.page.ops, line, MARGIN_X, cur.y - 9, size, 'F1', color);
      cur.y -= 12;
    }
    cur.y -= spaceAfter;
  };

  const drawList = (items: readonly string[], numbered = false, spaceAfter = 6) => {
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
    cols: ColSpec[],
    rows: Array<{ cells: string[]; highlight?: boolean; boldCells?: number[] }>,
  ) => {
    const fontSize = 8.4;
    const padY = 4.5;
    const headerH = 19;

    const drawHeader = () => {
      ensureSpace(headerH + 18);
      cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - headerH} ${CONTENT_W} ${headerH} re f`);
      let cx = MARGIN_X;
      for (const col of cols) {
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

    rows.forEach((row, rIdx) => {
      const wrappedCols = cols.map((col, cIdx) => {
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
      for (let i = 0; i < cols.length - 1; i += 1) {
        vx += cols[i].width;
        cur.page.ops.push(`${vx} ${cur.y} m ${vx} ${cur.y - rowH} l S`);
      }
      let cx = MARGIN_X;
      cols.forEach((col, cIdx) => {
        const isBold = Boolean(row.highlight) || Boolean(row.boldCells?.includes(cIdx));
        const font: 'F1' | 'F2' = isBold ? 'F2' : 'F1';
        let ty = cur.y - padY - 7.5;
        for (const ln of wrappedCols[cIdx]) {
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
    });
    cur.y -= 8;
  };

  const drawSignatureGrid = (
    leftTitle: string,
    leftRows: string[],
    rightTitle: string,
    rightRows: string[],
  ) => {
    const sigH = 128;
    ensureSpace(sigH + 10);
    const top = cur.y;
    const half = CONTENT_W / 2;
    cur.page.ops.push(
      `${ICE_FILL} ${MARGIN_X} ${top - 20} ${CONTENT_W} 20 re f`,
      `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${top - sigH} ${CONTENT_W} ${sigH} re S`,
      `${MARGIN_X + half} ${top} m ${MARGIN_X + half} ${top - sigH} l S`,
    );
    drawText(cur.page.ops, leftTitle, MARGIN_X + 8, top - 13.5, 8.6, 'F2', NAVY_FILL);
    drawText(cur.page.ops, rightTitle, MARGIN_X + half + 8, top - 13.5, 8.6, 'F2', NAVY_FILL);
    leftRows.forEach((r, idx) => {
      drawText(cur.page.ops, r, MARGIN_X + 8, top - 34 - idx * 20, 8.4, 'F2', INK_TEXT);
    });
    rightRows.forEach((r, idx) => {
      drawText(cur.page.ops, r, MARGIN_X + half + 8, top - 34 - idx * 20, 8.4, 'F2', INK_TEXT);
    });
    if (sigImg) {
      const alias = `/Im${++imgCounter}`;
      cur.page.images.push({ alias, img: sigImg });
      cur.page.ops.push(`q 72 0 0 22 ${MARGIN_X + half + 86} ${top - 82} cm ${alias} Do Q`);
    }
    if (sealImg) {
      const alias = `/Im${++imgCounter}`;
      cur.page.images.push({ alias, img: sealImg });
      cur.page.ops.push(`q 34 0 0 34 ${MARGIN_X + CONTENT_W - 44} ${top - 108} cm ${alias} Do Q`);
    }
    cur.y -= sigH + 10;
  };

  const drawEndBanner = () => {
    const h = 44;
    ensureSpace(h + 10);
    const top = cur.y;
    cur.page.ops.push(
      `1.4 w ${NAVY_STROKE} ${MARGIN_X} ${top} m ${PAGE_W - MARGIN_X} ${top} l S`,
      `1.4 w ${NAVY_STROKE} ${MARGIN_X} ${top - h} m ${PAGE_W - MARGIN_X} ${top - h} l S`,
    );
    drawCenterText(cur.page.ops, 'END OF AGREEMENT - LIFTCRAFTWORKS', PAGE_W / 2, top - 17, 9.6, 'F2', NAVY_FILL);
    drawCenterText(
      cur.page.ops,
      `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`,
      PAGE_W / 2,
      top - 33,
      8.2,
      'F1',
      BODY_TEXT,
    );
    cur.y -= h + 8;
  };

  const deptLabel = isCctv ? 'CCTV & Security Systems' : 'Electrical Services';
  const docTitle = isCctv
    ? 'CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT'
    : 'ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT';

  if (isCctv) {
    const data: CctvWorksContractData = mergeCctvWorksContractData(
      createDefaultCctvWorksContractData(),
      (input.contractData || {}) as Partial<CctvWorksContractData>,
    );
    if (!data.agreementCode || data.agreementCode === 'LCW/CCTV/WCA/2026/0001') {
      data.agreementCode = input.documentNumber || data.agreementCode;
    }
    if (input.customer?.name && data.customerDetails.customerName === '[Name]') data.customerDetails.customerName = input.customer.name;
    if (input.customer?.companyName && data.customerDetails.companyOrganization === '[Name]') data.customerDetails.companyOrganization = input.customer.companyName;
    if ((input.customer?.billingAddress || input.customer?.siteAddress) && data.customerDetails.projectAddress === '[Address]') {
      data.customerDetails.projectAddress = input.customer.siteAddress || input.customer.billingAddress || '[Address]';
    }
    if (input.customer?.phone && data.customerDetails.mobile === '[Number]') data.customerDetails.mobile = input.customer.phone;
    if (input.customer?.email && data.customerDetails.email === '[Email]') data.customerDetails.email = input.customer.email;
    if (input.customer?.gstin && data.customerDetails.gstin === '[If Applicable]') data.customerDetails.gstin = input.customer.gstin;
    if (input.project?.projectName && data.projectDetails.projectName === '[Name]') data.projectDetails.projectName = input.project.projectName;
    if (input.project?.projectLocation && data.projectDetails.projectLocation === '[Address]') data.projectDetails.projectLocation = input.project.projectLocation;
    if (input.pricing && (input.pricing.grandTotal || 0) > 0 && data.contractValue.totalContractValue === 0) {
      data.contractValue.basicAmount = Number(input.pricing.subtotal || 0);
      data.contractValue.discount = Number(input.pricing.discountAmount || 0);
      data.contractValue.gst = Number(input.pricing.gstAmount || 0);
      data.contractValue.additionalCharges = Number(input.pricing.otherCharges || 0);
      data.contractValue.totalContractValue = Number(input.pricing.grandTotal || 0);
      data.contractValue.amountInWords = amountInWordsInr(data.contractValue.totalContractValue);
    }

    // Header
    drawText(cur.page.ops, companyName, MARGIN_X, cur.y - 14, 17, 'F2', NAVY_FILL);
    drawText(cur.page.ops, docTitle, MARGIN_X, cur.y - 32, 11.5, 'F2', BLUE_FILL);
    drawText(cur.page.ops, `Department: ${deptLabel}  |  Agreement Code: ${data.agreementCode}`, MARGIN_X, cur.y - 47, 8.2, 'F2', INK_TEXT);
    drawText(cur.page.ops, `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, cur.y - 59, 8.1, 'F1', BODY_TEXT);
    drawText(cur.page.ops, `Office: ${companyOffice}`, MARGIN_X, cur.y - 71, 8.1, 'F1', BODY_TEXT);
    cur.page.ops.push(`1.5 w ${NAVY_STROKE} ${MARGIN_X} ${cur.y - 79} m ${PAGE_W - MARGIN_X} ${cur.y - 79} l S`);
    cur.y -= 90;

    drawClauseHeading('1. CUSTOMER DETAILS');
    drawTable([{ label: 'Field', width: 195 }, { label: 'Details', width: CONTENT_W - 195 }], [
      { cells: ['Customer Name', data.customerDetails.customerName], boldCells: [0] },
      { cells: ['Company / Organization', data.customerDetails.companyOrganization], boldCells: [0] },
      { cells: ['Project Address', data.customerDetails.projectAddress], boldCells: [0] },
      { cells: ['Mobile', data.customerDetails.mobile], boldCells: [0] },
      { cells: ['Email', data.customerDetails.email], boldCells: [0] },
      { cells: ['GSTIN', data.customerDetails.gstin], boldCells: [0] },
    ]);

    drawClauseHeading('2. PROJECT DETAILS');
    drawTable([{ label: 'Field', width: 195 }, { label: 'Details', width: CONTENT_W - 195 }], [
      { cells: ['Project Name', data.projectDetails.projectName], boldCells: [0] },
      { cells: ['Project Type', data.projectDetails.projectType], boldCells: [0] },
      { cells: ['System Type', data.projectDetails.systemType], boldCells: [0] },
      { cells: ['Total Camera Quantity', data.projectDetails.totalCameraQuantity], boldCells: [0] },
      { cells: ['Project Location', data.projectDetails.projectLocation], boldCells: [0] },
    ]);

    drawClauseHeading('3. SCOPE OF WORK');
    drawPara('LCW agrees to supply and install the CCTV and security equipment included in the approved quotation. The agreed work may include:');
    drawList(data.scopeOfWork, true);

    drawClauseHeading('4. TECHNICAL SPECIFICATIONS');
    drawTable([{ label: 'Description', width: 195 }, { label: 'Project Specification', width: CONTENT_W - 195 }], [
      { cells: ['Camera Technology', data.technicalSpecs.cameraTechnology], boldCells: [0] },
      { cells: ['Camera Quantity', data.technicalSpecs.cameraQuantity], boldCells: [0] },
      { cells: ['Camera Resolution', data.technicalSpecs.cameraResolution], boldCells: [0] },
      { cells: ['Camera Type', data.technicalSpecs.cameraType], boldCells: [0] },
      { cells: ['Camera Brand', data.technicalSpecs.cameraBrand], boldCells: [0] },
      { cells: ['Camera Model', data.technicalSpecs.cameraModel], boldCells: [0] },
      { cells: ['DVR / NVR', data.technicalSpecs.dvrNvr], boldCells: [0] },
      { cells: ['Recording Channels', data.technicalSpecs.recordingChannels], boldCells: [0] },
      { cells: ['Hard Disk', data.technicalSpecs.hardDisk], boldCells: [0] },
      { cells: ['PoE Switch', data.technicalSpecs.poeSwitch], boldCells: [0] },
      { cells: ['Network Cable', data.technicalSpecs.networkCable], boldCells: [0] },
      { cells: ['Power Supply', data.technicalSpecs.powerSupply], boldCells: [0] },
      { cells: ['Installation Location', data.technicalSpecs.installationLocation], boldCells: [0] },
      { cells: ['Remote Viewing', data.technicalSpecs.remoteViewing], boldCells: [0] },
      { cells: ['Retention Requirement', data.technicalSpecs.retentionRequirement], boldCells: [0] },
    ]);
    drawPara('Final specifications shall be as per the approved quotation and material schedule.');

    drawClauseHeading('5. CONTRACT VALUE AND TAXES');
    drawTable([{ label: 'Particulars', width: 205 }, { label: 'Amount (INR)', width: CONTENT_W - 205, align: 'right' }], [
      { cells: ['Basic Amount', formatAmt(data.contractValue.basicAmount)], boldCells: [0] },
      { cells: ['Discount', formatAmt(data.contractValue.discount)], boldCells: [0] },
      { cells: ['GST', formatAmt(data.contractValue.gst)], boldCells: [0] },
      { cells: ['Additional Charges', formatAmt(data.contractValue.additionalCharges)], boldCells: [0] },
      { cells: ['Total Contract Value', formatAmt(data.contractValue.totalContractValue)], highlight: true, boldCells: [0, 1] },
      { cells: ['Amount in Words', data.contractValue.amountInWords || '[Amount in Words]'], boldCells: [0] },
    ]);

    drawClauseHeading('6. PAYMENT TERMS');
    drawPara('The payment milestones shall be specified in the approved quotation. Illustrative structure:');
    drawList([
      `Advance at order confirmation: ${data.paymentTerms.advancePercent}`,
      `Before material dispatch: ${data.paymentTerms.dispatchPercent}`,
      `Installation completion and handover: ${data.paymentTerms.handoverPercent}`,
    ]);
    drawPara('Actual percentages and payment dates shall be agreed in writing.');

    drawClauseHeading('7. DELIVERY AND INSTALLATION');
    drawList(LCW_CCTV_DELIVERY_ITEMS, true);

    drawClauseHeading('8. CUSTOMER RESPONSIBILITIES');
    drawPara('The customer shall:');
    drawList(LCW_CCTV_CUSTOMER_RESP, true);

    drawClauseHeading('9. LCW RESPONSIBILITIES');
    drawPara('LCW shall:');
    drawList(LCW_CCTV_LCW_RESP, true);

    drawClauseHeading('10. DATA PRIVACY AND RECORDING');
    drawList(LCW_CCTV_PRIVACY_ITEMS, true);

    drawClauseHeading('11. WARRANTY');
    drawPara('Warranty shall be project-specific and recorded in the approved warranty schedule.');
    drawTable([{ label: 'Component', width: 205 }, { label: 'Warranty Period', width: CONTENT_W - 205 }], [
      { cells: ['CCTV Camera', data.warrantyPeriods.cctvCamera], boldCells: [0] },
      { cells: ['DVR / NVR', data.warrantyPeriods.dvrNvr], boldCells: [0] },
      { cells: ['Hard Disk', data.warrantyPeriods.hardDisk], boldCells: [0] },
      { cells: ['PoE Switch', data.warrantyPeriods.poeSwitch], boldCells: [0] },
      { cells: ['Power Supply', data.warrantyPeriods.powerSupply], boldCells: [0] },
      { cells: ['Installation Workmanship', data.warrantyPeriods.installationWorkmanship], boldCells: [0] },
    ]);
    drawPara('Manufacturer warranty conditions shall apply to equipment where relevant. Damage caused by physical impact, water ingress, electrical surges, misuse, unauthorized modifications or other agreed exclusions shall not be covered unless specifically included.');

    drawClauseHeading('12. EXCLUSIONS');
    drawPara('Unless included in the quotation:');
    drawList(LCW_CCTV_EXCLUSIONS);

    drawClauseHeading('13. ADDITIONAL WORK');
    drawPara('Any additional camera, cable, storage, switch, monitor or equipment shall require a written variation quotation and customer approval.');

    drawClauseHeading('14. TESTING AND HANDOVER');
    drawPara('The system shall be checked for:');
    drawList(LCW_CCTV_TESTING_ITEMS);
    drawPara('The customer shall receive a handover demonstration and relevant documentation.');

    drawClauseHeading('15. MAINTENANCE AND AMC');
    drawPara('AMC shall be provided under a separate agreement, including service frequency, response time, covered equipment, exclusions and charges.');

    drawClauseHeading('16. CANCELLATION AND TERMINATION');
    drawPara('Cancellation, completed work valuation, procured materials and applicable refunds shall be handled according to the mutually accepted cancellation terms and applicable law.');

    drawClauseHeading('17. DISPUTES AND JURISDICTION');
    drawPara(`Disputes shall first be addressed through mutual discussion. If unresolved, remedies shall be pursued according to applicable Indian law. Agreed jurisdiction: ${data.jurisdictionLocation}, subject to applicable law.`);

    drawClauseHeading('18. FINAL ACCEPTANCE');
    drawPara('Both parties confirm acceptance of the agreed scope, specifications, commercial conditions and responsibilities.');
    drawSignatureGrid(
      'CUSTOMER',
      [
        `Name: ${data.customerSignatory.name || '______________________'}`,
        `Signature: ${data.customerSignatory.signature || '______________________'}`,
        `Seal: ${data.customerSignatory.seal || '______________________'}`,
        `Date: ${data.customerSignatory.date || '______________________'}`,
      ],
      'FOR LIFTCRAFTWORKS',
      [
        `Authorized Representative: ${data.lcwSignatory.representative || input.company?.authorizedSignatory || '______________________'}`,
        `Signature: ${data.lcwSignatory.signature || '______________________'}`,
        `Seal: ${data.lcwSignatory.seal || '______________________'}`,
        `Date: ${data.lcwSignatory.date || '______________________'}`,
      ],
    );

    drawBanner('CCTV ANNEXURES');
    drawTable(
      [{ label: 'Annexure', width: 155 }, { label: 'Title / Description', width: CONTENT_W - 155 }],
      data.annexures.map((a) => ({ cells: [a.annexure, a.title], boldCells: [0] })),
    );
    drawEndBanner();
  } else {
    // ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT
    const data: ElectricalWorksContractData = mergeElectricalWorksContractData(
      createDefaultElectricalWorksContractData(),
      (input.contractData || {}) as Partial<ElectricalWorksContractData>,
    );
    if (!data.agreementCode || data.agreementCode === 'LCW/ELEC/WCA/2026/0001') {
      data.agreementCode = input.documentNumber || data.agreementCode;
    }
    if (input.customer?.name && data.customerDetails.customerName === '[Name]') data.customerDetails.customerName = input.customer.name;
    if (input.customer?.companyName && data.customerDetails.companyOrganization === '[Name]') data.customerDetails.companyOrganization = input.customer.companyName;
    if ((input.customer?.billingAddress || input.customer?.siteAddress) && data.customerDetails.projectAddress === '[Address]') {
      data.customerDetails.projectAddress = input.customer.siteAddress || input.customer.billingAddress || '[Address]';
    }
    if (input.customer?.phone && data.customerDetails.mobile === '[Number]') data.customerDetails.mobile = input.customer.phone;
    if (input.customer?.email && data.customerDetails.email === '[Email]') data.customerDetails.email = input.customer.email;
    if (input.customer?.gstin && data.customerDetails.gstin === '[If Applicable]') data.customerDetails.gstin = input.customer.gstin;
    if (input.project?.projectName && data.projectDetails.projectName === '[Name]') data.projectDetails.projectName = input.project.projectName;
    if (input.project?.projectLocation && data.projectDetails.projectLocation === '[Address]') data.projectDetails.projectLocation = input.project.projectLocation;
    if (input.pricing && (input.pricing.grandTotal || 0) > 0 && data.contractValue.totalContractValue === 0) {
      data.contractValue.basicAmount = Number(input.pricing.subtotal || 0);
      data.contractValue.discount = Number(input.pricing.discountAmount || 0);
      data.contractValue.gst = Number(input.pricing.gstAmount || 0);
      data.contractValue.additionalApprovedCharges = Number(input.pricing.otherCharges || 0);
      data.contractValue.totalContractValue = Number(input.pricing.grandTotal || 0);
      data.contractValue.amountInWords = amountInWordsInr(data.contractValue.totalContractValue);
    }

    drawText(cur.page.ops, companyName, MARGIN_X, cur.y - 14, 17, 'F2', NAVY_FILL);
    drawText(cur.page.ops, docTitle, MARGIN_X, cur.y - 32, 11.5, 'F2', BLUE_FILL);
    drawText(cur.page.ops, `Department: ${deptLabel}  |  Agreement Code: ${data.agreementCode}`, MARGIN_X, cur.y - 47, 8.2, 'F2', INK_TEXT);
    drawText(cur.page.ops, `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, cur.y - 59, 8.1, 'F1', BODY_TEXT);
    drawText(cur.page.ops, `Office: ${companyOffice}`, MARGIN_X, cur.y - 71, 8.1, 'F1', BODY_TEXT);
    cur.page.ops.push(`1.5 w ${NAVY_STROKE} ${MARGIN_X} ${cur.y - 79} m ${PAGE_W - MARGIN_X} ${cur.y - 79} l S`);
    cur.y -= 90;

    drawClauseHeading('1. CUSTOMER DETAILS');
    drawTable([{ label: 'Field', width: 195 }, { label: 'Details', width: CONTENT_W - 195 }], [
      { cells: ['Customer Name', data.customerDetails.customerName], boldCells: [0] },
      { cells: ['Company / Organization', data.customerDetails.companyOrganization], boldCells: [0] },
      { cells: ['Project Address', data.customerDetails.projectAddress], boldCells: [0] },
      { cells: ['Mobile', data.customerDetails.mobile], boldCells: [0] },
      { cells: ['Email', data.customerDetails.email], boldCells: [0] },
      { cells: ['GSTIN', data.customerDetails.gstin], boldCells: [0] },
    ]);

    drawClauseHeading('2. PROJECT DETAILS');
    drawTable([{ label: 'Field', width: 195 }, { label: 'Details', width: CONTENT_W - 195 }], [
      { cells: ['Project Name', data.projectDetails.projectName], boldCells: [0] },
      { cells: ['Project Type', data.projectDetails.projectType], boldCells: [0] },
      { cells: ['Work Category', data.projectDetails.workCategory], boldCells: [0] },
      { cells: ['Supply Type', data.projectDetails.supplyType], boldCells: [0] },
      { cells: ['Connected Load', data.projectDetails.connectedLoad], boldCells: [0] },
      { cells: ['Project Location', data.projectDetails.projectLocation], boldCells: [0] },
    ]);

    drawClauseHeading('3. SCOPE OF ELECTRICAL WORK');
    drawPara('LCW shall execute the electrical work included in the approved quotation and technical annexure. The scope may include:');
    drawList(data.scopeOfWork, true);

    drawClauseHeading('4. TECHNICAL SPECIFICATIONS');
    drawTable([{ label: 'Description', width: 195 }, { label: 'Project Specification', width: CONTENT_W - 195 }], [
      { cells: ['Supply Type', data.technicalSpecs.supplyType], boldCells: [0] },
      { cells: ['Supply Voltage', data.technicalSpecs.supplyVoltage], boldCells: [0] },
      { cells: ['Connected Load', data.technicalSpecs.connectedLoad], boldCells: [0] },
      { cells: ['Wiring Type', data.technicalSpecs.wiringType], boldCells: [0] },
      { cells: ['Cable Material', data.technicalSpecs.cableMaterial], boldCells: [0] },
      { cells: ['Cable Size', data.technicalSpecs.cableSize], boldCells: [0] },
      { cells: ['Conduit Type', data.technicalSpecs.conduitType], boldCells: [0] },
      { cells: ['Distribution Panel', data.technicalSpecs.distributionPanel], boldCells: [0] },
      { cells: ['MCB', data.technicalSpecs.mcb], boldCells: [0] },
      { cells: ['MCCB', data.technicalSpecs.mccb], boldCells: [0] },
      { cells: ['RCCB / RCBO', data.technicalSpecs.rccbRcbo], boldCells: [0] },
      { cells: ['Earthing System', data.technicalSpecs.earthingSystem], boldCells: [0] },
      { cells: ['Lighting', data.technicalSpecs.lighting], boldCells: [0] },
      { cells: ['Switches and Sockets', data.technicalSpecs.switchesAndSockets], boldCells: [0] },
      { cells: ['Generator Connection', data.technicalSpecs.generatorConnection], boldCells: [0] },
      { cells: ['UPS / Inverter', data.technicalSpecs.upsInverter], boldCells: [0] },
    ]);
    drawPara('Final engineering details shall be approved before execution.');

    drawClauseHeading('5. CONTRACT VALUE AND TAXES');
    drawTable([{ label: 'Particulars', width: 205 }, { label: 'Amount (INR)', width: CONTENT_W - 205, align: 'right' }], [
      { cells: ['Basic Amount', formatAmt(data.contractValue.basicAmount)], boldCells: [0] },
      { cells: ['Discount', formatAmt(data.contractValue.discount)], boldCells: [0] },
      { cells: ['GST', formatAmt(data.contractValue.gst)], boldCells: [0] },
      { cells: ['Additional Approved Charges', formatAmt(data.contractValue.additionalApprovedCharges)], boldCells: [0] },
      { cells: ['TOTAL CONTRACT VALUE', formatAmt(data.contractValue.totalContractValue)], highlight: true, boldCells: [0, 1] },
      { cells: ['Amount in Words', data.contractValue.amountInWords || '[Amount in Words]'], boldCells: [0] },
    ]);

    drawClauseHeading('6. PAYMENT TERMS');
    drawPara('Payments shall follow the approved quotation. Illustrative payment schedule:');
    drawList([
      `Advance: ${data.paymentTerms.advancePercent}`,
      `Material readiness / before dispatch: ${data.paymentTerms.dispatchPercent}`,
      `Completion and handover milestone: ${data.paymentTerms.handoverPercent}`,
    ]);
    drawPara('Actual payment percentages shall be agreed for the project.');

    drawClauseHeading('7. MATERIALS AND EQUIPMENT');
    drawPara('The equipment and materials shall be listed in Annexure C. The list may include:');
    drawList(LCW_ELEC_MATERIALS_LIST);
    drawPara('Brand, model, ratings, sizes and quantities shall be specified.');

    drawClauseHeading('8. CUSTOMER RESPONSIBILITIES');
    drawPara('The customer shall:');
    drawList(LCW_ELEC_CUSTOMER_RESP, true);

    drawClauseHeading('9. LCW RESPONSIBILITIES');
    drawPara('LCW shall:');
    drawList(LCW_ELEC_LCW_RESP, true);

    drawClauseHeading('10. SAFETY AND REGULATORY COMPLIANCE');
    drawList(LCW_ELEC_SAFETY_COMPLIANCE, true);

    drawClauseHeading('11. EXCLUSIONS');
    drawPara('Unless included in the approved quotation:');
    drawList(LCW_ELEC_EXCLUSIONS);

    drawClauseHeading('12. ADDITIONAL WORK AND VARIATIONS');
    drawPara('Additional circuits, cables, electrical panels, lighting points, power points, load increases and design modifications shall require written approval. Any additional cost and schedule changes shall be documented.');

    drawClauseHeading('13. TESTING AND COMMISSIONING');
    drawPara('Depending on the agreed project scope, testing may include:');
    drawList(LCW_ELEC_TESTING_ITEMS);
    drawPara('The results shall be recorded in the electrical testing report.');

    drawClauseHeading('14. WARRANTY');
    drawPara('Warranty shall be project-specific and recorded in Annexure G.');
    drawTable([{ label: 'Item', width: 205 }, { label: 'Warranty Period', width: CONTENT_W - 205 }], [
      { cells: ['Electrical Installation Workmanship', data.warrantyPeriods.installationWorkmanship], boldCells: [0] },
      { cells: ['Wiring Materials', data.warrantyPeriods.wiringMaterials], boldCells: [0] },
      { cells: ['Electrical Panels', data.warrantyPeriods.electricalPanels], boldCells: [0] },
      { cells: ['MCB / MCCB / RCCB', data.warrantyPeriods.mcbMccbRccb], boldCells: [0] },
      { cells: ['Lighting Equipment', data.warrantyPeriods.lightingEquipment], boldCells: [0] },
      { cells: ['Other Equipment', data.warrantyPeriods.otherEquipment], boldCells: [0] },
    ]);
    drawPara('Manufacturer terms shall apply to supplied equipment where relevant. Damage due to misuse, unauthorized modifications, external power faults, accidents or other stated exclusions shall not be covered.');

    drawClauseHeading('15. MAINTENANCE');
    drawPara('Any preventive or corrective maintenance after handover shall be governed by a separate AMC or service agreement.');

    drawClauseHeading('16. PROJECT DELAYS');
    drawPara('Delays caused by incomplete civil work, delayed approvals, unavailable materials, customer-side changes or events beyond reasonable control shall be handled through a mutually agreed revised schedule.');

    drawClauseHeading('17. LIABILITY AND INSURANCE');
    drawPara('Both parties shall comply with applicable laws and their respective contractual responsibilities. Each party shall be responsible for its own negligence or breach, subject to applicable law.');

    drawClauseHeading('18. CANCELLATION AND TERMINATION');
    drawPara('Cancellation and termination shall be governed by documented project costs, completed work, supplied materials, agreed cancellation terms and applicable law.');

    drawClauseHeading('19. DISPUTES AND JURISDICTION');
    drawPara(`Disputes shall first be resolved through mutual discussion. If unresolved, applicable legal remedies shall be pursued. Agreed jurisdiction: ${data.jurisdictionLocation}, subject to applicable law.`);

    drawClauseHeading('20. FINAL ACCEPTANCE');
    drawPara('Both parties confirm acceptance of the agreed technical specifications, project scope, price, payment schedule and contractual responsibilities.');
    drawSignatureGrid(
      'CUSTOMER ACCEPTANCE',
      [
        `Customer Name: ${data.customerSignatory.customerName || '______________________'}`,
        `Authorized Person: ${data.customerSignatory.authorizedPerson || '______________________'}`,
        `Signature: ${data.customerSignatory.signature || '______________________'}`,
        `Company Seal: ${data.customerSignatory.companySeal || '______________________'}`,
        `Date: ${data.customerSignatory.date || '______________________'}`,
      ],
      'FOR LIFTCRAFTWORKS',
      [
        `Authorized Representative: ${data.lcwSignatory.authorizedRepresentative || input.company?.authorizedSignatory || '______________________'}`,
        `Designation: ${data.lcwSignatory.designation || '______________________'}`,
        `Signature: ${data.lcwSignatory.signature || '______________________'}`,
        `Company Seal: ${data.lcwSignatory.companySeal || '______________________'}`,
        `Date: ${data.lcwSignatory.date || '______________________'}`,
      ],
    );

    drawBanner('ELECTRICAL ANNEXURES');
    drawTable(
      [{ label: 'Annexure', width: 155 }, { label: 'Title / Description', width: CONTENT_W - 155 }],
      data.annexures.map((a) => ({ cells: [a.annexure, a.title], boldCells: [0] })),
    );
    drawEndBanner();
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.ops.push(`0.5 w ${BORDER_STROKE} ${MARGIN_X} ${FOOTER_Y} m ${PAGE_W - MARGIN_X} ${FOOTER_Y} l S`);
    drawText(p.ops, `${companyName} - ${deptLabel} Works Contract Agreement`, MARGIN_X, FOOTER_Y - 14, 7.6, 'F1', MUTED_TEXT);
    drawRightText(p.ops, `Page ${idx + 1} of ${totalPages}`, PAGE_W - MARGIN_X, FOOTER_Y - 14, 7.6, 'F2', MUTED_TEXT);
  });

  return assemblePdfDocument(pages, PAGE_W, PAGE_H);
}
