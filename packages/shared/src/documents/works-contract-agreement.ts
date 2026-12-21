import { amountInWordsInr } from '../validation';
import { LCW_BRAND } from '../constants/brand';

export const LCW_SUPPORTED_ELEVATOR_CATEGORIES = [
  'Passenger Lift',
  'Goods Lift',
  'Home Lift',
  'Hospital Lift',
  'Capsule Lift',
  'Car Lift',
  'Dumbwaiter Lift',
] as const;

export const LCW_WCA_CLAUSE_3_SCOPE_ITEMS = [
  'Elevator equipment and machinery.',
  'Elevator controller and electrical components.',
  'Guide rails and brackets.',
  'Suspension ropes or belts.',
  'Elevator car and cabin accessories.',
  'Landing doors and car doors.',
  'Door operating mechanisms.',
  'Safety equipment.',
  'Electrical connections within the agreed scope.',
  'Installation and erection.',
  'Testing and commissioning.',
  'Operational demonstration.',
  'Handover documentation.',
] as const;

export const LCW_WCA_CLAUSE_4_SPEC_ITEMS = [
  'Elevator capacity in persons and kilograms.',
  'Rated speed.',
  'Floors, stops and entrances.',
  'Travel height.',
  'Shaft dimensions.',
  'Pit depth.',
  'Headroom.',
  'Machine room / MRL arrangement.',
  'Motor capacity and manufacturer.',
  'Controller manufacturer and model.',
  'Door type and dimensions.',
  'Cabin material and finish.',
  'Electrical requirements.',
  'Safety accessories.',
  'Applicable technical standards (including IS 14665 / IS 17900 where applicable).',
] as const;

export const LCW_WCA_CLAUSE_6_PAYMENT_NOTES = [
  'Payments shall be made to the designated LCW bank account.',
  'Receipts shall be issued for payments received.',
  'Applicable GST invoices shall be provided.',
  'Delayed payments may result in suspension or rescheduling of work after appropriate notice.',
  'Any agreed late-payment charges shall be documented and subject to applicable law.',
] as const;

export const LCW_WCA_CLAUSE_8_CUSTOMER_RESP = [
  'Provide a properly constructed elevator shaft.',
  'Provide the required pit and headroom.',
  'Arrange machine room construction where applicable.',
  'Provide approved structural openings.',
  'Provide the required electrical supply.',
  'Arrange proper earthing and electrical protection.',
  'Provide adequate lighting and safe access.',
  'Arrange waterproofing and drainage.',
  'Provide secure material storage space.',
  'Obtain applicable building and construction permissions.',
  'Coordinate with other contractors working at the site.',
  'Provide timely approvals and technical information.',
] as const;

export const LCW_WCA_CLAUSE_9_LCW_RESP = [
  'Supply equipment included in the approved quotation.',
  'Coordinate agreed material delivery.',
  'Arrange suitably qualified installation personnel.',
  'Perform installation according to approved drawings.',
  'Carry out agreed testing.',
  'Complete commissioning subject to required approvals.',
  'Provide an operational demonstration.',
  'Provide the agreed technical and warranty documentation.',
  'Communicate material or project delays.',
  'Maintain appropriate installation and handover records.',
] as const;

export const LCW_WCA_CLAUSE_10_EXCLUSIONS = [
  'Civil construction and RCC work.',
  'Shaft construction and structural modifications.',
  'Pit waterproofing and drainage.',
  'Machine room construction.',
  'Major electrical infrastructure.',
  'Transformer and generator arrangements.',
  'Building-wide fire protection systems.',
  'Government fees and statutory charges.',
  'Painting and building finishing.',
  'Additional scaffolding or special lifting equipment.',
  'Other work not specified in the approved scope.',
] as const;

export const LCW_WCA_CLAUSE_11_VARIATION_EXAMPLES = [
  'Additional floors or stops.',
  'Capacity upgrades.',
  'Cabin size changes.',
  'Cabin material upgrades.',
  'Door type changes.',
  'Machine or controller upgrades.',
  'Additional accessories.',
  'Changes to approved drawings.',
  'Additional civil or electrical work.',
] as const;

export const LCW_WCA_CLAUSE_12_COMMISSIONING_STEPS = [
  'Equipment installation shall be inspected.',
  'Electrical and mechanical connections shall be checked.',
  'Agreed safety tests shall be conducted.',
  'Door operation and leveling shall be checked.',
  'Emergency systems shall be tested.',
  'Identified defects shall be recorded and rectified.',
  'Required statutory inspection and approvals shall be obtained before operation, as applicable.',
] as const;

export const LCW_WCA_CLAUSE_14_AMC_OPTIONS = [
  'Basic AMC.',
  'Comprehensive AMC.',
  'Preventive Maintenance.',
  'Breakdown Support.',
] as const;

export const LCW_WCA_CLAUSE_15_SAFETY_ITEMS = [
  'Authorized use of the elevator.',
  'Compliance with rated capacity.',
  'No unauthorized repairs or modifications.',
  'Prompt reporting of abnormal operation.',
  'Access for maintenance and inspection.',
  'No operation before required commissioning and approvals.',
] as const;

export const LCW_WCA_CLAUSE_18_HANDOVER_DOCS = [
  'Installation completion report.',
  'Testing and commissioning report.',
  'Technical specification sheet.',
  'Warranty certificate.',
  'Operating instructions.',
  'Maintenance instructions.',
  'Applicable statutory approval documents.',
  'Customer acceptance certificate.',
] as const;

export const LCW_WCA_CLAUSE_19_CANCELLATION_STEPS = [
  'Completed work shall be accounted for.',
  'Supplied materials shall be accounted for.',
  'Documented procurement commitments shall be considered.',
  'Lawful cancellation charges, if agreed, shall be applied.',
  'Refundable amounts shall be calculated and settled according to the contract.',
] as const;

export const LCW_WCA_CLAUSE_21_PRIORITY_DOCS = [
  'Approved quotation.',
  'Technical specification sheet.',
  'Approved layout drawings.',
  'Material and brand declaration.',
  'Payment schedule.',
  'Variation orders.',
  'Warranty schedule.',
  'Site readiness checklist.',
  'Handover report.',
  'Signed amendments.',
] as const;

export const LCW_WCA_ANNEXURE_B_ATTACHMENTS = [
  'Elevator plan.',
  'Shaft layout.',
  'Elevation drawing.',
  'Pit details.',
  'Headroom details.',
  'Machine room details, where applicable.',
  'Door opening details.',
  'Electrical arrangement.',
] as const;

export const LCW_WCA_ANNEXURE_I_DOCS = [
  'Technical specifications.',
  'Warranty certificate.',
  'Operating instructions.',
  'Maintenance guidelines.',
  'Testing report.',
  'Applicable approval documents.',
  'Emergency contact details.',
] as const;

export interface WcaDocumentControl {
  agreementNumber: string;
  quotationNumber: string;
  workOrderNumber: string;
  customerId: string;
  agreementDate: string;
  projectName: string;
  projectAddress: string;
  salesRepresentative: string;
  agreementStatus: string;
}

export interface WcaParties {
  contractorName: string;
  contractorOffice: string;
  customerName: string;
  customerCompanyName: string;
  customerAddress: string;
  customerMobile: string;
  customerEmail: string;
  customerGstin: string;
}

export interface WcaProjectDetails {
  elevatorCategory: string;
  numberOfElevators: string;
  buildingType: string;
  numberOfFloors: string;
  numberOfStops: string;
  numberOfEntrances: string;
  projectType: string;
}

export interface WcaPricingSummary {
  basicContractValue: number;
  discount: number;
  taxableAmount: number;
  gst: number;
  additionalApprovedCharges: number;
  totalContractValue: number;
  amountInWords: string;
}

export interface WcaPaymentMilestone {
  stage: string;
  percentage: string;
}

export interface WcaDeliverySchedule {
  expectedMaterialDeliveryWeeks: string;
  expectedInstallationDurationDays: string;
  expectedCommissioningDate: string;
}

export interface WcaWarrantySchedule {
  warrantyDuration: string;
  warrantyStartDate: string;
  warrantyEndDate: string;
  machineWarranty: string;
  controllerWarranty: string;
  doorSystemWarranty: string;
  otherComponentsWarranty: string;
  warrantyServiceContact: string;
}

export interface WcaSignatoryBlock {
  representativeName: string;
  designation: string;
  signatureLabel: string;
  companySealLabel: string;
  date: string;
}

export interface WcaWitnessBlock {
  name: string;
  address: string;
  signatureLabel: string;
}

export interface WcaAnnexureASpecs {
  liftCategory: string;
  capacity: string;
  ratedSpeed: string;
  floors: string;
  stops: string;
  entrances: string;
  travelHeightMm: string;
  shaftWidthMm: string;
  shaftDepthMm: string;
  pitDepthMm: string;
  headroomMm: string;
  cabinWidthMm: string;
  cabinDepthMm: string;
  cabinHeightMm: string;
  machineRoom: string;
  driveSystem: string;
  powerSupply: string;
  doorOperation: string;
  doorDimensions: string;
  cabinFinish: string;
  customerSignature: string;
  lcwRepresentative: string;
  approvalDate: string;
}

export interface WcaAnnexureBDrawings {
  drawingNumber: string;
  drawingRevision: string;
  drawingDate: string;
  attachments: string[];
}

export interface WcaAnnexureCBrandRow {
  sl: number;
  equipment: string;
  brand: string;
  model: string;
  specification: string;
}

export interface WcaAnnexureDPaymentRow {
  stage: string;
  amount: string;
  dueDate: string;
  status: string;
}

export interface WcaAnnexureESiteItem {
  requirement: string;
  responsibility: string;
  status: string;
}

export interface WcaAnnexureFVariationItem {
  item: string;
  originalScope: string;
  revisedScope: string;
  additionalCost: string;
}

export interface WcaAnnexureGWarrantyItem {
  equipment: string;
  warrantyDuration: string;
  coverage: string;
}

export interface WcaAnnexureHInspectionItem {
  item: string;
  result: string;
  remarks: string;
}

export interface WorksContractAgreementData {
  documentControl: WcaDocumentControl;
  parties: WcaParties;
  projectDetails: WcaProjectDetails;
  scopeOfWorkItems: string[];
  technicalSpecChecklist: string[];
  pricingSummary: WcaPricingSummary;
  paymentMilestones: WcaPaymentMilestone[];
  deliverySchedule: WcaDeliverySchedule;
  warrantySchedule: WcaWarrantySchedule;
  jurisdictionLocation: string;
  customerAcceptance: WcaSignatoryBlock;
  lcwAcceptance: WcaSignatoryBlock;
  witness1: WcaWitnessBlock;
  witness2: WcaWitnessBlock;
  annexureA: WcaAnnexureASpecs;
  annexureB: WcaAnnexureBDrawings;
  annexureC: WcaAnnexureCBrandRow[];
  annexureD: {
    rows: WcaAnnexureDPaymentRow[];
    totalAmount: string;
    receiptNumber: string;
    outstandingBalance: string;
  };
  annexureE: {
    items: WcaAnnexureESiteItem[];
    siteInspectionDate: string;
    siteApprovedByLcw: string;
    customerAcknowledgement: string;
  };
  annexureF: {
    variationOrderNumber: string;
    originalAgreementNumber: string;
    projectName: string;
    items: WcaAnnexureFVariationItem[];
    originalContractAmount: string;
    additionalAmount: string;
    revisedContractAmount: string;
    scheduleImpact: string;
    customerApproval: string;
    lcwApproval: string;
  };
  annexureG: {
    warrantyCertificateNumber: string;
    customerName: string;
    project: string;
    liftCategory: string;
    equipmentSerialNumber: string;
    warrantyStartDate: string;
    warrantyExpiryDate: string;
    coverageRows: WcaAnnexureGWarrantyItem[];
    customerSignature: string;
    lcwSignature: string;
  };
  annexureH: {
    projectName: string;
    installationStartDate: string;
    installationCompletionDate: string;
    testingDate: string;
    inspectionItems: WcaAnnexureHInspectionItem[];
    finalCommissioningStatus: string;
    authorizedTechnicalRepresentative: string;
    reportDate: string;
  };
  annexureI: {
    projectName: string;
    agreementNumber: string;
    elevatorCategory: string;
    installationStatus: string;
    testingStatus: string;
    documentsHandedOver: string[];
    outstandingItems: string;
    customerSignature: string;
    lcwRepresentativeSignature: string;
    handoverDate: string;
  };
  annexureJ: {
    amcNumber: string;
    customer: string;
    project: string;
    amcType: string;
    amcStartDate: string;
    amcEndDate: string;
    amcAmount: string;
    serviceFrequency: string;
    emergencyContact: string;
    serviceCoverageAndExclusions: string;
    customerSignature: string;
    lcwSignature: string;
  };
}

export function formatWorksContractNumber(
  sequenceNumber: number,
  issueDate: Date = new Date(),
  padLength = 4,
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError('Sequence number must be a positive integer');
  }
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).format(issueDate);
  return `LCW/WCA/${year}/${String(sequenceNumber).padStart(padLength, '0')}`;
}

export function createDefaultWorksContractAgreementData(
  overrides?: Partial<WorksContractAgreementData>,
): WorksContractAgreementData {
  const base: WorksContractAgreementData = {
    documentControl: {
      agreementNumber: 'LCW/WCA/2026/0001',
      quotationNumber: '[Quotation Number]',
      workOrderNumber: '[Work Order Number]',
      customerId: '[Customer ID]',
      agreementDate: new Date().toISOString().slice(0, 10),
      projectName: '[Project Name]',
      projectAddress: '[Complete Address]',
      salesRepresentative: '[Employee Name]',
      agreementStatus: 'Draft / Approved / Signed',
    },
    parties: {
      contractorName: 'LIFTCRAFTWORKS (LCW)',
      contractorOffice: LCW_BRAND.CONTACT.OFFICE_ADDRESS,
      customerName: '[Name]',
      customerCompanyName: '[Company Name]',
      customerAddress: '[Complete Address]',
      customerMobile: '[Mobile Number]',
      customerEmail: '[Email Address]',
      customerGstin: '[GSTIN, if applicable]',
    },
    projectDetails: {
      elevatorCategory: '[Selected Category]',
      numberOfElevators: '[Quantity]',
      buildingType: '[Residential / Commercial / Industrial / Hospital]',
      numberOfFloors: '[Floors]',
      numberOfStops: '[Stops]',
      numberOfEntrances: '[Entrances]',
      projectType: '[New Installation / Modernization / Replacement]',
    },
    scopeOfWorkItems: [...LCW_WCA_CLAUSE_3_SCOPE_ITEMS],
    technicalSpecChecklist: [...LCW_WCA_CLAUSE_4_SPEC_ITEMS],
    pricingSummary: {
      basicContractValue: 0,
      discount: 0,
      taxableAmount: 0,
      gst: 0,
      additionalApprovedCharges: 0,
      totalContractValue: 0,
      amountInWords: '[Amount in Words]',
    },
    paymentMilestones: [
      { stage: 'Order confirmation', percentage: '40%' },
      { stage: 'Material readiness / before dispatch', percentage: '50%' },
      { stage: 'Completion and agreed handover milestone', percentage: '10%' },
    ],
    deliverySchedule: {
      expectedMaterialDeliveryWeeks: '[Number] weeks',
      expectedInstallationDurationDays: '[Number] working days',
      expectedCommissioningDate: '[Date]',
    },
    warrantySchedule: {
      warrantyDuration: '[Agreed Period]',
      warrantyStartDate: '[Date / Agreed Trigger]',
      warrantyEndDate: '[Date]',
      machineWarranty: '[Period]',
      controllerWarranty: '[Period]',
      doorSystemWarranty: '[Period]',
      otherComponentsWarranty: '[Period]',
      warrantyServiceContact: LCW_BRAND.CONTACT.MOBILE_DISPLAY,
    },
    jurisdictionLocation: '[Agreed District / City, Telangana]',
    customerAcceptance: {
      representativeName: '',
      designation: '',
      signatureLabel: '',
      companySealLabel: '',
      date: '',
    },
    lcwAcceptance: {
      representativeName: '',
      designation: '',
      signatureLabel: '',
      companySealLabel: '',
      date: '',
    },
    witness1: { name: '', address: '', signatureLabel: '' },
    witness2: { name: '', address: '', signatureLabel: '' },
    annexureA: {
      liftCategory: '[Category]',
      capacity: '[Persons / KG]',
      ratedSpeed: '[m/s]',
      floors: '[Floors]',
      stops: '[Stops]',
      entrances: '[Entrances]',
      travelHeightMm: '[mm]',
      shaftWidthMm: '[mm]',
      shaftDepthMm: '[mm]',
      pitDepthMm: '[mm]',
      headroomMm: '[mm]',
      cabinWidthMm: '[mm]',
      cabinDepthMm: '[mm]',
      cabinHeightMm: '[mm]',
      machineRoom: '[Yes / No]',
      driveSystem: '[Specification]',
      powerSupply: '[Specification]',
      doorOperation: '[Specification]',
      doorDimensions: '[Specification]',
      cabinFinish: '[Specification]',
      customerSignature: '',
      lcwRepresentative: '',
      approvalDate: '',
    },
    annexureB: {
      drawingNumber: '[Number]',
      drawingRevision: '[Revision]',
      drawingDate: '[Date]',
      attachments: [...LCW_WCA_ANNEXURE_B_ATTACHMENTS],
    },
    annexureC: [
      { sl: 1, equipment: 'Traction Machine', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 2, equipment: 'Controller', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 3, equipment: 'Guide Rails', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 4, equipment: 'Ropes / Belts', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 5, equipment: 'Cabin', brand: '[Brand / Fabrication]', model: '[Model]', specification: '[Details]' },
      { sl: 6, equipment: 'Landing Doors', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 7, equipment: 'Door Operator', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 8, equipment: 'Safety Gear', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 9, equipment: 'Governor', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 10, equipment: 'ARD', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 11, equipment: 'COP / LOP', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
      { sl: 12, equipment: 'Other Accessories', brand: '[Brand]', model: '[Model]', specification: '[Details]' },
    ],
    annexureD: {
      rows: [
        { stage: 'Advance', amount: '', dueDate: '[Date]', status: '[Status]' },
        { stage: 'Material Readiness', amount: '', dueDate: '[Date]', status: '[Status]' },
        { stage: 'Final Milestone', amount: '', dueDate: '[Date]', status: '[Status]' },
        { stage: 'Additional Work', amount: '', dueDate: '[Date]', status: '[Status]' },
      ],
      totalAmount: '',
      receiptNumber: '[Number]',
      outstandingBalance: '[Amount]',
    },
    annexureE: {
      items: [
        { requirement: 'Shaft construction', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Pit construction', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Headroom', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Waterproofing', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Electrical supply', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Earthing', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Shaft lighting', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Machine room, if applicable', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Safe access', responsibility: 'Customer', status: 'Pending / Complete' },
        { requirement: 'Material storage', responsibility: 'Customer', status: 'Pending / Complete' },
      ],
      siteInspectionDate: '[Date]',
      siteApprovedByLcw: '[Name]',
      customerAcknowledgement: '',
    },
    annexureF: {
      variationOrderNumber: '[Number]',
      originalAgreementNumber: '[Number]',
      projectName: '[Name]',
      items: [
        { item: '[Item 1]', originalScope: '[Details]', revisedScope: '[Details]', additionalCost: '' },
        { item: '[Item 2]', originalScope: '[Details]', revisedScope: '[Details]', additionalCost: '' },
      ],
      originalContractAmount: '[Amount]',
      additionalAmount: '[Amount]',
      revisedContractAmount: '[Amount]',
      scheduleImpact: '[Days / Weeks]',
      customerApproval: '',
      lcwApproval: '',
    },
    annexureG: {
      warrantyCertificateNumber: '[Number]',
      customerName: '[Name]',
      project: '[Name]',
      liftCategory: '[Category]',
      equipmentSerialNumber: '[Number]',
      warrantyStartDate: '[Date]',
      warrantyExpiryDate: '[Date]',
      coverageRows: [
        { equipment: 'Traction Machine', warrantyDuration: '[Period]', coverage: '[Details]' },
        { equipment: 'Controller', warrantyDuration: '[Period]', coverage: '[Details]' },
        { equipment: 'Door System', warrantyDuration: '[Period]', coverage: '[Details]' },
        { equipment: 'Electrical Components', warrantyDuration: '[Period]', coverage: '[Details]' },
        { equipment: 'Other Equipment', warrantyDuration: '[Period]', coverage: '[Details]' },
      ],
      customerSignature: '',
      lcwSignature: '',
    },
    annexureH: {
      projectName: '[Name]',
      installationStartDate: '[Date]',
      installationCompletionDate: '[Date]',
      testingDate: '[Date]',
      inspectionItems: [
        { item: 'Machine installation', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Controller installation', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Door operation', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Leveling operation', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Safety gear testing', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Governor testing', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Emergency alarm', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'ARD testing', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Electrical safety', result: 'Pass / Fail', remarks: '[Remarks]' },
        { item: 'Statutory inspection', result: '[Status]', remarks: '[Reference]' },
      ],
      finalCommissioningStatus: '[Status]',
      authorizedTechnicalRepresentative: '',
      reportDate: '',
    },
    annexureI: {
      projectName: '[Name]',
      agreementNumber: '[Number]',
      elevatorCategory: '[Category]',
      installationStatus: '[Status]',
      testingStatus: '[Status]',
      documentsHandedOver: [...LCW_WCA_ANNEXURE_I_DOCS],
      outstandingItems: '[Details and agreed completion dates]',
      customerSignature: '',
      lcwRepresentativeSignature: '',
      handoverDate: '',
    },
    annexureJ: {
      amcNumber: '[Number]',
      customer: '[Name]',
      project: '[Name]',
      amcType: '[Basic / Comprehensive / Custom]',
      amcStartDate: '[Date]',
      amcEndDate: '[Date]',
      amcAmount: '[Amount]',
      serviceFrequency: '[Frequency]',
      emergencyContact: '[Number]',
      serviceCoverageAndExclusions: '[Detailed approved scope]',
      customerSignature: '',
      lcwSignature: '',
    },
  };

  if (!overrides) return base;
  return mergeWorksContractAgreementData(base, overrides);
}

export function mergeWorksContractAgreementData(
  base: WorksContractAgreementData,
  patch: Partial<WorksContractAgreementData> | Record<string, unknown>,
): WorksContractAgreementData {
  const p = patch as Partial<WorksContractAgreementData>;
  const merged: WorksContractAgreementData = {
    ...base,
    documentControl: { ...base.documentControl, ...(p.documentControl || {}) },
    parties: { ...base.parties, ...(p.parties || {}) },
    projectDetails: { ...base.projectDetails, ...(p.projectDetails || {}) },
    scopeOfWorkItems:
      Array.isArray(p.scopeOfWorkItems) && p.scopeOfWorkItems.length > 0
        ? p.scopeOfWorkItems
        : base.scopeOfWorkItems,
    technicalSpecChecklist:
      Array.isArray(p.technicalSpecChecklist) && p.technicalSpecChecklist.length > 0
        ? p.technicalSpecChecklist
        : base.technicalSpecChecklist,
    pricingSummary: { ...base.pricingSummary, ...(p.pricingSummary || {}) },
    paymentMilestones:
      Array.isArray(p.paymentMilestones) && p.paymentMilestones.length > 0
        ? p.paymentMilestones
        : base.paymentMilestones,
    deliverySchedule: { ...base.deliverySchedule, ...(p.deliverySchedule || {}) },
    warrantySchedule: { ...base.warrantySchedule, ...(p.warrantySchedule || {}) },
    jurisdictionLocation: p.jurisdictionLocation || base.jurisdictionLocation,
    customerAcceptance: { ...base.customerAcceptance, ...(p.customerAcceptance || {}) },
    lcwAcceptance: { ...base.lcwAcceptance, ...(p.lcwAcceptance || {}) },
    witness1: { ...base.witness1, ...(p.witness1 || {}) },
    witness2: { ...base.witness2, ...(p.witness2 || {}) },
    annexureA: { ...base.annexureA, ...(p.annexureA || {}) },
    annexureB: {
      ...base.annexureB,
      ...(p.annexureB || {}),
      attachments:
        Array.isArray(p.annexureB?.attachments) && p.annexureB.attachments.length > 0
          ? p.annexureB.attachments
          : base.annexureB.attachments,
    },
    annexureC:
      Array.isArray(p.annexureC) && p.annexureC.length > 0
        ? p.annexureC
        : base.annexureC,
    annexureD: {
      ...base.annexureD,
      ...(p.annexureD || {}),
      rows:
        Array.isArray(p.annexureD?.rows) && p.annexureD.rows.length > 0
          ? p.annexureD.rows
          : base.annexureD.rows,
    },
    annexureE: {
      ...base.annexureE,
      ...(p.annexureE || {}),
      items:
        Array.isArray(p.annexureE?.items) && p.annexureE.items.length > 0
          ? p.annexureE.items
          : base.annexureE.items,
    },
    annexureF: {
      ...base.annexureF,
      ...(p.annexureF || {}),
      items:
        Array.isArray(p.annexureF?.items) && p.annexureF.items.length > 0
          ? p.annexureF.items
          : base.annexureF.items,
    },
    annexureG: {
      ...base.annexureG,
      ...(p.annexureG || {}),
      coverageRows:
        Array.isArray(p.annexureG?.coverageRows) && p.annexureG.coverageRows.length > 0
          ? p.annexureG.coverageRows
          : base.annexureG.coverageRows,
    },
    annexureH: {
      ...base.annexureH,
      ...(p.annexureH || {}),
      inspectionItems:
        Array.isArray(p.annexureH?.inspectionItems) &&
        p.annexureH.inspectionItems.length > 0
          ? p.annexureH.inspectionItems
          : base.annexureH.inspectionItems,
    },
    annexureI: {
      ...base.annexureI,
      ...(p.annexureI || {}),
      documentsHandedOver:
        Array.isArray(p.annexureI?.documentsHandedOver) &&
        p.annexureI.documentsHandedOver.length > 0
          ? p.annexureI.documentsHandedOver
          : base.annexureI.documentsHandedOver,
    },
    annexureJ: { ...base.annexureJ, ...(p.annexureJ || {}) },
  };

  if (
    merged.pricingSummary.totalContractValue > 0 &&
    (!merged.pricingSummary.amountInWords ||
      merged.pricingSummary.amountInWords === '[Amount in Words]')
  ) {
    merged.pricingSummary.amountInWords = amountInWordsInr(
      merged.pricingSummary.totalContractValue,
    );
  }
  return merged;
}
