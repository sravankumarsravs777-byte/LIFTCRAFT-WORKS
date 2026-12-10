import { AgreementStatus, AgreementType, GstSupplyType } from '@lcw/shared';

export interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
  primaryMobile?: string;
  email?: string;
  gstNumber?: string;
  billingAddress?: string;
}

export interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
  location?: string;
  customerId?: string | { _id: string; name?: string };
}

export interface QuotationOption {
  _id: string;
  quotationCode: string;
  title: string;
  grandTotal: number;
  customerId?: string | { _id: string };
}

export interface CameraScheduleRow {
  cameraNumber: string;
  cameraType: string;
  resolution: string;
  quantity: number;
  location: string;
  unitPrice: number;
  totalPrice: number;
}

export interface LiftUnitSpec {
  liftLabel: string;
  liftCategory: string;
  liftType: string;
  capacity: string;
  floors: string;
  stops: string;
  speed: string;
  doorType: string;
  machineAndController: string;
  technicalSpecs: string;
  materialsAndAccessories: string;
}

export interface AgreementItemRow {
  description: string;
  specification: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
  taxableAmount?: number;
  gstAmount?: number;
  lineTotal?: number;
}

export interface PaymentMilestoneRow {
  label: string;
  percentage: number;
  amount: number;
  dueDate?: string;
  status: 'PENDING' | 'PAID';
  notes?: string;
}

export interface TemplateSectionItem {
  key: string;
  order: number;
  title: string;
  enabled: boolean;
  clauses: string[];
}

export interface AgreementTemplateRecord {
  _id: string;
  templateKey: string;
  agreementType: AgreementType;
  title: string;
  subtitle: string;
  defaultPaymentTerms: string;
  defaultWarrantyConditions: string;
  defaultAmcConditions: string;
  companyLogoStorageKey?: string;
  companyDetailsOverride?: {
    companyName?: string;
    tagline?: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    gstin?: string;
  };
  footerText: string;
  sections: TemplateSectionItem[];
  currentVersion: number;
  updatedAt?: string;
}

export interface AgreementRecord {
  _id: string;
  agreementCode: string;
  isDraft: boolean;
  isManual?: boolean;
  agreementType: AgreementType;
  title: string;
  status: AgreementStatus;
  agreementDate?: string;
  startDate?: string;
  endDate?: string;
  installationAddress?: string;
  projectDescription?: string;
  scopeOfWork?: string;
  warrantyPeriod?: string;
  specialNotes?: string;
  customerId?: CustomerOption;
  manualCustomer?: {
    name: string;
    companyName?: string;
    mobile?: string;
    email?: string;
    gstNumber?: string;
    billingAddress?: string;
    installationAddress?: string;
  };
  projectId?: { _id: string; projectCode: string; title: string; location?: string };
  quotationId?: { _id: string; quotationCode: string; title: string; grandTotal: number };
  templateKey?: string;
  items?: AgreementItemRow[];
  supplyType?: GstSupplyType;
  taxInclusive?: boolean;
  subtotal?: number;
  totalDiscount?: number;
  taxableAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalTax?: number;
  contractValue: number;
  advanceAmount?: number;
  balanceAmount?: number;
  paymentSchedule?: PaymentMilestoneRow[];
  cctvSpecs?: {
    hardwareSummary?: string;
    dvrNvrModel?: string;
    channels?: string;
    storageCapacity?: string;
    recordingRetentionDays?: string;
    cablingAndAccessories?: string;
    remoteViewingSetup?: string;
    cameras?: CameraScheduleRow[];
  };
  liftSpecs?: {
    scopeOfSupply?: string;
    civilWorkResponsibilities?: string;
    electricalRequirements?: string;
    deliverySchedule?: string;
    installationTimeline?: string;
    testingAndCommissioning?: string;
    safetyComplianceDocs?: string;
    lifts?: LiftUnitSpec[];
  };
  electricalSpecs?: {
    scopeOfElectricalWork?: string;
    wiringSpecifications?: string;
    cableSpecifications?: string;
    switchesAndAccessories?: string;
    distributionBoards?: string;
    electricalPanels?: string;
    lightingAndFixtures?: string;
    earthingAndProtection?: string;
    labourSummary?: string;
    materialSummary?: string;
    testingAndInspection?: string;
    safetyResponsibilities?: string;
  };
  templateSnapshot?: {
    templateKey?: string;
    versionNumber?: number;
    title?: string;
    subtitle?: string;
    footerText?: string;
    companyLogoStorageKey?: string;
    companyDetailsOverride?: Record<string, string>;
    sections?: TemplateSectionItem[];
  };
  paymentTerms?: string;
  advanceTerms?: string;
  milestoneTerms?: string;
  warrantyConditions?: string;
  amcConditions?: string;
  termsAndConditions?: string;
  customerSignatureName?: string;
  customerDesignation?: string;
  customerSignedAt?: string;
  customerSignatureStorageKey?: string;
  customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD' | 'VERIFIED_DIGITAL';
  companySignatoryName?: string;
  companyDesignation?: string;
  companySignedAt?: string;
  approvals?: Array<{
    action: string;
    actorName: string;
    actorRole: string;
    note?: string;
    at: string;
  }>;
  activityLogs?: Array<{
    event: string;
    summary: string;
    actorName: string;
    actorRole: string;
    at: string;
  }>;
  versions?: Array<{ version: number; fileName: string; uploadedAt: string }>;
  updatedAt?: string;
  createdAt?: string;
}

export interface AgreementStatsSummary {
  total: number;
  draft: number;
  sentForApproval: number;
  active: number;
  expiring: number;
  completed: number;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatInrClient(val: number | undefined): string {
  const num = Number.isFinite(Number(val)) ? Number(val) : 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getAgreementCustomerLabel(row: AgreementRecord): string {
  if (row.customerId && typeof row.customerId === 'object') {
    return row.customerId.companyName
      ? `${row.customerId.name} (${row.customerId.companyName})`
      : row.customerId.name;
  }
  if (row.manualCustomer?.name) {
    return row.manualCustomer.companyName
      ? `${row.manualCustomer.name} (${row.manualCustomer.companyName})`
      : `${row.manualCustomer.name} (Manual)`;
  }
  return 'Unlinked Customer';
}

export function computeAgreementFinancialsClient(input: {
  items: AgreementItemRow[];
  supplyType: GstSupplyType;
  taxInclusive: boolean;
  contractValue?: number;
  advanceAmount: number;
}) {
  let subtotal = 0;
  let totalDiscount = 0;
  let taxableAmount = 0;
  let totalTax = 0;

  const computedItems = input.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const rate = Math.max(0, Number(item.unitPrice) || 0);
    const discPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const gstPct =
      input.supplyType === GstSupplyType.EXEMPT
        ? 0
        : Math.min(50, Math.max(0, Number(item.gstPercent ?? 18) || 0));

    const gross = round2(qty * rate);
    const discAmt = round2((gross * discPct) / 100);
    const net = Math.max(0, round2(gross - discAmt));

    let itemTaxable = net;
    let itemTax = 0;
    if (input.taxInclusive && gstPct > 0) {
      itemTaxable = round2(net / (1 + gstPct / 100));
      itemTax = round2(net - itemTaxable);
    } else if (gstPct > 0) {
      itemTaxable = net;
      itemTax = round2((itemTaxable * gstPct) / 100);
    }

    const lineTotal = round2(itemTaxable + itemTax);
    subtotal = round2(subtotal + (input.taxInclusive ? round2(itemTaxable + discAmt) : gross));
    totalDiscount = round2(totalDiscount + discAmt);
    taxableAmount = round2(taxableAmount + itemTaxable);
    totalTax = round2(totalTax + itemTax);

    return {
      ...item,
      taxableAmount: itemTaxable,
      gstAmount: itemTax,
      lineTotal,
    };
  });

  let contractValue = round2(taxableAmount + totalTax);
  if (computedItems.length === 0) {
    contractValue = Math.max(0, round2(Number(input.contractValue) || 0));
    subtotal = contractValue;
    taxableAmount = contractValue;
    totalTax = 0;
  }

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  if (input.supplyType === GstSupplyType.INTRA_STATE && totalTax > 0) {
    cgstAmount = round2(totalTax / 2);
    sgstAmount = round2(totalTax - cgstAmount);
  } else if (input.supplyType === GstSupplyType.INTER_STATE && totalTax > 0) {
    igstAmount = totalTax;
  }

  const advanceAmount = Math.min(contractValue, Math.max(0, round2(Number(input.advanceAmount) || 0)));
  const balanceAmount = Math.max(0, round2(contractValue - advanceAmount));

  return {
    items: computedItems,
    subtotal,
    totalDiscount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    contractValue,
    advanceAmount,
    balanceAmount,
  };
}
