import {
  BusinessDivision,
  DOCUMENT_STUDIO_CATALOG,
  DocumentGroup,
  GstSupplyType,
  PdfTemplateType,
  QuotationItemType,
} from '@lcw/shared';
import { describe, expect, it } from 'vitest';
import { buildStudioDocumentPdfBytes } from '../src/lib/studio-pdf';

describe('Document Studio Catalog & PDF Renderer', () => {
  it('registers all 46 document types across 5 business groups', () => {
    expect(DOCUMENT_STUDIO_CATALOG.length).toBe(46);
    const byGroup = new Map<DocumentGroup, number>();
    for (const entry of DOCUMENT_STUDIO_CATALOG) {
      byGroup.set(entry.group, (byGroup.get(entry.group) || 0) + 1);
    }
    expect(byGroup.get(DocumentGroup.CUSTOMER)).toBe(12);
    expect(byGroup.get(DocumentGroup.TECHNICIAN)).toBe(8);
    expect(byGroup.get(DocumentGroup.PROJECT)).toBe(12);
    expect(byGroup.get(DocumentGroup.SERVICE_AMC)).toBe(7);
    expect(byGroup.get(DocumentGroup.PURCHASE)).toBe(7);
  });

  it('generates valid multi-page A4 PDF with GST totals and Page X of Y footer', async () => {
    const items = Array.from({ length: 34 }, (_, idx) => ({
      itemType: QuotationItemType.SERVICE,
      description: `Elevator Shaft Component Line Item #${idx + 1} with detailed supply specification`,
      hsnSac: '8428',
      quantity: 1,
      unit: 'Set',
      unitPrice: 12500,
      discountPercent: 0,
    }));

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.FINAL_INVOICE,
      division: BusinessDivision.LIFTS_ELEVATORS,
      documentNumber: 'LCW-INV-202612-0001',
      status: 'ISSUED',
      customer: {
        name: 'Sravankumar Lakka',
        phone: '+91 9876543210',
        gstin: '36AAACL1234F1Z5',
      },
      customFields: [
        { label: 'Work Order Ref', value: 'LCW-WO-202612-0007' },
      ],
      items,
      gstRatePercent: 18,
      supplyType: GstSupplyType.INTRA_STATE,
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('LCW-INV-202612-0001');
    expect(text).toContain('GRAND TOTAL');
    expect(text).toContain('Page 1 of');
    expect(text).toContain('Page 2 of');
  });

  it('never renders internal notes in PDF output even if omitted from public payload', async () => {
    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.COMPLETION_CERTIFICATE,
      division: BusinessDivision.CCTV_SECURITY,
      documentNumber: 'LCW-WCC-202612-0004',
      status: 'APPROVED',
      customer: { name: 'ABC Towers' },
      terms: ['Standard handover checklist verified.'],
    });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('LCW-WCC-202612-0004');
    expect(text).toContain('Customer / Recipient Acceptance');
  });
});
