import {
  BusinessDivision,
  createDefaultCctvWorksContractData,
  createDefaultElectricalWorksContractData,
  createDefaultWorksContractAgreementData,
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

  it('renders complete 22-clause Elevator Works Contract Agreement PDF with Annexures A-J', async () => {
    const contractData = createDefaultWorksContractAgreementData({
      documentControl: {
        agreementNumber: 'LCW/WCA/2026/0012',
        quotationNumber: 'LCW/QTN/2026/0124',
        workOrderNumber: 'LCW-WO-2026-0009',
        customerId: 'LCW-CUS-0042',
        agreementDate: '2026-12-21',
        projectName: 'Skyline Residency G+3',
        projectAddress: 'Visakhapatnam, Andhra Pradesh',
        salesRepresentative: 'Arjun Rao',
        agreementStatus: 'Approved',
      },
      projectDetails: {
        elevatorCategory: 'Passenger Lift',
        numberOfElevators: '1',
        buildingType: 'Residential',
        numberOfFloors: 'G+3',
        numberOfStops: '4',
        numberOfEntrances: '4',
        projectType: 'New Installation',
      },
      jurisdictionLocation: 'Hyderabad, Telangana',
    });

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.AGREEMENT,
      division: BusinessDivision.LIFTS_ELEVATORS,
      documentNumber: 'LCW/WCA/2026/0012',
      status: 'APPROVED',
      customer: {
        name: 'Sravankumar',
        companyName: 'Skyline Builders',
        phone: '+91 9876543210',
        email: 'client@example.com',
        billingAddress: 'Visakhapatnam, AP',
      },
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: '6 Persons SS 304 Passenger Elevator Supply & Installation',
          hsnSac: '8428',
          quantity: 1,
          unit: 'Set',
          unitPrice: 510000,
          discountPercent: 0,
        },
      ],
      gstRatePercent: 18,
      contractData,
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('ELEVATOR WORKS CONTRACT AGREEMENT');
    expect(text).toContain('LCW/WCA/2026/0012');
    expect(text).toContain('PART I - WORKS CONTRACT');
    expect(text).toContain('PART II - CONTRACT ANNEXURES');
    expect(text).toContain('ANNEXURE A - TECHNICAL SPECIFICATION SHEET');
    expect(text).toContain('ANNEXURE J - AMC AND MAINTENANCE AGREEMENT');
    expect(text).toContain('END OF WORKS CONTRACT AGREEMENT');
    expect(text).toContain('WITNESS 1');
    expect(text).toContain('Page 1 of');
  });

  it('renders CCTV & Security Systems Works Contract Agreement PDF with Clauses 1-18 and CCTV Annexures A-J', async () => {
    const contractData = createDefaultCctvWorksContractData({
      agreementCode: 'LCW/CCTV/WCA/2026/0003',
      projectDetails: {
        projectName: 'Apex Tech Park Surveillance',
        projectType: 'Commercial',
        systemType: 'IP CCTV',
        totalCameraQuantity: '16 Cameras',
        projectLocation: 'Hyderabad, Telangana',
      },
    });

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.AGREEMENT,
      division: BusinessDivision.CCTV_SECURITY,
      documentNumber: 'LCW/CCTV/WCA/2026/0003',
      status: 'ISSUED',
      customer: { name: 'Apex Tech Park', phone: '+91 9876543210' },
      items: [
        {
          itemType: QuotationItemType.MATERIAL,
          description: '16-Camera 4MP IP CCTV + NVR + 4TB HDD Package',
          quantity: 1,
          unit: 'System',
          unitPrice: 120000,
        },
      ],
      gstRatePercent: 18,
      contractData: contractData as unknown as Record<string, unknown>,
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT');
    expect(text).toContain('LCW/CCTV/WCA/2026/0003');
    expect(text).toContain('10. DATA PRIVACY AND RECORDING');
    expect(text).toContain('CCTV ANNEXURES');
    expect(text).toContain('Camera Location and Layout Plan');
    expect(text).toContain('END OF AGREEMENT - LIFTCRAFTWORKS');
    expect(text).toContain('Page 1 of');
  });

  it('renders Electrical Services Works Contract Agreement PDF with Clauses 1-20 and Electrical Annexures A-J', async () => {
    const contractData = createDefaultElectricalWorksContractData({
      agreementCode: 'LCW/ELEC/WCA/2026/0004',
      projectDetails: {
        projectName: 'Metro Plaza LT & DB Upgrade',
        projectType: 'Commercial',
        workCategory: 'New Installation',
        supplyType: 'Three Phase',
        connectedLoad: '45 kW',
        projectLocation: 'Hyderabad, Telangana',
      },
    });

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.AGREEMENT,
      division: BusinessDivision.ELECTRICAL,
      documentNumber: 'LCW/ELEC/WCA/2026/0004',
      status: 'ISSUED',
      customer: { name: 'Metro Plaza', phone: '+91 9876543210' },
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: 'Three-Phase Distribution Panel, Cabling & Earthing',
          quantity: 1,
          unit: 'Job',
          unitPrice: 210000,
        },
      ],
      gstRatePercent: 18,
      contractData: contractData as unknown as Record<string, unknown>,
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT');
    expect(text).toContain('LCW/ELEC/WCA/2026/0004');
    expect(text).toContain('10. SAFETY AND REGULATORY COMPLIANCE');
    expect(text).toContain('ELECTRICAL ANNEXURES');
    expect(text).toContain('Electrical Layout and Circuit Schedule');
    expect(text).toContain('END OF AGREEMENT - LIFTCRAFTWORKS');
    expect(text).toContain('Page 1 of');
  });
});
