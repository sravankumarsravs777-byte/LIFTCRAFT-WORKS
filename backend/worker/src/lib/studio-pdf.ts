import {
  amountInWordsInr,
  type ComputedPricingTotals,
  computeDocumentPricing,
  getCatalogEntryByType,
  GstSupplyType,
  PdfTemplateType,
  QuotationItemType,
  resolveDefaultDocumentTemplate,
  type WorksContractAgreementData,
} from '@lcw/shared';
import {
  assemblePdfDocument,
  escapePdfText,
  type PdfPageAssemblyPlan,
  prepareImageXObject,
  wrapLine,
} from './pdf';
import { buildWorksContractAgreementPdfBytes } from './works-contract-pdf';

export interface StudioPdfLineItemInput {
  itemType?: QuotationItemType | string;
  description: string;
  hsnSac?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  discountPercent?: number;
}

export interface StudioPdfInput {
  templateType: PdfTemplateType | string;
  division?: string;
  documentNumber: string;
  documentTitle?: string;
  documentBadge?: string;
  status?: string;
  version?: number;
  issueDate?: string;
  dueDate?: string;
  validUntil?: string;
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
    referenceCode?: string;
  };
  customFields?: Array<{ label: string; value: string }>;
  contractData?: Partial<WorksContractAgreementData> | Record<string, unknown>;
  items?: StudioPdfLineItemInput[];
  pricing?: ComputedPricingTotals;
  discountPercent?: number;
  gstRatePercent?: number;
  supplyType?: GstSupplyType | string;
  placeOfSupply?: string;
  otherCharges?: number;
  applyRoundOff?: boolean;
  paymentTerms?: string;
  terms?: string[];
  company?: {
    companyName?: string;
    companyAddress?: string;
    phone?: string;
    email?: string;
    website?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankIfsc?: string;
    upiId?: string;
    authorizedSignatory?: string;
  };
  templateConfig?: {
    heading?: string;
    subheading?: string;
    footerText?: string;
    showBankDetails?: boolean;
    showUpiQr?: boolean;
    showSignature?: boolean;
    showCustomerSignature?: boolean;
    companyNameOverride?: string;
    companyAddressOverride?: string;
  };
  signatureBytes?: Uint8Array;
  sealBytes?: Uint8Array;
}

const PAGE_W = 595; // A4 Portrait
const PAGE_H = 842;
const MARGIN_X = 32;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM_Y = PAGE_H - 82; // 760
const FOOTER_TOP_Y = 62;
const MIN_CONTENT_Y = FOOTER_TOP_Y + 12; // 74

const NAVY_FILL = '0.027 0.102 0.196 rg';
const BLUE_FILL = '0.027 0.545 0.816 rg';
const LIGHT_BLUE_FILL = '0.918 0.957 0.988 rg';
const SOFT_BG_FILL = '0.957 0.973 0.988 rg';
const ROW_ALT_FILL = '0.973 0.984 0.996 rg';
const WATERMARK_FILL = '0.910 0.945 0.975 rg';
const WHITE_FILL = '1 1 1 rg';
const BORDER_STROKE = '0.796 0.847 0.902 RG';
const BLUE_STROKE = '0.027 0.545 0.816 RG';
const NAVY_STROKE = '0.027 0.102 0.196 RG';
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

function formatDateLabel(raw?: string): string {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toISOString().slice(0, 10);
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
  ops.push(
    `BT /${font} ${size} Tf ${colorOp} 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`,
  );
}

function drawSectionBanner(
  ops: string[],
  title: string,
  x: number,
  topY: number,
  w: number,
): number {
  const h = 18;
  ops.push(`${LIGHT_BLUE_FILL} ${x} ${topY - h} ${w} ${h} re f`);
  drawText(ops, title, x + 8, topY - 12.5, 9, 'F2', NAVY_FILL);
  return topY - 22;
}

export async function buildStudioDocumentPdfBytes(
  input: StudioPdfInput,
): Promise<Uint8Array> {
  const tplEnum =
    (Object.values(PdfTemplateType).includes(input.templateType as PdfTemplateType)
      ? (input.templateType as PdfTemplateType)
      : PdfTemplateType.QUOTATION);

  const entry = getCatalogEntryByType(tplEnum);
  const defaults = resolveDefaultDocumentTemplate(tplEnum);

  const heading =
    input.templateConfig?.heading ||
    input.documentTitle ||
    defaults.heading;
  const subheading =
    input.templateConfig?.subheading ||
    input.documentBadge ||
    defaults.subheading;
  const companyName =
    input.templateConfig?.companyNameOverride ||
    input.company?.companyName ||
    'LIFTCRAFTWORKS';
  const companyAddress =
    input.templateConfig?.companyAddressOverride ||
    input.company?.companyAddress ||
    'Hyderabad, Telangana, India';
  const footerText =
    input.templateConfig?.footerText || defaults.footerText;

  const [sigImg, sealImg] = await Promise.all([
    prepareImageXObject(input.signatureBytes),
    prepareImageXObject(input.sealBytes),
  ]);

  const supplyType =
    input.supplyType === GstSupplyType.INTER_STATE
      ? GstSupplyType.INTER_STATE
      : GstSupplyType.INTRA_STATE;

  const items = Array.isArray(input.items) ? input.items : [];
  const pricing: ComputedPricingTotals =
    input.pricing ||
    computeDocumentPricing({
      items: items.map((item) => ({
        itemType:
          item.itemType === QuotationItemType.MATERIAL
            ? QuotationItemType.MATERIAL
            : item.itemType === QuotationItemType.LABOUR
              ? QuotationItemType.LABOUR
              : item.itemType === QuotationItemType.ADDITIONAL
                ? QuotationItemType.ADDITIONAL
                : QuotationItemType.SERVICE,
        description: item.description || 'Line Item',
        hsnSac: item.hsnSac,
        quantity: Number(item.quantity ?? 1) || 1,
        unit: item.unit || 'unit',
        unitPrice: Number(item.unitPrice ?? 0) || 0,
        discountPercent: Number(item.discountPercent ?? 0) || 0,
      })),
      discountPercent: Number(input.discountPercent ?? 0) || 0,
      gstRatePercent: Number(input.gstRatePercent ?? (entry?.supportsTax ? 18 : 0)) || 0,
      supplyType,
      otherCharges: Number(input.otherCharges ?? 0) || 0,
      applyRoundOff: input.applyRoundOff !== false,
    });

  if (tplEnum === PdfTemplateType.AGREEMENT) {
    return buildWorksContractAgreementPdfBytes({
      division: input.division,
      documentNumber: input.documentNumber,
      status: input.status,
      issueDate: input.issueDate,
      customer: input.customer,
      project: input.project,
      company: {
        ...input.company,
        companyName,
        companyAddress,
      },
      pricing,
      customFields: input.customFields,
      contractData: input.contractData,
      signatureBytes: input.signatureBytes,
      sealBytes: input.sealBytes,
    });
  }

  const statusText = String(input.status || 'DRAFT').toUpperCase();
  const watermarkText =
    statusText === 'CANCELLED'
      ? 'CANCELLED'
      : statusText === 'DRAFT'
        ? 'LIFTCRAFTWORKS DRAFT'
        : 'LIFTCRAFTWORKS';

  const pages: PdfPageAssemblyPlan[] = [];
  let imgCounter = 0;

  const createPage = (): { page: PdfPageAssemblyPlan; y: number } => {
    const ops: string[] = [
      // Subtle watermark across mid-page
      `BT /F2 36 Tf ${WATERMARK_FILL} 0.866 0.5 -0.5 0.866 140 335 Tm (${escapePdfText(watermarkText)}) Tj ET`,
      // White header surface + blue top stripe
      `${WHITE_FILL} 0 ${HEADER_BOTTOM_Y} ${PAGE_W} ${PAGE_H - HEADER_BOTTOM_Y} re f`,
      `${BLUE_FILL} 0 ${PAGE_H - 5} ${PAGE_W} 5 re f`,
      // Navy + blue angled header badge on right
      `${NAVY_FILL} ${PAGE_W - 245} ${PAGE_H - 5} m ${PAGE_W} ${PAGE_H - 5} l ${PAGE_W} ${PAGE_H - 68} l ${PAGE_W - 275} ${PAGE_H - 68} l f`,
      `${BLUE_FILL} ${PAGE_W - 256} ${PAGE_H - 5} m ${PAGE_W - 246} ${PAGE_H - 5} l ${PAGE_W - 276} ${PAGE_H - 68} l ${PAGE_W - 286} ${PAGE_H - 68} l f`,
      // LCW emblem
      `${BLUE_FILL} ${MARGIN_X} ${PAGE_H - 42} 28 24 re f`,
    ];
    drawText(ops, 'LCW', MARGIN_X + 4, PAGE_H - 34, 9.5, 'F2', WHITE_FILL);
    drawText(ops, companyName, MARGIN_X + 34, PAGE_H - 29, 13, 'F2', NAVY_FILL);
    drawText(ops, 'ELEVATOR, CCTV & ELECTRICAL SOLUTIONS', MARGIN_X + 34, PAGE_H - 41, 7.2, 'F2', GREY_TEXT);
    drawText(
      ops,
      'Sales | Installation | Modernization | Service & AMC',
      MARGIN_X,
      PAGE_H - 58,
      7.5,
      'F1',
      BODY_TEXT,
    );

    const trimmedHead = heading.length > 28 ? `${heading.slice(0, 26)}..` : heading;
    drawRightText(ops, trimmedHead, PAGE_W - MARGIN_X, PAGE_H - 31, 13, 'F2', WHITE_FILL);
    drawRightText(
      ops,
      subheading.slice(0, 42),
      PAGE_W - MARGIN_X,
      PAGE_H - 46,
      7.8,
      'F1',
      '0.820 0.910 0.973 rg',
    );
    drawRightText(
      ops,
      `Doc: ${input.documentNumber}  •  ${statusText}`,
      PAGE_W - MARGIN_X,
      PAGE_H - 58,
      7.2,
      'F2',
      '0.890 0.945 0.992 rg',
    );

    ops.push(`0.8 w ${BLUE_STROKE} ${MARGIN_X} ${HEADER_BOTTOM_Y} m ${PAGE_W - MARGIN_X} ${HEADER_BOTTOM_Y} l S`);
    const page: PdfPageAssemblyPlan = { ops, images: [] };
    pages.push(page);
    return { page, y: HEADER_BOTTOM_Y - 12 };
  };

  let cur = createPage();
  const ensureSpace = (needed: number) => {
    if (cur.y - needed < MIN_CONTENT_Y) {
      cur = createPage();
    }
  };

  // Party + Metadata 2-Column Block
  const leftW = CONTENT_W * 0.52;
  const rightX = MARGIN_X + leftW + 14;
  const rightW = CONTENT_W - leftW - 14;

  const custName = input.customer?.name || 'Customer / Recipient';
  const custCompany = input.customer?.companyName;
  const partyLines: string[] = [custName];
  if (custCompany && custCompany !== custName) partyLines.push(custCompany);
  if (input.customer?.billingAddress) {
    partyLines.push(...wrapLine(input.customer.billingAddress, 44));
  }
  if (input.customer?.siteAddress) {
    partyLines.push(...wrapLine(`Site: ${input.customer.siteAddress}`, 44));
  }
  if (input.customer?.phone) partyLines.push(`Phone: ${input.customer.phone}`);
  if (input.customer?.email) partyLines.push(`Email: ${input.customer.email}`);
  if (input.customer?.gstin) partyLines.push(`GSTIN: ${input.customer.gstin}`);

  const metaRows: Array<[string, string]> = [
    ['Document No.', input.documentNumber],
    ['Date', formatDateLabel(input.issueDate || new Date().toISOString())],
    ['Status', statusText],
    ['Revision', `Rev ${Number(input.version || 1)}`],
  ];
  if (input.dueDate) metaRows.push(['Due Date', formatDateLabel(input.dueDate)]);
  if (input.validUntil) metaRows.push(['Valid Until', formatDateLabel(input.validUntil)]);
  if (input.division) metaRows.push(['Department', input.division.replace(/_/g, ' ')]);
  if (input.project?.projectCode || input.project?.projectName) {
    metaRows.push([
      'Project',
      [input.project.projectCode, input.project.projectName].filter(Boolean).join(' - '),
    ]);
  }
  if (input.project?.projectLocation) {
    metaRows.push(['Location', input.project.projectLocation]);
  }
  if (input.placeOfSupply) {
    metaRows.push(['Place of Supply', input.placeOfSupply]);
  }

  const infoBoxH = Math.max(partyLines.length * 11 + 22, metaRows.length * 11.5 + 16);
  ensureSpace(infoBoxH + 8);
  cur.page.ops.push(
    `${SOFT_BG_FILL} ${MARGIN_X} ${cur.y - infoBoxH} ${CONTENT_W} ${infoBoxH} re f`,
    `0.5 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - infoBoxH} ${CONTENT_W} ${infoBoxH} re S`,
    `${MARGIN_X + leftW + 6} ${cur.y - 6} m ${MARGIN_X + leftW + 6} ${cur.y - infoBoxH + 6} l S`,
  );

  let py = cur.y - 13;
  drawText(cur.page.ops, entry?.customerFacing ? 'Party / Customer Details:' : 'Recipient / Party:', MARGIN_X + 8, py, 8, 'F2', GREY_TEXT);
  py -= 12;
  for (let i = 0; i < partyLines.length; i += 1) {
    drawText(cur.page.ops, partyLines[i], MARGIN_X + 8, py, i === 0 ? 9.5 : 8, i === 0 ? 'F2' : 'F1', INK_TEXT);
    py -= 11;
  }

  let my = cur.y - 13;
  for (const [k, v] of metaRows) {
    drawText(cur.page.ops, k, rightX, my, 8, 'F2', GREY_TEXT);
    drawText(cur.page.ops, `: ${v.slice(0, 34)}`, rightX + 68, my, 8, 'F1', INK_TEXT);
    my -= 11.5;
  }
  cur.y -= infoBoxH + 10;

  // Custom / Optional Fields Grid
  const customFields = (input.customFields || []).filter(
    (f) => f.label && String(f.value ?? '').trim() !== '',
  );
  if (customFields.length > 0) {
    ensureSpace(34);
    cur.y = drawSectionBanner(cur.page.ops, 'DOCUMENT DETAILS & SPECIFICATIONS', MARGIN_X, cur.y, CONTENT_W);
    for (let i = 0; i < customFields.length; i += 1) {
      const f = customFields[i];
      const wrapped = wrapLine(String(f.value), 56);
      const rowH = Math.max(15, wrapped.length * 10 + 4);
      ensureSpace(rowH + 4);
      if (i % 2 === 1) {
        cur.page.ops.push(`${ROW_ALT_FILL} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re f`);
      }
      cur.page.ops.push(`0.4 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re S`);
      drawText(cur.page.ops, f.label.slice(0, 32), MARGIN_X + 6, cur.y - 11, 8, 'F2', GREY_TEXT);
      let fy = cur.y - 11;
      for (const line of wrapped) {
        drawText(cur.page.ops, line, MARGIN_X + 165, fy, 8, 'F1', INK_TEXT);
        fy -= 10;
      }
      cur.y -= rowH;
    }
    cur.y -= 10;
  }

  // Line Items Table with Repeating Header
  if (pricing.items.length > 0) {
    const colSlX = MARGIN_X + 6;
    const colDescX = MARGIN_X + 32;
    const colHsnX = MARGIN_X + 265;
    const colQtyX = MARGIN_X + 345;
    const colRateX = MARGIN_X + 430;
    const colAmtX = PAGE_W - MARGIN_X - 6;

    const drawTableHeader = () => {
      ensureSpace(36);
      cur.y = drawSectionBanner(cur.page.ops, 'COMMERCIAL / ITEMIZED SCHEDULE', MARGIN_X, cur.y, CONTENT_W);
      cur.page.ops.push(`${NAVY_FILL} ${MARGIN_X} ${cur.y - 17} ${CONTENT_W} 17 re f`);
      drawText(cur.page.ops, 'Sl.', colSlX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      drawText(cur.page.ops, 'Description', colDescX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      drawText(cur.page.ops, 'HSN/SAC', colHsnX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      drawRightText(cur.page.ops, 'Qty', colQtyX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      drawRightText(cur.page.ops, 'Rate (INR)', colRateX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      drawRightText(cur.page.ops, 'Amount (INR)', colAmtX, cur.y - 11.5, 7.8, 'F2', WHITE_FILL);
      cur.y -= 17;
    };

    drawTableHeader();
    pricing.items.forEach((item, idx) => {
      const descLines = wrapLine(item.description, 42);
      const rowH = Math.max(16, descLines.length * 10 + 6);
      if (cur.y - rowH < MIN_CONTENT_Y + 8) {
        cur = createPage();
        drawTableHeader();
      }
      if (idx % 2 === 1) {
        cur.page.ops.push(`${ROW_ALT_FILL} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re f`);
      }
      cur.page.ops.push(`0.4 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - rowH} ${CONTENT_W} ${rowH} re S`);
      drawText(cur.page.ops, String(idx + 1), colSlX, cur.y - 11, 8, 'F1', INK_TEXT);
      let dy = cur.y - 11;
      for (const dl of descLines) {
        drawText(cur.page.ops, dl, colDescX, dy, 8, 'F1', INK_TEXT);
        dy -= 10;
      }
      drawText(cur.page.ops, item.hsnSac || '-', colHsnX, cur.y - 11, 7.5, 'F1', GREY_TEXT);
      drawRightText(
        cur.page.ops,
        `${item.quantity} ${item.unit || ''}`.trim(),
        colQtyX,
        cur.y - 11,
        8,
        'F1',
        INK_TEXT,
      );
      drawRightText(cur.page.ops, formatInr(item.unitPrice), colRateX, cur.y - 11, 8, 'F1', INK_TEXT);
      drawRightText(cur.page.ops, formatInr(item.lineTotal), colAmtX, cur.y - 11, 8, 'F2', INK_TEXT);
      cur.y -= rowH;
    });
    cur.y -= 8;

    // Totals Box
    if (entry?.supportsTax !== false || pricing.grandTotal > 0) {
      const taxRows: Array<[string, string, boolean?]> = [
        ['Subtotal', formatInr(pricing.subtotal)],
      ];
      if (pricing.discountAmount > 0) {
        taxRows.push([`Discount (${pricing.discountPercent}%)`, `- ${formatInr(pricing.discountAmount)}`]);
      }
      taxRows.push(['Taxable Amount', formatInr(pricing.taxableAmount)]);
      if (pricing.gstRatePercent > 0) {
        if (pricing.supplyType === GstSupplyType.INTER_STATE) {
          taxRows.push([`IGST @ ${pricing.gstRatePercent}%`, formatInr(pricing.igstAmount)]);
        } else {
          const half = Number((pricing.gstRatePercent / 2).toFixed(2));
          taxRows.push([`CGST @ ${half}%`, formatInr(pricing.cgstAmount)]);
          taxRows.push([`SGST @ ${half}%`, formatInr(pricing.sgstAmount)]);
        }
      }
      if (pricing.otherCharges > 0) taxRows.push(['Other Charges', formatInr(pricing.otherCharges)]);
      if (pricing.roundOff !== 0) taxRows.push(['Round Off', formatInr(pricing.roundOff)]);

      const totalBoxH = taxRows.length * 13 + 38;
      ensureSpace(totalBoxH + 10);

      const sumW = 240;
      const sumX = PAGE_W - MARGIN_X - sumW;
      let sy = cur.y;
      for (const [lbl, val] of taxRows) {
        cur.page.ops.push(`0.4 w ${BORDER_STROKE} ${sumX} ${sy - 13} ${sumW} 13 re S`);
        drawText(cur.page.ops, lbl, sumX + 6, sy - 9.5, 8, 'F1', BODY_TEXT);
        drawRightText(cur.page.ops, val, PAGE_W - MARGIN_X - 6, sy - 9.5, 8, 'F2', INK_TEXT);
        sy -= 13;
      }
      cur.page.ops.push(`${NAVY_FILL} ${sumX} ${sy - 20} ${sumW} 20 re f`);
      drawText(cur.page.ops, 'GRAND TOTAL (INR)', sumX + 6, sy - 13.5, 8.5, 'F2', WHITE_FILL);
      drawRightText(cur.page.ops, formatInr(pricing.grandTotal), PAGE_W - MARGIN_X - 6, sy - 13.5, 9, 'F2', WHITE_FILL);

      // Amount in words alongside/below
      const wordsLines = wrapLine(`Amount in Words: ${amountInWordsInr(pricing.grandTotal)}`, 52);
      let wy = cur.y - 10;
      for (const wl of wordsLines) {
        drawText(cur.page.ops, wl, MARGIN_X, wy, 8, 'F2', NAVY_FILL);
        wy -= 11;
      }
      cur.y = Math.min(sy - 24, wy - 6);
    }
  }

  // Bank & Payment Instructions (if enabled)
  if (
    (input.templateConfig?.showBankDetails ?? entry?.supportsTax) &&
    (input.company?.bankName || input.company?.bankAccountNumber || input.paymentTerms)
  ) {
    ensureSpace(58);
    cur.y = drawSectionBanner(cur.page.ops, 'BANK & PAYMENT INFORMATION', MARGIN_X, cur.y, CONTENT_W);
    const bankLines: string[] = [];
    if (input.company?.bankName) bankLines.push(`Bank: ${input.company.bankName}`);
    if (input.company?.bankAccountNumber) {
      bankLines.push(
        `A/C No: ${input.company.bankAccountNumber}${input.company.bankIfsc ? `  |  IFSC: ${input.company.bankIfsc}` : ''}`,
      );
    }
    if (input.company?.upiId && (input.templateConfig?.showUpiQr ?? entry?.customerFacing)) {
      bankLines.push(`UPI ID: ${input.company.upiId}`);
    }
    if (input.paymentTerms) {
      bankLines.push(...wrapLine(`Payment Terms: ${input.paymentTerms}`, 84));
    }
    for (const bl of bankLines) {
      drawText(cur.page.ops, bl, MARGIN_X + 6, cur.y - 9, 8, 'F1', BODY_TEXT);
      cur.y -= 11.5;
    }
    cur.y -= 6;
  }

  // Terms & Conditions
  const terms =
    input.terms && input.terms.length > 0 ? input.terms : defaults.defaultTerms;
  if (terms.length > 0) {
    ensureSpace(46);
    cur.y = drawSectionBanner(cur.page.ops, 'TERMS & CONDITIONS', MARGIN_X, cur.y, CONTENT_W);
    for (const t of terms) {
      for (const wrapped of wrapLine(`- ${t}`, 88)) {
        ensureSpace(14);
        drawText(cur.page.ops, wrapped, MARGIN_X + 6, cur.y - 8, 8, 'F1', BODY_TEXT);
        cur.y -= 11;
      }
    }
    cur.y -= 8;
  }

  // Signatures Section
  const showSig = input.templateConfig?.showSignature ?? defaults.showSignature;
  const showCustSig =
    input.templateConfig?.showCustomerSignature ?? defaults.showCustomerSignature;
  if (showSig || showCustSig) {
    ensureSpace(74);
    const sigBoxH = 62;
    const colW = (CONTENT_W - 14) / 2;
    if (showCustSig) {
      cur.page.ops.push(
        `${SOFT_BG_FILL} ${MARGIN_X} ${cur.y - sigBoxH} ${colW} ${sigBoxH} re f`,
        `0.4 w ${BORDER_STROKE} ${MARGIN_X} ${cur.y - sigBoxH} ${colW} ${sigBoxH} re S`,
      );
      drawText(cur.page.ops, 'Customer / Recipient Acceptance', MARGIN_X + 8, cur.y - 12, 8, 'F2', NAVY_FILL);
      drawText(
        cur.page.ops,
        `Name: ${(input.customer?.name || '____________________').slice(0, 34)}`,
        MARGIN_X + 8,
        cur.y - 28,
        8,
        'F1',
        BODY_TEXT,
      );
      drawText(cur.page.ops, 'Signature & Date: ________________________', MARGIN_X + 8, cur.y - 48, 8, 'F1', GREY_TEXT);
    }
    if (showSig) {
      const authX = MARGIN_X + colW + 14;
      cur.page.ops.push(
        `${SOFT_BG_FILL} ${authX} ${cur.y - sigBoxH} ${colW} ${sigBoxH} re f`,
        `0.4 w ${BORDER_STROKE} ${authX} ${cur.y - sigBoxH} ${colW} ${sigBoxH} re S`,
      );
      drawText(cur.page.ops, `For ${companyName}`, authX + 8, cur.y - 12, 8, 'F2', NAVY_FILL);
      if (sigImg) {
        const alias = `/Im${++imgCounter}`;
        cur.page.images.push({ alias, img: sigImg });
        cur.page.ops.push(`q 72 0 0 24 ${authX + 8} ${cur.y - 42} cm ${alias} Do Q`);
      }
      if (sealImg) {
        const alias = `/Im${++imgCounter}`;
        cur.page.images.push({ alias, img: sealImg });
        cur.page.ops.push(`q 36 0 0 36 ${authX + colW - 48} ${cur.y - 52} cm ${alias} Do Q`);
      }
      drawText(
        cur.page.ops,
        input.company?.authorizedSignatory || 'Authorized Signatory',
        authX + 8,
        cur.y - 52,
        8,
        'F2',
        INK_TEXT,
      );
    }
    cur.y -= sigBoxH + 8;
  }

  // Footers with Page X of Y on every page
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const fOps = p.ops;
    fOps.push(
      `${NAVY_FILL} 0 0 ${PAGE_W} 44 re f`,
      `${BLUE_FILL} 0 44 ${PAGE_W} 3 re f`,
    );
    drawText(fOps, companyAddress.slice(0, 72), MARGIN_X, 28, 7.5, 'F1', WHITE_FILL);
    const contactLine = [
      input.company?.phone ? `Ph: ${input.company.phone}` : '',
      input.company?.email ? `Email: ${input.company.email}` : '',
      input.company?.website || 'www.liftcraftworks.in',
    ]
      .filter(Boolean)
      .join('  |  ');
    drawText(fOps, contactLine.slice(0, 82), MARGIN_X, 16, 7.5, 'F1', '0.820 0.910 0.973 rg');
    drawText(fOps, footerText.slice(0, 62), MARGIN_X, 6, 6.8, 'F1', '0.678 0.784 0.875 rg');
    drawRightText(
      fOps,
      `Page ${idx + 1} of ${totalPages}`,
      PAGE_W - MARGIN_X,
      16,
      8,
      'F2',
      WHITE_FILL,
    );
  });

  return assemblePdfDocument(pages, PAGE_W, PAGE_H);
}
