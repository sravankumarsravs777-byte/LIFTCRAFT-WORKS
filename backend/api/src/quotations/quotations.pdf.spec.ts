import {
  BusinessDivision,
  GstSupplyType,
  QuotationItemType,
  computeDocumentPricing,
} from '@lcw/shared';
import { extractPdfReadableText } from '../common/pdf/pdf-test.util';
import { generatePremiumQuotationPdf } from './quotation-pdf';

describe('NestJS Premium Quotation A4 PDF Generator', () => {
  it('generates valid A4 PDF with G+3 6-person SS304 specs, CGST+SGST totals & custom payment milestones', async () => {
    const pricing = computeDocumentPricing({
      items: [
        {
          itemType: QuotationItemType.MATERIAL,
          description: 'Passenger Elevator Unit (6 Persons / 408 kg, SS 304 Hairline)',
          hsnSac: '84281011',
          quantity: 1,
          unit: 'Unit',
          unitPrice: 750000,
        },
        {
          itemType: QuotationItemType.SERVICE,
          description: 'Installation, Testing & Commissioning at Site',
          hsnSac: '995469',
          quantity: 1,
          unit: 'Job',
          unitPrice: 75000,
        },
        {
          itemType: QuotationItemType.ADDITIONAL,
          description: 'Transportation & Unloading',
          hsnSac: '996511',
          quantity: 1,
          unit: 'Lot',
          unitPrice: 25000,
        },
      ],
      discountPercent: 10,
      gstRatePercent: 18,
      supplyType: GstSupplyType.INTRA_STATE,
      otherCharges: 15000,
      applyRoundOff: true,
    });

    const buf = await generatePremiumQuotationPdf({
      quotationNumber: 'DRAFT-PREVIEW',
      isDraft: true,
      status: 'DRAFT',
      version: 1,
      issueDate: new Date('2026-12-19'),
      validUntil: new Date('2027-01-18'),
      title: 'Supply, Installation and Commissioning of Passenger Elevator for G+3 Building',
      projectDescription: 'Commercial residential passenger elevator supply & commissioning',
      projectLocation: 'Hyderabad, Telangana',
      division: BusinessDivision.LIFTS_ELEVATORS,
      placeOfSupply: 'Telangana',
      customer: {
        name: 'Mr. Ramesh Kumar',
        companyName: 'Sri Sai Developers',
        billingAddress: 'H.No. 12-3-45, SR Nagar, Hyderabad - 500038, Telangana',
        phone: '+91 98765 43210',
        email: 'ramesh.kumar@email.com',
        gstin: '36AABCS1234F1Z5',
      },
      pricing,
      elevatorSpecs: {
        elevatorType: 'Passenger Elevator',
        buildingConfiguration: 'G + 3',
        numberOfFloors: 4,
        numberOfStops: 4,
        numberOfOpenings: 4,
        capacity: '6 Persons / 408 kg',
        persons: 6,
        ratedLoad: '408 kg',
        speed: '1.0 m/s',
        driveSystem: 'Gearless Traction',
        machineRoomType: 'MRL - Machine Room Less',
        doorType: 'Automatic Center Opening',
        cabinMaterial: 'Stainless Steel (SS 304)',
        cabinFinish: 'Hairline Finish with Mirror Back Panel',
        flooring: 'Granite',
        powerSupply: '3 Phase, 415 V, 50 Hz',
        controller: 'Microprocessor Based (VVVF)',
      },
      safetyFeatures: [
        'Automatic Rescue Device (ARD)',
        'Overload Protection',
        'Infrared Door Sensor',
      ],
      scopeOfSupply: [
        'Supply of elevator, controller and accessories',
        'Installation and commissioning at site',
      ],
      paymentMilestones: [
        { label: 'Booking Token', percentage: 25, description: 'On PO' },
        { label: 'Material Dispatch', percentage: 50, description: 'Prior to dispatch' },
        { label: 'Handover', percentage: 25, description: 'Post commissioning' },
      ],
      warranty: { period: '12 Months from commissioning' },
      amc: { optional: true, annualCharges: 36000 },
      deliverySchedule: {
        estimatedDelivery: '4 - 6 Weeks',
        installationDuration: '1 - 2 Weeks',
      },
      termsAndConditions: [
        'Civil shaft and pit works are in customer scope.',
        'Quotation valid for 30 days.',
      ],
      signatory: {
        authorizedPerson: 'Rohan Sharma',
        authorizedDesignation: 'Commercial Director',
      },
    });

    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.toString('latin1')).toContain('[0 0 595.28 841.89]');

    const text = extractPdfReadableText(buf);
    expect(text).toContain('LIFTCRAFTWORKS');
    expect(text).toContain('Mr. Ramesh Kumar');
    expect(text).toContain('G + 3');
    expect(text).toContain('6 Persons');
    expect(text).toContain('Stainless Steel (SS 304)');
    expect(text).toContain('Booking Token');
    expect(text).toContain('25%');
    expect(text).toContain('9,20,400.00');
    expect(text).toContain('Page 1 of');
  });

  it('paginates cleanly across multiple pages for many items & long descriptions with IGST', async () => {
    const pricing = computeDocumentPricing({
      items: Array.from({ length: 24 }, (_, idx) => ({
        itemType: idx % 2 === 0 ? QuotationItemType.MATERIAL : QuotationItemType.SERVICE,
        description: `Unit #${idx + 1} Heavy-duty elevator subsystem assembly with galvanized guide rails, counterweights, overshoot governor, and full commissioning calibration`,
        hsnSac: '84281011',
        quantity: 2,
        unit: 'Set',
        unitPrice: 12500,
      })),
      gstRatePercent: 18,
      supplyType: GstSupplyType.INTER_STATE,
    });

    const buf = await generatePremiumQuotationPdf({
      quotationNumber: 'LCW-QUO-0124',
      isDraft: false,
      status: 'SENT',
      version: 2,
      issueDate: new Date('2026-12-19'),
      title: 'Multi-Elevator Supply & Commissioning',
      division: BusinessDivision.LIFTS_ELEVATORS,
      customer: {
        name: 'Apollo Builders',
        billingAddress: 'Bengaluru, Karnataka',
      },
      pricing,
      termsAndConditions: ['Inter-state IGST 18% extra as applicable.'],
    });

    const text = extractPdfReadableText(buf);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(text).toContain('LCW-QUO-0124');
    expect(text).toContain('Page 1 of');
    expect(text).toContain('Page 2 of');
    expect(text).toContain('IGST');
  });

  it('generates department-specific CCTV and Electrical quotations with technical specs', async () => {
    const cctvPricing = computeDocumentPricing({
      items: [
        {
          itemType: QuotationItemType.MATERIAL,
          description: '8-Channel 4MP IP CCTV Camera & NVR Package',
          hsnSac: '85258900',
          quantity: 1,
          unit: 'System',
          unitPrice: 68000,
        },
      ],
      gstRatePercent: 18,
      supplyType: GstSupplyType.INTRA_STATE,
    });

    const cctvBuf = await generatePremiumQuotationPdf({
      quotationNumber: 'LCW-QUO-CCTV-001',
      isDraft: false,
      status: 'SENT',
      version: 1,
      issueDate: new Date('2026-12-21'),
      title: 'Office IP CCTV Surveillance Setup',
      division: BusinessDivision.CCTV_SECURITY,
      customer: { name: 'Orbit Offices', billingAddress: 'Hyderabad' },
      pricing: cctvPricing,
      cctvSpecs: {
        systemType: 'IP CCTV',
        cameraQuantity: '8 Cameras',
        cameraResolution: '4 MP',
        dvrNvr: 'Hikvision 8-Ch NVR',
        hardDisk: '2 TB Surveillance HDD',
      },
      termsAndConditions: ['Valid for 30 days.'],
    });
    const cctvTxt = extractPdfReadableText(cctvBuf);
    expect(cctvTxt).toContain('CCTV & SECURITY SYSTEMS');
    expect(cctvTxt).toContain('8 Cameras');
    expect(cctvTxt).toContain('Hikvision 8-Ch NVR');

    const elecPricing = computeDocumentPricing({
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: 'Three Phase LT Distribution Panel & FRLS Wiring',
          hsnSac: '85371000',
          quantity: 1,
          unit: 'Lot',
          unitPrice: 145000,
        },
      ],
      gstRatePercent: 18,
      supplyType: GstSupplyType.INTRA_STATE,
    });

    const elecBuf = await generatePremiumQuotationPdf({
      quotationNumber: 'LCW-QUO-ELEC-001',
      isDraft: false,
      status: 'SENT',
      version: 1,
      issueDate: new Date('2026-12-21'),
      title: 'Commercial Three-Phase Electrical Works',
      division: BusinessDivision.ELECTRICAL,
      customer: { name: 'Orbit Offices', billingAddress: 'Hyderabad' },
      pricing: elecPricing,
      electricalSpecs: {
        supplyType: 'Three Phase',
        connectedLoad: '25 kW',
        cableMaterial: 'FRLS Copper',
        distributionPanel: 'MDP / SDP Panel',
      },
      termsAndConditions: ['Valid for 30 days.'],
    });
    const elecTxt = extractPdfReadableText(elecBuf);
    expect(elecTxt).toContain('ELECTRICAL SERVICES');
    expect(elecTxt).toContain('25 kW');
    expect(elecTxt).toContain('FRLS Copper');
  });
});
