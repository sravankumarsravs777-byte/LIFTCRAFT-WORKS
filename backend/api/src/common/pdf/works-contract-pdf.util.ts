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
import PDFDocument from 'pdfkit';
import type { ResolvedPdfPaymentSnapshot } from '../../settings/settings.service';
import { renderDepartmentWorksContractPdf } from './department-works-contract-pdf.util';

export interface NestWorksContractPdfInput {
  division?: string;
  documentNumber: string;
  documentBadge?: string;
  issueDate?: Date | string;
  customer: {
    name?: string;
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
  };
  sections?: Array<{
    title: string;
    rows: Array<{ label: string; value: string }>;
  }>;
  financialSummary?: {
    subtotal?: number;
    discountAmount?: number;
    taxableValue?: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    otherCharges?: number;
    grandTotal?: number;
  };
  contractData?: Record<string, unknown>;
  paymentSnapshot?: ResolvedPdfPaymentSnapshot;
  signatureBuf?: Buffer;
  sealBuf?: Buffer;
  symbolLogoBuf?: Buffer;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = 36;
const FOOTER_Y = PAGE_H - 44;
const MAX_CONTENT_Y = FOOTER_Y - 14;

const NAVY = '#0B2545';
const BLUE = '#15599E';
const ICE_BG = '#E9F1F9';
const SOFT_BG = '#F7FAFD';
const BORDER = '#CBD8E6';
const INK = '#162032';
const BODY = '#2D394C';
const MUTED = '#667386';

function cleanWinAnsi(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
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
    const c = cleanWinAnsi(val).trim();
    return c.startsWith('Rs.') ? c : `Rs. ${c}`;
  }
  return `Rs. ${fallback}`;
}

interface PdfKitCol {
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export async function renderWorksContractAgreementPdf(
  input: NestWorksContractPdfInput,
): Promise<Buffer> {
  if (
    input.division === BusinessDivision.CCTV_SECURITY ||
    input.division === BusinessDivision.ELECTRICAL
  ) {
    return renderDepartmentWorksContractPdf({
      division: input.division,
      documentNumber: input.documentNumber,
      issueDate: input.issueDate,
      customer: input.customer,
      project: input.project,
      financialSummary: input.financialSummary,
      contractData: input.contractData,
      paymentSnapshot: input.paymentSnapshot,
      signatureBuf: input.signatureBuf,
      sealBuf: input.sealBuf,
      symbolLogoBuf: input.symbolLogoBuf,
    });
  }

  const fieldMap = new Map<string, string>();
  for (const sec of input.sections || []) {
    for (const r of sec.rows || []) {
      if (r.label && r.value?.trim()) {
        fieldMap.set(r.label.toLowerCase(), r.value.trim());
      }
    }
  }

  const base = createDefaultWorksContractAgreementData();
  const data: WorksContractAgreementData = mergeWorksContractAgreementData(
    base,
    (input.contractData || {}) as Partial<WorksContractAgreementData>,
  );

  if (!data.documentControl.agreementNumber || data.documentControl.agreementNumber === 'LCW/WCA/2026/0001') {
    data.documentControl.agreementNumber = input.documentNumber || data.documentControl.agreementNumber;
  }
  if (input.issueDate && (!data.documentControl.agreementDate || data.documentControl.agreementDate === '[Date]')) {
    const d = new Date(input.issueDate);
    if (!Number.isNaN(d.getTime())) {
      data.documentControl.agreementDate = d.toISOString().slice(0, 10);
    }
  }
  if (input.documentBadge && data.documentControl.agreementStatus === 'Draft / Approved / Signed') {
    data.documentControl.agreementStatus = String(input.documentBadge).toUpperCase();
  }
  if (input.customer?.customerCode && data.documentControl.customerId === '[Customer ID]') {
    data.documentControl.customerId = input.customer.customerCode;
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
  if (input.customer?.billingAddress && data.parties.customerAddress === '[Complete Address]') {
    data.parties.customerAddress = input.customer.billingAddress;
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

  if (
    input.financialSummary &&
    (input.financialSummary.grandTotal || 0) > 0 &&
    data.pricingSummary.totalContractValue === 0
  ) {
    const fs = input.financialSummary;
    const gst =
      Number(fs.cgstAmount || 0) + Number(fs.sgstAmount || 0) + Number(fs.igstAmount || 0);
    data.pricingSummary.basicContractValue = Number(fs.subtotal || 0);
    data.pricingSummary.discount = Number(fs.discountAmount || 0);
    data.pricingSummary.taxableAmount = Number(fs.taxableValue || 0);
    data.pricingSummary.gst = gst;
    data.pricingSummary.additionalApprovedCharges = Number(fs.otherCharges || 0);
    data.pricingSummary.totalContractValue = Number(fs.grandTotal || 0);
    data.pricingSummary.amountInWords = amountInWordsInr(data.pricingSummary.totalContractValue);
  }

  const companyName = data.parties.contractorName || 'LIFTCRAFTWORKS (LCW)';
  const companyOffice = data.parties.contractorOffice || LCW_BRAND.CONTACT.OFFICE_ADDRESS;
  const companyPhone = LCW_BRAND.CONTACT.MOBILE_DISPLAY;
  const companyEmail = LCW_BRAND.CONTACT.EMAIL;
  const companyWebsite = LCW_BRAND.DOMAINS.WEBSITE;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: TOP_Y, bottom: 20, left: MARGIN_X, right: MARGIN_X },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: `Elevator Works Contract Agreement - ${data.documentControl.agreementNumber}`,
        Author: companyName,
        Subject: data.documentControl.agreementNumber,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const drawWatermark = () => {
      if (!input.symbolLogoBuf) return;
      doc.save();
      doc.opacity(LCW_BRAND.WATERMARK_OPACITY.PDF);
      doc.image(input.symbolLogoBuf, (PAGE_W - 210) / 2, (PAGE_H - 210) / 2, {
        fit: [210, 210],
        align: 'center',
        valign: 'center',
      });
      doc.restore();
    };
    drawWatermark();
    doc.on('pageAdded', drawWatermark);

    doc.y = TOP_Y;

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > MAX_CONTENT_Y) {
        doc.addPage();
        doc.y = TOP_Y;
      }
    };

    const drawPartBanner = (title: string) => {
      ensureSpace(34);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, 22).fill(NAVY);
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(cleanWinAnsi(title), MARGIN_X + 10, y + 6, { width: CONTENT_W - 20 });
      doc.restore();
      doc.y = y + 30;
    };

    const drawClauseHeading = (title: string) => {
      ensureSpace(32);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, 3, 15).fill(NAVY);
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(cleanWinAnsi(title), MARGIN_X + 9, y + 2, { width: CONTENT_W - 12 });
      doc.restore();
      doc.y = y + 21;
    };

    const drawPara = (text: string, size = 8.8, color = BODY, gap = 5) => {
      const clean = cleanWinAnsi(text);
      doc.font('Helvetica').fontSize(size);
      const h = doc.heightOfString(clean, { width: CONTENT_W });
      ensureSpace(h + gap + 2);
      doc.fillColor(color).text(clean, MARGIN_X, doc.y, { width: CONTENT_W });
      doc.y += gap;
    };

    const drawList = (items: readonly string[], numbered = false, gap = 6) => {
      doc.font('Helvetica').fontSize(8.7);
      items.forEach((item, idx) => {
        const line = cleanWinAnsi(`${numbered ? `${idx + 1}. ` : '* '}${item}`);
        const h = doc.heightOfString(line, { width: CONTENT_W - 14 });
        ensureSpace(h + 3);
        doc.fillColor(BODY).text(line, MARGIN_X + 12, doc.y, { width: CONTENT_W - 14 });
        doc.y += 2;
      });
      doc.y += gap;
    };

    const drawTable = (
      cols: PdfKitCol[],
      rows: Array<{ cells: string[]; highlight?: boolean; boldCells?: number[] }>,
      fontSize = 8.3,
    ) => {
      const headerH = 20;
      const drawHeader = () => {
        ensureSpace(headerH + 18);
        const hy = doc.y;
        doc.save();
        doc.rect(MARGIN_X, hy, CONTENT_W, headerH).fill(NAVY);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(fontSize);
        let cx = MARGIN_X;
        for (const col of cols) {
          if (col.label) {
            doc.text(cleanWinAnsi(col.label), cx + 6, hy + 6, {
              width: col.width - 12,
              align: col.align || 'left',
            });
          }
          cx += col.width;
        }
        doc.restore();
        doc.y = hy + headerH;
      };

      drawHeader();

      rows.forEach((row, rIdx) => {
        let maxH = 11;
        cols.forEach((col, cIdx) => {
          const isBold = Boolean(row.highlight) || Boolean(row.boldCells?.includes(cIdx));
          doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
          const ch = doc.heightOfString(cleanWinAnsi(row.cells[cIdx] ?? ''), {
            width: col.width - 12,
          });
          if (ch > maxH) maxH = ch;
        });
        const rowH = maxH + 9;
        if (doc.y + rowH > MAX_CONTENT_Y) {
          doc.addPage();
          doc.y = TOP_Y;
          drawHeader();
        }
        const ry = doc.y;
        doc.save();
        if (row.highlight) {
          doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill(ICE_BG);
        } else if (rIdx % 2 === 1) {
          doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill(SOFT_BG);
        }
        doc.lineWidth(0.5).rect(MARGIN_X, ry, CONTENT_W, rowH).stroke(BORDER);
        let vx = MARGIN_X;
        for (let i = 0; i < cols.length - 1; i += 1) {
          vx += cols[i].width;
          doc.moveTo(vx, ry).lineTo(vx, ry + rowH).stroke(BORDER);
        }

        let cx = MARGIN_X;
        cols.forEach((col, cIdx) => {
          const isBold = Boolean(row.highlight) || Boolean(row.boldCells?.includes(cIdx));
          doc
            .fillColor(INK)
            .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(fontSize)
            .text(cleanWinAnsi(row.cells[cIdx] ?? ''), cx + 6, ry + 4.5, {
              width: col.width - 12,
              align: col.align || 'left',
            });
          cx += col.width;
        });
        doc.restore();
        doc.y = ry + rowH;
      });
      doc.y += 8;
    };

    const drawBoxCard = (title: string, lines: string[]) => {
      doc.font('Helvetica').fontSize(8.6);
      const bodyText = cleanWinAnsi(lines.join('\n'));
      const textH = doc.heightOfString(bodyText, { width: CONTENT_W - 22 });
      const boxH = textH + 28;
      ensureSpace(boxH + 8);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, boxH).fillAndStroke(SOFT_BG, BORDER);
      doc.rect(MARGIN_X, y, 3, boxH).fill(NAVY);
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(cleanWinAnsi(title), MARGIN_X + 10, y + 7, { width: CONTENT_W - 20 });
      doc
        .fillColor(BODY)
        .font('Helvetica')
        .fontSize(8.6)
        .text(bodyText, MARGIN_X + 10, y + 21, { width: CONTENT_W - 20 });
      doc.restore();
      doc.y = y + boxH + 8;
    };

    const drawSignBar = (left: string, right = '') => {
      const h = 36;
      ensureSpace(h + 8);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, h).fillAndStroke(SOFT_BG, BORDER);
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(8.4)
        .text(cleanWinAnsi(left), MARGIN_X + 10, y + 12, { width: right ? 260 : CONTENT_W - 20 });
      if (right) {
        doc.text(cleanWinAnsi(right), MARGIN_X + 275, y + 12, { width: CONTENT_W - 285 });
      }
      doc.restore();
      doc.y = y + h + 8;
    };

    // =========================================================================
    // PAGE 1 HEADER
    // =========================================================================
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(cleanWinAnsi(companyName), MARGIN_X, TOP_Y);
    doc
      .fillColor(BLUE)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text('ELEVATOR WORKS CONTRACT AGREEMENT', MARGIN_X, TOP_Y + 21);
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(8.5)
      .text('Supply  |  Installation  |  Modernization  |  Maintenance', MARGIN_X, TOP_Y + 37);
    doc
      .fillColor(INK)
      .font('Helvetica')
      .fontSize(8.2)
      .text(
        `Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`,
        MARGIN_X,
        TOP_Y + 51,
      )
      .text(`Office: ${cleanWinAnsi(companyOffice)}`, MARGIN_X, TOP_Y + 63);
    doc
      .lineWidth(1.5)
      .moveTo(MARGIN_X, TOP_Y + 78)
      .lineTo(PAGE_W - MARGIN_X, TOP_Y + 78)
      .stroke(NAVY);
    doc.y = TOP_Y + 88;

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

    drawPartBanner('PART I - WORKS CONTRACT');

    drawClauseHeading('1. PARTIES TO THE AGREEMENT');
    drawPara('This agreement is entered into between:');
    drawBoxCard('FIRST PARTY - CONTRACTOR', [
      `${data.parties.contractorName}, having its registered/business office at ${data.parties.contractorOffice}, hereinafter referred to as the "Company" or "Contractor".`,
    ]);
    drawBoxCard('SECOND PARTY - CUSTOMER', [
      `Customer Name: ${data.parties.customerName}`,
      `Company Name: ${data.parties.customerCompanyName}`,
      `Address: ${data.parties.customerAddress}`,
      `Mobile: ${data.parties.customerMobile}  |  Email: ${data.parties.customerEmail}`,
      `GSTIN: ${data.parties.customerGstin}`,
      'Hereinafter referred to as the "Customer".',
    ]);
    drawPara('Both parties agree to the following terms and conditions.');

    drawClauseHeading('2. PROJECT AND ELEVATOR CATEGORY');
    drawPara('The project shall cover the elevator category selected in the approved quotation. Supported categories:');
    drawList(LCW_SUPPORTED_ELEVATOR_CATEGORIES, true, 6);
    drawPara('Project Details:', 9, INK, 4);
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

    drawClauseHeading('3. SCOPE OF WORK');
    drawPara('LCW agrees to supply, install, test and commission the elevator system as per the mutually approved quotation and technical annexures. The scope may include:');
    drawList(data.scopeOfWorkItems);
    drawPara('Only items included in the approved quotation and technical specifications shall be treated as part of the contract.');

    drawClauseHeading('4. TECHNICAL SPECIFICATIONS');
    drawPara('The final specifications shall be recorded in Annexure A. The specification shall include:');
    drawList(data.technicalSpecChecklist);
    drawPara('No technical substitution or material change shall be made without the required approval and documentation.');

    drawClauseHeading('5. CONTRACT PRICE AND TAXES');
    drawTable(
      [
        { label: 'Particulars', width: 210 },
        { label: 'Amount (INR)', width: CONTENT_W - 210, align: 'right' },
      ],
      [
        { cells: ['Basic Contract Value', formatAmt(data.pricingSummary.basicContractValue)], boldCells: [0] },
        { cells: ['Discount', formatAmt(data.pricingSummary.discount)], boldCells: [0] },
        { cells: ['Taxable Amount', formatAmt(data.pricingSummary.taxableAmount)], boldCells: [0] },
        { cells: ['GST', formatAmt(data.pricingSummary.gst)], boldCells: [0] },
        { cells: ['Additional Approved Charges', formatAmt(data.pricingSummary.additionalApprovedCharges)], boldCells: [0] },
        { cells: ['TOTAL CONTRACT VALUE', formatAmt(data.pricingSummary.totalContractValue, '[Final Amount]')], highlight: true, boldCells: [0, 1] },
        { cells: ['Amount in Words', data.pricingSummary.amountInWords || '[Amount in Words]'], boldCells: [0] },
      ],
    );
    drawPara('Applicable taxes shall be charged as per prevailing laws and the agreed quotation.');

    drawClauseHeading('6. PAYMENT TERMS');
    drawPara('The payment schedule shall be as stated in the approved quotation. Illustrative milestone structure:');
    drawTable(
      [
        { label: 'Stage', width: 390 },
        { label: 'Percentage', width: CONTENT_W - 390, align: 'right' },
      ],
      [
        ...data.paymentMilestones.map((m) => ({ cells: [m.stage, m.percentage] })),
        { cells: ['Total', '100%'], highlight: true, boldCells: [0, 1] },
      ],
    );
    drawPara('The actual percentages may be modified for individual projects by written agreement.');
    drawList(LCW_WCA_CLAUSE_6_PAYMENT_NOTES, true);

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
    drawPara('The schedule shall commence after receipt of the required advance payment, final technical approval and confirmation of site readiness, as applicable.');
    drawPara('Delays arising from incomplete civil work, unavailable electrical supply, delayed customer approvals, payment defaults or circumstances beyond reasonable control may require a revised schedule.');

    drawClauseHeading('8. CUSTOMER RESPONSIBILITIES');
    drawPara('The customer shall:');
    drawList(LCW_WCA_CLAUSE_8_CUSTOMER_RESP, true);
    drawPara('The responsibilities shall be verified through Annexure E.');

    drawClauseHeading('9. LCW RESPONSIBILITIES');
    drawPara('LCW shall:');
    drawList(LCW_WCA_CLAUSE_9_LCW_RESP, true);

    drawClauseHeading('10. EXCLUSIONS');
    drawPara('Unless specifically included in the approved quotation, the following shall be excluded:');
    drawList(LCW_WCA_CLAUSE_10_EXCLUSIONS);

    drawClauseHeading('11. ADDITIONAL WORK AND VARIATIONS');
    drawPara('Any changes to the original scope shall be recorded through an approved variation order. Examples include:');
    drawList(LCW_WCA_CLAUSE_11_VARIATION_EXAMPLES);
    drawPara('The variation order shall mention the additional scope, price, taxes and schedule impact. No additional charge shall be treated as approved without documented customer authorization.');

    drawClauseHeading('12. INSTALLATION AND COMMISSIONING');
    drawPara('Installation shall be carried out by suitably qualified personnel. Before handover:');
    drawList(LCW_WCA_CLAUSE_12_COMMISSIONING_STEPS, true);

    drawClauseHeading('13. PROJECT-SPECIFIC WARRANTY');
    drawPara('Warranty shall be governed by the separate Warranty Schedule in Annexure G. The following shall be completed for every project:');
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
    drawPara(
      'Warranty duration and coverage shall not be assumed to be identical for all projects. Unless expressly included, warranty does not cover damage arising from misuse, negligence, unauthorized repair, unauthorized modifications, accidents, water ingress, abnormal power conditions or other excluded external causes. Consumables and normal wear-and-tear items may be excluded according to the signed warranty schedule.',
    );

    drawClauseHeading('14. ANNUAL MAINTENANCE CONTRACT');
    drawPara('Following warranty expiry, the customer may enter into a separate AMC agreement. Available options:');
    drawList(LCW_WCA_CLAUSE_14_AMC_OPTIONS);
    drawPara('The AMC shall specify service frequency, response arrangements, covered parts, exclusions, service charges and duration.');

    drawClauseHeading('15. SAFETY RESPONSIBILITIES');
    drawPara('The customer shall ensure:');
    drawList(LCW_WCA_CLAUSE_15_SAFETY_ITEMS);
    drawPara('Emergency rescue procedures shall be communicated to the building management.');

    drawClauseHeading('16. DELAYS AND FORCE MAJEURE');
    drawPara('Neither party shall be held responsible for qualifying delays caused by events beyond reasonable control, including natural disasters, government restrictions, transport disruptions, major supply-chain interruptions, strikes or other qualifying events. The affected party shall notify the other party and cooperate to minimize the impact.');

    drawClauseHeading('17. LIABILITY AND INSURANCE');
    drawPara('Each party shall be responsible for its respective contractual and statutory obligations. The Company shall take reasonable precautions during installation and maintain applicable insurance as required by law and the agreed project scope. Liability shall be determined according to applicable law and the circumstances of the loss. Nothing in this agreement shall exclude liability that cannot legally be excluded.');

    drawClauseHeading('18. HANDOVER AND ACCEPTANCE');
    drawPara('Following installation and successful completion of required tests, LCW shall arrange formal handover. Handover documents may include:');
    drawList(LCW_WCA_CLAUSE_18_HANDOVER_DOCS);
    drawPara('Any outstanding defects shall be recorded in a punch list with agreed rectification dates.');

    drawClauseHeading('19. CANCELLATION AND TERMINATION');
    drawPara('Either party may terminate the agreement for a material breach by the other party if the breach is not rectified within the agreed written notice period. If the customer cancels the project:');
    drawList(LCW_WCA_CLAUSE_19_CANCELLATION_STEPS, true);

    drawClauseHeading('20. DISPUTES AND JURISDICTION');
    drawPara(`Both parties shall attempt to resolve disputes through mutual discussion. If unresolved, the parties may pursue mediation or other remedies available under applicable law. Subject to applicable law, courts having jurisdiction over ${data.jurisdictionLocation} shall have jurisdiction over disputes arising from this agreement.`);

    drawClauseHeading('21. DOCUMENT PRIORITY AND AMENDMENTS');
    drawPara('The agreement shall be read with the following documents:');
    drawList(LCW_WCA_CLAUSE_21_PRIORITY_DOCS, true);
    drawPara('Amendments must be recorded in writing and signed by authorized representatives of both parties.');

    drawClauseHeading('22. FINAL DECLARATION');
    drawPara('Both parties confirm that they have reviewed the contract, quotation, technical specifications, commercial terms, responsibilities and exclusions. Both parties agree to comply with the mutually accepted conditions. This agreement becomes effective on execution by both parties.');

    // Signatures & Witnesses
    const sigH = 128;
    const witH = 74;
    ensureSpace(sigH + witH + 16);
    const sigY = doc.y;
    const halfW = CONTENT_W / 2;
    doc.save();
    doc.rect(MARGIN_X, sigY, CONTENT_W, 20).fill(ICE_BG);
    doc.lineWidth(0.5).rect(MARGIN_X, sigY, CONTENT_W, sigH).stroke(BORDER);
    doc.moveTo(MARGIN_X + halfW, sigY).lineTo(MARGIN_X + halfW, sigY + sigH).stroke(BORDER);
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('CUSTOMER ACCEPTANCE', MARGIN_X + 8, sigY + 6)
      .text('FOR LIFTCRAFTWORKS (LCW)', MARGIN_X + halfW + 8, sigY + 6);

    const custRep = data.customerAcceptance.representativeName || '______________________';
    const lcwRep =
      data.lcwAcceptance.representativeName ||
      input.paymentSnapshot?.authorizedSignatoryName ||
      '______________________';
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text('Customer / Authorized Representative:', MARGIN_X + 8, sigY + 26)
      .font('Helvetica')
      .text(cleanWinAnsi(custRep), MARGIN_X + 8, sigY + 38)
      .font('Helvetica-Bold')
      .text(`Designation: ${cleanWinAnsi(data.customerAcceptance.designation || '______________________')}`, MARGIN_X + 8, sigY + 56)
      .text(`Signature: ${cleanWinAnsi(data.customerAcceptance.signatureLabel || '______________________')}`, MARGIN_X + 8, sigY + 74)
      .text(`Company Seal: ${cleanWinAnsi(data.customerAcceptance.companySealLabel || '______________________')}`, MARGIN_X + 8, sigY + 92)
      .text(`Date: ${cleanWinAnsi(data.customerAcceptance.date || '______________________')}`, MARGIN_X + 8, sigY + 110);

    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text('Authorized Representative:', MARGIN_X + halfW + 8, sigY + 26)
      .font('Helvetica')
      .text(cleanWinAnsi(lcwRep), MARGIN_X + halfW + 8, sigY + 38)
      .font('Helvetica-Bold')
      .text(`Designation: ${cleanWinAnsi(data.lcwAcceptance.designation || '______________________')}`, MARGIN_X + halfW + 8, sigY + 56)
      .text(`Signature: ${cleanWinAnsi(data.lcwAcceptance.signatureLabel || '______________________')}`, MARGIN_X + halfW + 8, sigY + 74)
      .text(`Company Seal: ${cleanWinAnsi(data.lcwAcceptance.companySealLabel || '______________________')}`, MARGIN_X + halfW + 8, sigY + 92)
      .text(`Date: ${cleanWinAnsi(data.lcwAcceptance.date || '______________________')}`, MARGIN_X + halfW + 8, sigY + 110);

    if (input.signatureBuf) {
      try {
        doc.image(input.signatureBuf, MARGIN_X + halfW + 78, sigY + 62, { fit: [80, 24] });
      } catch {
        // Ignore decode issues
      }
    }
    if (input.sealBuf) {
      try {
        doc.image(input.sealBuf, MARGIN_X + CONTENT_W - 46, sigY + 80, { fit: [36, 36] });
      } catch {
        // Ignore decode issues
      }
    }
    doc.restore();
    doc.y = sigY + sigH + 10;

    const witY = doc.y;
    doc.save();
    doc.rect(MARGIN_X, witY, CONTENT_W, 18).fill(ICE_BG);
    doc.lineWidth(0.5).rect(MARGIN_X, witY, CONTENT_W, witH).stroke(BORDER);
    doc.moveTo(MARGIN_X + halfW, witY).lineTo(MARGIN_X + halfW, witY + witH).stroke(BORDER);
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(8.4)
      .text('WITNESS 1', MARGIN_X + 8, witY + 5)
      .text('WITNESS 2', MARGIN_X + halfW + 8, witY + 5);
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(`Name: ${cleanWinAnsi(data.witness1.name || '______________________')}`, MARGIN_X + 8, witY + 24)
      .text(`Address: ${cleanWinAnsi(data.witness1.address || '______________________')}`, MARGIN_X + 8, witY + 40)
      .text(`Signature: ${cleanWinAnsi(data.witness1.signatureLabel || '______________________')}`, MARGIN_X + 8, witY + 56)
      .text(`Name: ${cleanWinAnsi(data.witness2.name || '______________________')}`, MARGIN_X + halfW + 8, witY + 24)
      .text(`Address: ${cleanWinAnsi(data.witness2.address || '______________________')}`, MARGIN_X + halfW + 8, witY + 40)
      .text(`Signature: ${cleanWinAnsi(data.witness2.signatureLabel || '______________________')}`, MARGIN_X + halfW + 8, witY + 56);
    doc.restore();
    doc.y = witY + witH + 12;

    // =========================================================================
    // PART II - ANNEXURES A THROUGH J
    // =========================================================================
    drawPartBanner('PART II - CONTRACT ANNEXURES');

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
    drawSignBar(
      `Technical Approval - Customer: ${data.annexureA.customerSignature || '______________'}   LCW: ${data.annexureA.lcwRepresentative || '______________'}`,
      `Date: ${data.annexureA.approvalDate || '____________'}`,
    );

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
    drawPara('Attachments:', 9, INK, 3);
    drawList(data.annexureB.attachments);
    drawPara('Customer approval of drawings is mandatory before final manufacturing or material procurement where applicable.');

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
      8,
    );
    drawPara('Final approved brands and models shall be binding for the agreed scope, subject to documented change approval.');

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
          cells: [r.stage, r.amount ? formatAmt(r.amount) : 'Rs. [        ]', r.dueDate, r.status],
        })),
        {
          cells: ['Total', data.annexureD.totalAmount ? formatAmt(data.annexureD.totalAmount) : 'Rs. [        ]', '', ''],
          highlight: true,
          boldCells: [0, 1],
        },
      ],
    );
    drawPara(`Receipt Number: ${data.annexureD.receiptNumber}   |   Outstanding Balance: ${formatAmt(data.annexureD.outstandingBalance, '[Amount]')}`, 8.8, INK, 8);

    drawClauseHeading('ANNEXURE E - CUSTOMER SITE READINESS CHECKLIST');
    drawTable(
      [
        { label: 'Site Requirement', width: 225 },
        { label: 'Responsibility', width: 140 },
        { label: 'Status', width: CONTENT_W - 365 },
      ],
      data.annexureE.items.map((it) => ({ cells: [it.requirement, it.responsibility, it.status] })),
    );
    drawSignBar(
      `Site Inspection: ${data.annexureE.siteInspectionDate}  |  Approved by LCW: ${data.annexureE.siteApprovedByLcw}`,
      `Customer Ack: ${data.annexureE.customerAcknowledgement || '____________'}`,
    );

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
        cells: [it.item, it.originalScope, it.revisedScope, it.additionalCost ? formatAmt(it.additionalCost) : 'Rs. [        ]'],
      })),
    );
    drawTable(
      [
        { label: 'Financial & Schedule Summary', width: 205 },
        { label: 'Details', width: CONTENT_W - 205 },
      ],
      [
        { cells: ['Original Contract Amount', formatAmt(data.annexureF.originalContractAmount, '[Amount]')], boldCells: [0] },
        { cells: ['Additional Amount', formatAmt(data.annexureF.additionalAmount, '[Amount]')], boldCells: [0] },
        { cells: ['Revised Contract Amount', formatAmt(data.annexureF.revisedContractAmount, '[Amount]')], highlight: true, boldCells: [0, 1] },
        { cells: ['Schedule Impact', data.annexureF.scheduleImpact], boldCells: [0] },
      ],
    );
    drawSignBar(
      `Customer Approval: ${data.annexureF.customerApproval || '____________________'}`,
      `LCW Approval: ${data.annexureF.lcwApproval || '____________________'}`,
    );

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
    drawPara('WARRANTY COVERAGE', 9, NAVY, 3);
    drawTable(
      [
        { label: 'Equipment', width: 175 },
        { label: 'Warranty Duration', width: 140 },
        { label: 'Coverage', width: CONTENT_W - 315 },
      ],
      data.annexureG.coverageRows.map((row) => ({ cells: [row.equipment, row.warrantyDuration, row.coverage], boldCells: [0] })),
    );
    drawPara("All coverage shall follow the applicable manufacturer warranty and LCW's signed project warranty terms.");
    drawSignBar(
      `Customer Signature: ${data.annexureG.customerSignature || '____________________'}`,
      `LCW Signature: ${data.annexureG.lcwSignature || '____________________'}`,
    );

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
      data.annexureH.inspectionItems.map((it) => ({ cells: [it.item, it.result, it.remarks] })),
    );
    drawSignBar(
      `Final Commissioning Status: ${data.annexureH.finalCommissioningStatus}  |  Tech Rep: ${data.annexureH.authorizedTechnicalRepresentative || '____________'}`,
      `Date: ${data.annexureH.reportDate || '____________'}`,
    );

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
    drawPara('Documents handed over:', 9, INK, 3);
    drawList(data.annexureI.documentsHandedOver);
    drawPara('Outstanding items, if any:', 9, INK, 2);
    drawPara(data.annexureI.outstandingItems, 8.7, BODY, 4);
    drawPara('Customer confirms receipt of the above documents and acceptance of the handover subject to the recorded outstanding items.');
    drawSignBar(
      `Customer Signature: ${data.annexureI.customerSignature || '________________'}  Date: ${data.annexureI.handoverDate || '________'}`,
      `LCW Representative: ${data.annexureI.lcwRepresentativeSignature || '________________'}`,
    );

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
        { cells: ['AMC Amount', formatAmt(data.annexureJ.amcAmount, '[Amount]')], boldCells: [0] },
        { cells: ['Service Frequency', data.annexureJ.serviceFrequency], boldCells: [0] },
        { cells: ['Emergency Contact', data.annexureJ.emergencyContact], boldCells: [0] },
      ],
    );
    drawPara('Service coverage and exclusions:', 9, INK, 2);
    drawPara(data.annexureJ.serviceCoverageAndExclusions, 8.7, BODY, 4);
    drawSignBar(
      `Customer Signature: ${data.annexureJ.customerSignature || '____________________'}`,
      `LCW Signature: ${data.annexureJ.lcwSignature || '____________________'}`,
    );

    // END BANNER
    ensureSpace(84);
    const ey = doc.y;
    doc.save();
    doc.lineWidth(1.5).moveTo(MARGIN_X, ey).lineTo(PAGE_W - MARGIN_X, ey).stroke(NAVY);
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('END OF WORKS CONTRACT AGREEMENT', MARGIN_X, ey + 9, { width: CONTENT_W, align: 'center' })
      .fontSize(9.2)
      .text(cleanWinAnsi(companyName), MARGIN_X, ey + 23, { width: CONTENT_W, align: 'center' });
    doc
      .fillColor(BODY)
      .font('Helvetica')
      .fontSize(8.2)
      .text('Elevator Solutions  |  Supply  |  Installation  |  Modernization  |  Maintenance', MARGIN_X, ey + 37, { width: CONTENT_W, align: 'center' })
      .text(`Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, ey + 49, { width: CONTENT_W, align: 'center' });
    doc
      .fillColor(MUTED)
      .font('Helvetica-Oblique')
      .fontSize(7.8)
      .text('All project-specific values must be completed and approved before execution.', MARGIN_X, ey + 62, { width: CONTENT_W, align: 'center' });
    doc.lineWidth(1.5).moveTo(MARGIN_X, ey + 75).lineTo(PAGE_W - MARGIN_X, ey + 75).stroke(NAVY);
    doc.restore();

    // Stamp page footer with Page X of Y
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.save();
      doc.lineWidth(0.5).moveTo(MARGIN_X, FOOTER_Y).lineTo(PAGE_W - MARGIN_X, FOOTER_Y).stroke(BORDER);
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(7.6)
        .text(
          `${cleanWinAnsi(companyName)} - Elevator Works Contract Agreement (${cleanWinAnsi(data.documentControl.agreementNumber)})`,
          MARGIN_X,
          FOOTER_Y + 7,
          { width: CONTENT_W - 90, lineBreak: false },
        );
      doc
        .font('Helvetica-Bold')
        .text(`Page ${i + 1} of ${range.count}`, PAGE_W - MARGIN_X - 85, FOOTER_Y + 7, {
          width: 85,
          align: 'right',
          lineBreak: false,
        });
      doc.restore();
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
