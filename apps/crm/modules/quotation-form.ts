import {
  BusinessDivision,
  GstSupplyType,
  QuotationAmcDetails,
  QuotationCabinDesign,
  QuotationDeliverySchedule,
  QuotationElevatorSpecs,
  QuotationItemType,
  QuotationPaymentMilestone,
  QuotationSignatoryDetails,
  QuotationStatus,
  QuotationWarrantyDetails,
  computeDocumentPricing,
} from '@lcw/shared';

export interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
}

export interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
  primaryMobile?: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
}

export interface QuotationLineItem {
  itemType: QuotationItemType;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent?: number;
  lineTotal: number;
}

export interface QuotationRecord {
  _id: string;
  quotationCode: string;
  version: number;
  isDraft?: boolean;
  title: string;
  projectDescription?: string;
  projectLocation?: string;
  siteAddress?: string;
  division: BusinessDivision;
  status: QuotationStatus;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  supplyType?: GstSupplyType;
  placeOfSupply?: string;
  gstRatePercent: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  gstAmount: number;
  otherCharges?: number;
  applyRoundOff?: boolean;
  roundOff?: number;
  grandTotal: number;
  serviceSubtotal: number;
  materialSubtotal: number;
  labourSubtotal: number;
  additionalSubtotal?: number;
  validUntil?: string;
  termsAndConditions?: string;
  notes?: string;
  rejectionReason?: string;
  customerId?: CustomerOption;
  projectId?: { _id: string; projectCode: string; title: string };
  items: QuotationLineItem[];
  elevatorSpecs?: QuotationElevatorSpecs;
  elevatorUnits?: QuotationElevatorSpecs[];
  cabinDesign?: QuotationCabinDesign;
  safetyFeatures?: string[];
  scopeOfSupply?: string[];
  paymentMilestones?: QuotationPaymentMilestone[];
  warranty?: QuotationWarrantyDetails;
  amc?: QuotationAmcDetails;
  deliverySchedule?: QuotationDeliverySchedule;
  signatory?: QuotationSignatoryDetails;
  history?: Array<{
    action: string;
    version: number;
    grandTotal: number;
    note?: string;
    recordedAt: string;
    actorUserId?: { fullName: string };
  }>;
  createdAt: string;
}

export interface DraftLine {
  itemType: QuotationItemType;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
}

export const DEFAULT_SAFETY_FEATURES = [
  'Automatic Rescue Device (ARD)',
  'Overload Protection with Audio-Visual Alarm',
  'Door Interlock Safety (Electro-Mechanical)',
  'Infrared Door Curtain Sensor',
  'Emergency Alarm & Bell',
  'Emergency Car Light',
  'Automatic Levelling System',
  'Phase Failure & Phase Reversal Protection',
  'Ventilation Cabin Fan',
  'Energy-Efficient LED Cabin Lighting',
];

export const DEFAULT_SCOPE_OF_SUPPLY = [
  'Elevator Supply (Drive, Controller, Car & Landing Systems)',
  'Installation at Project Site',
  'Commissioning & Safety Inspection',
  'Load Testing & Calibration',
  'Handover & Operator Orientation',
  'Technical & Compliance Documentation',
  'Warranty Support from Commissioning',
];

export interface QuotationFormState {
  customerMode: 'existing' | 'new';
  customerId: string;
  projectId: string;
  newCustName: string;
  newCustCompany: string;
  newCustMobile: string;
  newCustEmail: string;
  newCustBillingAddress: string;
  newCustGst: string;
  title: string;
  projectDescription: string;
  projectLocation: string;
  siteAddress: string;
  division: BusinessDivision;
  supplyType: GstSupplyType;
  placeOfSupply: string;
  discountPercent: string;
  gstRatePercent: string;
  otherCharges: string;
  applyRoundOff: boolean;
  validUntil: string;
  termsAndConditions: string;
  issueImmediately: boolean;
  notes: string;
  items: DraftLine[];
  elevatorSpecs: QuotationElevatorSpecs;
  cabinDesign: QuotationCabinDesign;
  safetyFeatures: string[];
  scopeOfSupply: string[];
  paymentMilestones: QuotationPaymentMilestone[];
  warranty: QuotationWarrantyDetails;
  amc: QuotationAmcDetails;
  deliverySchedule: QuotationDeliverySchedule;
  signatory: QuotationSignatoryDetails;
}

export function createInitialQuotationFormState(
  defaultCustomerId = '',
): QuotationFormState {
  return {
    customerMode: 'existing',
    customerId: defaultCustomerId,
    projectId: '',
    newCustName: '',
    newCustCompany: '',
    newCustMobile: '',
    newCustEmail: '',
    newCustBillingAddress: '',
    newCustGst: '',
    title: '',
    projectDescription: '',
    projectLocation: '',
    siteAddress: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    supplyType: GstSupplyType.INTRA_STATE,
    placeOfSupply: 'Telangana',
    discountPercent: '0',
    gstRatePercent: '18',
    otherCharges: '0',
    applyRoundOff: true,
    validUntil: '',
    termsAndConditions: [
      'Civil shaft, pit, overhead machine/headroom slab, and 3-phase power supply at top floor are in customer scope.',
      'Final shaft dimensions and GA drawings are subject to site survey approval.',
      'GST will be charged as applicable at the time of invoicing.',
      'Any additional works not listed in the Commercial Offer will be billed extra.',
      'Validity: 30 days from quotation date.',
    ].join('\n'),
    issueImmediately: false,
    notes: '',
    items: [
      {
        itemType: QuotationItemType.MATERIAL,
        description: 'Supply of Passenger Elevator (6 Persons / 408 kg, SS 304 Hairline Cabin)',
        hsnSac: '84281011',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 750000,
        discountPercent: 0,
      },
      {
        itemType: QuotationItemType.SERVICE,
        description: 'Erection, Installation, Testing & Commissioning at Site',
        hsnSac: '995469',
        quantity: 1,
        unit: 'Job',
        unitPrice: 75000,
        discountPercent: 0,
      },
    ],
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
      driveSystem: 'Gearless Traction (VVVF)',
      machineRoomType: 'MRL - Machine Room Less',
      doorType: 'Automatic Center Opening',
      cabinMaterial: 'Stainless Steel (SS 304)',
      cabinFinish: 'Hairline Finish with Mirror Back Panel',
      flooring: 'Granite (As per selection)',
      powerSupply: '3 Phase, 415 V, 50 Hz',
      controller: 'Microprocessor Based (VVVF)',
    },
    cabinDesign: {
      ceilingDesign: 'SS 304 Hairline False Ceiling with Diffused LED Panel',
      cabinLighting: 'Warm / Cool Recessed LED Downlights',
      copAndLop: 'SS 304 Hairline Car & Landing Operating Panels with Dot-Matrix Display',
      swatches: [],
    },
    safetyFeatures: [...DEFAULT_SAFETY_FEATURES],
    scopeOfSupply: [...DEFAULT_SCOPE_OF_SUPPLY],
    paymentMilestones: [
      { label: 'Advance on Order', percentage: 30, description: 'Along with confirmed PO' },
      { label: 'On Material Dispatch', percentage: 40, description: 'Prior to dispatch from works' },
      { label: 'On Installation Completion', percentage: 20, description: 'Mechanical erection complete' },
      { label: 'On Commissioning & Handover', percentage: 10, description: 'Testing & handover sign-off' },
    ],
    warranty: {
      period: '12 Months from the date of commissioning',
      coverage: 'Manufacturing defects & standard functional components under normal operation',
      exclusions: 'Consumables, physical damage, power surge without stabilizer, water ingress',
    },
    amc: {
      optional: true,
      annualCharges: undefined,
      coverage: 'Preventive monthly servicing & breakdown calls post warranty period',
      serviceFrequency: '12 scheduled preventive visits per year',
      exclusions: 'Major structural replacements & civil works',
    },
    deliverySchedule: {
      estimatedDelivery: '4 - 6 Weeks from PO & GA Drawing Approval',
      installationDuration: '1 - 2 Weeks (subject to site readiness)',
      siteReadinessConditions:
        'Plastered plumb shaft, pit waterproofing, temporary locking doors, and 3-phase power connection',
    },
    signatory: {
      authorizedPerson: '',
      authorizedDesignation: 'Authorized Signatory',
      customerName: '',
      customerDesignation: '',
    },
  };
}

export function populateFormFromQuotation(doc: QuotationRecord): QuotationFormState {
  const base = createInitialQuotationFormState(doc.customerId?._id || '');
  return {
    ...base,
    customerMode: 'existing',
    customerId: doc.customerId?._id || '',
    projectId: doc.projectId?._id || '',
    title: doc.title || '',
    projectDescription: doc.projectDescription || '',
    projectLocation: doc.projectLocation || '',
    siteAddress: doc.siteAddress || '',
    division: doc.division || BusinessDivision.LIFTS_ELEVATORS,
    supplyType: doc.supplyType || GstSupplyType.INTRA_STATE,
    placeOfSupply: doc.placeOfSupply || 'Telangana',
    discountPercent: String(doc.discountPercent ?? 0),
    gstRatePercent: String(doc.gstRatePercent ?? 18),
    otherCharges: String(doc.otherCharges ?? 0),
    applyRoundOff: doc.applyRoundOff ?? true,
    validUntil: doc.validUntil ? String(doc.validUntil).slice(0, 10) : '',
    termsAndConditions: doc.termsAndConditions || base.termsAndConditions,
    issueImmediately: false,
    notes: doc.notes || '',
    items: (doc.items || []).map((i) => ({
      itemType: i.itemType || QuotationItemType.SERVICE,
      description: i.description || '',
      hsnSac: i.hsnSac || '',
      quantity: Number(i.quantity || 1),
      unit: i.unit || 'Unit',
      unitPrice: Number(i.unitPrice || 0),
      discountPercent: Number(i.discountPercent || 0),
    })),
    elevatorSpecs: { ...base.elevatorSpecs, ...(doc.elevatorSpecs || {}) },
    cabinDesign: { ...base.cabinDesign, ...(doc.cabinDesign || {}) },
    safetyFeatures:
      doc.safetyFeatures && doc.safetyFeatures.length > 0
        ? doc.safetyFeatures
        : base.safetyFeatures,
    scopeOfSupply:
      doc.scopeOfSupply && doc.scopeOfSupply.length > 0
        ? doc.scopeOfSupply
        : base.scopeOfSupply,
    paymentMilestones:
      doc.paymentMilestones && doc.paymentMilestones.length > 0
        ? doc.paymentMilestones
        : base.paymentMilestones,
    warranty: { ...base.warranty, ...(doc.warranty || {}) },
    amc: { ...base.amc, ...(doc.amc || {}) },
    deliverySchedule: { ...base.deliverySchedule, ...(doc.deliverySchedule || {}) },
    signatory: { ...base.signatory, ...(doc.signatory || {}) },
  };
}

export function computeFormPricingPreview(form: QuotationFormState) {
  return computeDocumentPricing({
    items: form.items.map((i) => ({
      itemType: i.itemType,
      description: i.description,
      hsnSac: i.hsnSac.trim() || undefined,
      quantity: Number(i.quantity) || 0,
      unit: i.unit.trim() || 'Unit',
      unitPrice: Number(i.unitPrice) || 0,
      discountPercent: Number(i.discountPercent) || 0,
    })),
    discountPercent: Number(form.discountPercent) || 0,
    gstRatePercent: Number(form.gstRatePercent) || 0,
    supplyType: form.supplyType,
    otherCharges: Number(form.otherCharges) || 0,
    applyRoundOff: form.applyRoundOff,
  });
}

function cleanSpecs(specs: QuotationElevatorSpecs): QuotationElevatorSpecs {
  const out: QuotationElevatorSpecs = {};
  if (specs.elevatorType?.trim()) out.elevatorType = specs.elevatorType.trim();
  if (specs.buildingConfiguration?.trim())
    out.buildingConfiguration = specs.buildingConfiguration.trim();
  if (specs.numberOfFloors !== undefined && specs.numberOfFloors !== '')
    out.numberOfFloors = Number(specs.numberOfFloors) || specs.numberOfFloors;
  if (specs.numberOfStops !== undefined && Number(specs.numberOfStops) > 0)
    out.numberOfStops = Number(specs.numberOfStops);
  if (specs.numberOfOpenings !== undefined && Number(specs.numberOfOpenings) > 0)
    out.numberOfOpenings = Number(specs.numberOfOpenings);
  if (specs.capacity?.trim()) out.capacity = specs.capacity.trim();
  if (specs.persons !== undefined && Number(specs.persons) > 0)
    out.persons = Number(specs.persons);
  if (specs.ratedLoad?.trim()) out.ratedLoad = specs.ratedLoad.trim();
  if (specs.speed?.trim()) out.speed = specs.speed.trim();
  if (specs.driveSystem?.trim()) out.driveSystem = specs.driveSystem.trim();
  if (specs.machineRoomType?.trim()) out.machineRoomType = specs.machineRoomType.trim();
  if (specs.doorType?.trim()) out.doorType = specs.doorType.trim();
  if (specs.cabinMaterial?.trim()) out.cabinMaterial = specs.cabinMaterial.trim();
  if (specs.cabinFinish?.trim()) out.cabinFinish = specs.cabinFinish.trim();
  if (specs.flooring?.trim()) out.flooring = specs.flooring.trim();
  if (specs.powerSupply?.trim()) out.powerSupply = specs.powerSupply.trim();
  if (specs.controller?.trim()) out.controller = specs.controller.trim();
  return out;
}

export function buildQuotationRequestPayload(
  form: QuotationFormState,
  options: { forPreview?: boolean; isUpdate?: boolean } = {},
): Record<string, unknown> {
  const cleanedItems = form.items.map((i) => ({
    itemType: i.itemType,
    description: i.description.trim() || 'Elevator Supply & Services',
    ...(i.hsnSac.trim() ? { hsnSac: i.hsnSac.trim() } : {}),
    quantity: Math.max(0.01, Number(i.quantity) || 1),
    unit: i.unit.trim() || 'Unit',
    unitPrice: Math.max(0, Number(i.unitPrice) || 0),
    discountPercent: Math.min(100, Math.max(0, Number(i.discountPercent) || 0)),
  }));

  const milestones = form.paymentMilestones
    .filter((m) => m.label.trim())
    .map((m) => ({
      label: m.label.trim(),
      ...(m.percentage !== undefined && !Number.isNaN(Number(m.percentage))
        ? { percentage: Number(m.percentage) }
        : {}),
      ...(m.description?.trim() ? { description: m.description.trim() } : {}),
    }));

  const payload: Record<string, unknown> = {
    ...(form.customerMode === 'new' && !options.isUpdate
      ? {
          newCustomer: {
            name: form.newCustName.trim() || 'Prospective Customer',
            ...(form.newCustCompany.trim()
              ? { companyName: form.newCustCompany.trim() }
              : {}),
            ...(form.newCustMobile.trim()
              ? { primaryMobile: form.newCustMobile.trim() }
              : options.forPreview
                ? {}
                : { primaryMobile: '' }),
            ...(form.newCustEmail.trim()
              ? { email: form.newCustEmail.trim() }
              : {}),
            ...(form.newCustBillingAddress.trim()
              ? { billingAddress: form.newCustBillingAddress.trim() }
              : {}),
            ...(form.newCustGst.trim()
              ? { gstNumber: form.newCustGst.trim() }
              : {}),
          },
        }
      : form.customerId
        ? { customerId: form.customerId }
        : {}),
    ...(form.projectId ? { projectId: form.projectId } : {}),
    title: form.title.trim() || 'Supply & Installation of Passenger Elevator',
    ...(form.projectDescription.trim()
      ? { projectDescription: form.projectDescription.trim() }
      : {}),
    ...(form.projectLocation.trim()
      ? { projectLocation: form.projectLocation.trim() }
      : {}),
    ...(form.siteAddress.trim() ? { siteAddress: form.siteAddress.trim() } : {}),
    division: form.division,
    supplyType: form.supplyType,
    ...(form.placeOfSupply.trim()
      ? { placeOfSupply: form.placeOfSupply.trim() }
      : {}),
    discountPercent: Math.min(100, Math.max(0, Number(form.discountPercent) || 0)),
    gstRatePercent: Math.min(50, Math.max(0, Number(form.gstRatePercent) || 0)),
    otherCharges: Math.max(0, Number(form.otherCharges) || 0),
    applyRoundOff: form.applyRoundOff,
    ...(form.validUntil ? { validUntil: form.validUntil } : {}),
    ...(form.termsAndConditions.trim()
      ? { termsAndConditions: form.termsAndConditions.trim() }
      : {}),
    items: cleanedItems,
    elevatorSpecs: cleanSpecs(form.elevatorSpecs),
    cabinDesign: {
      ...(form.cabinDesign.heroImageBase64
        ? { heroImageBase64: form.cabinDesign.heroImageBase64 }
        : {}),
      ...(form.cabinDesign.ceilingDesign?.trim()
        ? { ceilingDesign: form.cabinDesign.ceilingDesign.trim() }
        : {}),
      ...(form.cabinDesign.cabinLighting?.trim()
        ? { cabinLighting: form.cabinDesign.cabinLighting.trim() }
        : {}),
      ...(form.cabinDesign.copAndLop?.trim()
        ? { copAndLop: form.cabinDesign.copAndLop.trim() }
        : {}),
      ...(form.cabinDesign.swatches && form.cabinDesign.swatches.length > 0
        ? { swatches: form.cabinDesign.swatches }
        : {}),
    },
    safetyFeatures: form.safetyFeatures.filter((f) => f.trim()),
    scopeOfSupply: form.scopeOfSupply.filter((s) => s.trim()),
    ...(milestones.length > 0 ? { paymentMilestones: milestones } : {}),
    warranty: form.warranty,
    amc: form.amc,
    deliverySchedule: form.deliverySchedule,
    signatory: form.signatory,
  };

  if (!options.forPreview) {
    if (!options.isUpdate) {
      payload.issueImmediately = form.issueImmediately;
    }
    if (form.notes.trim()) {
      payload.notes = form.notes.trim();
    }
  }

  return payload;
}
