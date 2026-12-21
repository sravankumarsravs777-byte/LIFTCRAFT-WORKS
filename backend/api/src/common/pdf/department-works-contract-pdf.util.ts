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
import PDFDocument from 'pdfkit';
import type { ResolvedPdfPaymentSnapshot } from '../../settings/settings.service';

export interface NestDeptWorksContractInput {
  division: BusinessDivision;
  documentNumber: string;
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
    const c = cleanWinAnsi(val).trim();
    return c.startsWith('Rs.') ? c : `Rs. ${c}`;
  }
  return `Rs. ${fallback}`;
}

interface ColSpec {
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export async function renderDepartmentWorksContractPdf(
  input: NestDeptWorksContractInput,
): Promise<Buffer> {
  const isCctv = input.division === BusinessDivision.CCTV_SECURITY;
  const companyName = 'LIFTCRAFTWORKS (LCW)';
  const companyOffice = LCW_BRAND.CONTACT.OFFICE_ADDRESS;
  const companyPhone = LCW_BRAND.CONTACT.MOBILE_DISPLAY;
  const companyEmail = LCW_BRAND.CONTACT.EMAIL;
  const companyWebsite = LCW_BRAND.DOMAINS.WEBSITE;
  const deptLabel = isCctv ? 'CCTV & Security Systems' : 'Electrical Services';
  const docTitle = isCctv
    ? 'CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT'
    : 'ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT';

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: TOP_Y, bottom: 20, left: MARGIN_X, right: MARGIN_X },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: `${docTitle} - ${input.documentNumber}`,
        Author: companyName,
        Subject: input.documentNumber,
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

    const drawClauseHeading = (title: string) => {
      ensureSpace(32);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, 3, 15).fill(NAVY);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10.5).text(cleanWinAnsi(title), MARGIN_X + 9, y + 2, { width: CONTENT_W - 12 });
      doc.restore();
      doc.y = y + 21;
    };

    const drawBanner = (title: string) => {
      ensureSpace(34);
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, 22).fill(NAVY);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text(cleanWinAnsi(title), MARGIN_X + 10, y + 6, { width: CONTENT_W - 20 });
      doc.restore();
      doc.y = y + 30;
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
      cols: ColSpec[],
      rows: Array<{ cells: string[]; highlight?: boolean; boldCells?: number[] }>,
    ) => {
      const fontSize = 8.3;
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
            doc.text(cleanWinAnsi(col.label), cx + 6, hy + 6, { width: col.width - 12, align: col.align || 'left' });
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
          const ch = doc.heightOfString(cleanWinAnsi(row.cells[cIdx] ?? ''), { width: col.width - 12 });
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
        if (row.highlight) doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill(ICE_BG);
        else if (rIdx % 2 === 1) doc.rect(MARGIN_X, ry, CONTENT_W, rowH).fill(SOFT_BG);
        doc.lineWidth(0.5).rect(MARGIN_X, ry, CONTENT_W, rowH).stroke(BORDER);
        let vx = MARGIN_X;
        for (let i = 0; i < cols.length - 1; i += 1) {
          vx += cols[i].width;
          doc.moveTo(vx, ry).lineTo(vx, ry + rowH).stroke(BORDER);
        }
        let cx = MARGIN_X;
        cols.forEach((col, cIdx) => {
          const isBold = Boolean(row.highlight) || Boolean(row.boldCells?.includes(cIdx));
          doc.fillColor(INK).font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize).text(cleanWinAnsi(row.cells[cIdx] ?? ''), cx + 6, ry + 4.5, { width: col.width - 12, align: col.align || 'left' });
          cx += col.width;
        });
        doc.restore();
        doc.y = ry + rowH;
      });
      doc.y += 8;
    };

    const drawSignatureGrid = (leftTitle: string, leftRows: string[], rightTitle: string, rightRows: string[]) => {
      const sigH = 128;
      ensureSpace(sigH + 12);
      const y = doc.y;
      const half = CONTENT_W / 2;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, 20).fill(ICE_BG);
      doc.lineWidth(0.5).rect(MARGIN_X, y, CONTENT_W, sigH).stroke(BORDER);
      doc.moveTo(MARGIN_X + half, y).lineTo(MARGIN_X + half, y + sigH).stroke(BORDER);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.5).text(cleanWinAnsi(leftTitle), MARGIN_X + 8, y + 6).text(cleanWinAnsi(rightTitle), MARGIN_X + half + 8, y + 6);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.2);
      leftRows.forEach((r, idx) => doc.text(cleanWinAnsi(r), MARGIN_X + 8, y + 26 + idx * 19));
      rightRows.forEach((r, idx) => doc.text(cleanWinAnsi(r), MARGIN_X + half + 8, y + 26 + idx * 19));
      if (input.signatureBuf) {
        try {
          doc.image(input.signatureBuf, MARGIN_X + half + 86, y + 62, { fit: [80, 24] });
        } catch {
          // ignore
        }
      }
      if (input.sealBuf) {
        try {
          doc.image(input.sealBuf, MARGIN_X + CONTENT_W - 46, y + 80, { fit: [36, 36] });
        } catch {
          // ignore
        }
      }
      doc.restore();
      doc.y = y + sigH + 10;
    };

    const drawEndBanner = () => {
      ensureSpace(56);
      const y = doc.y;
      doc.save();
      doc.lineWidth(1.5).moveTo(MARGIN_X, y).lineTo(PAGE_W - MARGIN_X, y).stroke(NAVY);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.6).text('END OF AGREEMENT - LIFTCRAFTWORKS', MARGIN_X, y + 10, { width: CONTENT_W, align: 'center' });
      doc.fillColor(BODY).font('Helvetica').fontSize(8.2).text(`Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, y + 25, { width: CONTENT_W, align: 'center' });
      doc.lineWidth(1.5).moveTo(MARGIN_X, y + 44).lineTo(PAGE_W - MARGIN_X, y + 44).stroke(NAVY);
      doc.restore();
    };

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
      if (input.customer?.billingAddress && data.customerDetails.projectAddress === '[Address]') data.customerDetails.projectAddress = input.customer.billingAddress;
      if (input.customer?.phone && data.customerDetails.mobile === '[Number]') data.customerDetails.mobile = input.customer.phone;
      if (input.customer?.email && data.customerDetails.email === '[Email]') data.customerDetails.email = input.customer.email;
      if (input.customer?.gstin && data.customerDetails.gstin === '[If Applicable]') data.customerDetails.gstin = input.customer.gstin;
      if (input.project?.projectName && data.projectDetails.projectName === '[Name]') data.projectDetails.projectName = input.project.projectName;
      if (input.project?.projectLocation && data.projectDetails.projectLocation === '[Address]') data.projectDetails.projectLocation = input.project.projectLocation;
      if (input.financialSummary && (input.financialSummary.grandTotal || 0) > 0 && data.contractValue.totalContractValue === 0) {
        const fs = input.financialSummary;
        data.contractValue.basicAmount = Number(fs.subtotal || 0);
        data.contractValue.discount = Number(fs.discountAmount || 0);
        data.contractValue.gst = Number(fs.cgstAmount || 0) + Number(fs.sgstAmount || 0) + Number(fs.igstAmount || 0);
        data.contractValue.additionalCharges = Number(fs.otherCharges || 0);
        data.contractValue.totalContractValue = Number(fs.grandTotal || 0);
        data.contractValue.amountInWords = amountInWordsInr(data.contractValue.totalContractValue);
      }

      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(17).text(companyName, MARGIN_X, TOP_Y);
      doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(11.5).text(docTitle, MARGIN_X, TOP_Y + 21);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.2).text(`Department: ${deptLabel}  |  Agreement Code: ${cleanWinAnsi(data.agreementCode)}`, MARGIN_X, TOP_Y + 37);
      doc.font('Helvetica').text(`Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, TOP_Y + 50).text(`Office: ${cleanWinAnsi(companyOffice)}`, MARGIN_X, TOP_Y + 62);
      doc.lineWidth(1.5).moveTo(MARGIN_X, TOP_Y + 76).lineTo(PAGE_W - MARGIN_X, TOP_Y + 76).stroke(NAVY);
      doc.y = TOP_Y + 86;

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
          `Authorized Representative: ${data.lcwSignatory.representative || input.paymentSnapshot?.authorizedSignatoryName || '______________________'}`,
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
      const data: ElectricalWorksContractData = mergeElectricalWorksContractData(
        createDefaultElectricalWorksContractData(),
        (input.contractData || {}) as Partial<ElectricalWorksContractData>,
      );
      if (!data.agreementCode || data.agreementCode === 'LCW/ELEC/WCA/2026/0001') {
        data.agreementCode = input.documentNumber || data.agreementCode;
      }
      if (input.customer?.name && data.customerDetails.customerName === '[Name]') data.customerDetails.customerName = input.customer.name;
      if (input.customer?.companyName && data.customerDetails.companyOrganization === '[Name]') data.customerDetails.companyOrganization = input.customer.companyName;
      if (input.customer?.billingAddress && data.customerDetails.projectAddress === '[Address]') data.customerDetails.projectAddress = input.customer.billingAddress;
      if (input.customer?.phone && data.customerDetails.mobile === '[Number]') data.customerDetails.mobile = input.customer.phone;
      if (input.customer?.email && data.customerDetails.email === '[Email]') data.customerDetails.email = input.customer.email;
      if (input.customer?.gstin && data.customerDetails.gstin === '[If Applicable]') data.customerDetails.gstin = input.customer.gstin;
      if (input.project?.projectName && data.projectDetails.projectName === '[Name]') data.projectDetails.projectName = input.project.projectName;
      if (input.project?.projectLocation && data.projectDetails.projectLocation === '[Address]') data.projectDetails.projectLocation = input.project.projectLocation;
      if (input.financialSummary && (input.financialSummary.grandTotal || 0) > 0 && data.contractValue.totalContractValue === 0) {
        const fs = input.financialSummary;
        data.contractValue.basicAmount = Number(fs.subtotal || 0);
        data.contractValue.discount = Number(fs.discountAmount || 0);
        data.contractValue.gst = Number(fs.cgstAmount || 0) + Number(fs.sgstAmount || 0) + Number(fs.igstAmount || 0);
        data.contractValue.additionalApprovedCharges = Number(fs.otherCharges || 0);
        data.contractValue.totalContractValue = Number(fs.grandTotal || 0);
        data.contractValue.amountInWords = amountInWordsInr(data.contractValue.totalContractValue);
      }

      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(17).text(companyName, MARGIN_X, TOP_Y);
      doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(11.5).text(docTitle, MARGIN_X, TOP_Y + 21);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.2).text(`Department: ${deptLabel}  |  Agreement Code: ${cleanWinAnsi(data.agreementCode)}`, MARGIN_X, TOP_Y + 37);
      doc.font('Helvetica').text(`Website: ${companyWebsite}  |  Email: ${companyEmail}  |  Mobile: ${companyPhone}`, MARGIN_X, TOP_Y + 50).text(`Office: ${cleanWinAnsi(companyOffice)}`, MARGIN_X, TOP_Y + 62);
      doc.lineWidth(1.5).moveTo(MARGIN_X, TOP_Y + 76).lineTo(PAGE_W - MARGIN_X, TOP_Y + 76).stroke(NAVY);
      doc.y = TOP_Y + 86;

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
          `Authorized Representative: ${data.lcwSignatory.authorizedRepresentative || input.paymentSnapshot?.authorizedSignatoryName || '______________________'}`,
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

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.save();
      doc.lineWidth(0.5).moveTo(MARGIN_X, FOOTER_Y).lineTo(PAGE_W - MARGIN_X, FOOTER_Y).stroke(BORDER);
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.6).text(`${companyName} - ${deptLabel} Works Contract Agreement`, MARGIN_X, FOOTER_Y + 7, { width: CONTENT_W - 90, lineBreak: false });
      doc.font('Helvetica-Bold').text(`Page ${i + 1} of ${range.count}`, PAGE_W - MARGIN_X - 85, FOOTER_Y + 7, { width: 85, align: 'right', lineBreak: false });
      doc.restore();
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
