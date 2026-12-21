import { GstSupplyType, QuotationItemType } from '../enums';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface RawLineItemInput {
  itemType?: QuotationItemType;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercent?: number;
}

export interface ComputedLineItem {
  itemType: QuotationItemType;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  lineTotal: number;
}

export interface ComputedPricingTotals {
  items: ComputedLineItem[];
  serviceSubtotal: number;
  materialSubtotal: number;
  labourSubtotal: number;
  additionalSubtotal: number;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  supplyType: GstSupplyType;
  gstRatePercent: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  otherCharges: number;
  roundOff: number;
  grandTotal: number;
}

export function computeDocumentPricing(params: {
  items: RawLineItemInput[];
  discountPercent?: number;
  gstRatePercent?: number;
  supplyType?: GstSupplyType;
  otherCharges?: number;
  applyRoundOff?: boolean;
}): ComputedPricingTotals {
  let serviceSubtotal = 0;
  let materialSubtotal = 0;
  let labourSubtotal = 0;
  let additionalSubtotal = 0;

  const items: ComputedLineItem[] = (params.items || []).map((raw) => {
    const itemType = raw.itemType || QuotationItemType.SERVICE;
    const quantity = roundMoney(Math.max(0.01, Number(raw.quantity || 1)));
    const unitPrice = roundMoney(Math.max(0, Number(raw.unitPrice || 0)));
    const grossLine = roundMoney(quantity * unitPrice);
    const itemDiscountPercent = Math.min(100, Math.max(0, Number(raw.discountPercent ?? 0)));
    const itemDiscountAmount = roundMoney((grossLine * itemDiscountPercent) / 100);
    const lineTotal = roundMoney(Math.max(0, grossLine - itemDiscountAmount));

    if (itemType === QuotationItemType.MATERIAL) {
      materialSubtotal = roundMoney(materialSubtotal + lineTotal);
    } else if (itemType === QuotationItemType.LABOUR) {
      labourSubtotal = roundMoney(labourSubtotal + lineTotal);
    } else if (itemType === QuotationItemType.ADDITIONAL) {
      additionalSubtotal = roundMoney(additionalSubtotal + lineTotal);
    } else {
      serviceSubtotal = roundMoney(serviceSubtotal + lineTotal);
    }

    return {
      itemType,
      description: String(raw.description || '').trim(),
      hsnSac: raw.hsnSac?.trim() || undefined,
      quantity,
      unit: raw.unit?.trim() || 'unit',
      unitPrice,
      discountPercent: itemDiscountPercent,
      discountAmount: itemDiscountAmount,
      taxableAmount: lineTotal,
      lineTotal,
    };
  });

  const subtotal = roundMoney(
    serviceSubtotal + materialSubtotal + labourSubtotal + additionalSubtotal,
  );
  const discountPercent = Math.min(100, Math.max(0, Number(params.discountPercent ?? 0)));
  const discountAmount = roundMoney((subtotal * discountPercent) / 100);
  const otherCharges = roundMoney(Math.max(0, Number(params.otherCharges ?? 0)));
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount + otherCharges));

  const supplyType = params.supplyType || GstSupplyType.INTRA_STATE;
  const gstRatePercent =
    supplyType === GstSupplyType.EXEMPT
      ? 0
      : Math.min(50, Math.max(0, Number(params.gstRatePercent ?? 18)));

  const rawGst = roundMoney((taxableAmount * gstRatePercent) / 100);
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (supplyType === GstSupplyType.INTER_STATE) {
    igstAmount = rawGst;
  } else if (supplyType === GstSupplyType.INTRA_STATE && rawGst > 0) {
    cgstAmount = roundMoney(rawGst / 2);
    sgstAmount = roundMoney(rawGst - cgstAmount);
  }

  const unroundedGrandTotal = roundMoney(taxableAmount + rawGst);
  const grandTotal = params.applyRoundOff
    ? Math.round(unroundedGrandTotal)
    : unroundedGrandTotal;
  const roundOff = roundMoney(grandTotal - unroundedGrandTotal);

  return {
    items,
    serviceSubtotal,
    materialSubtotal,
    labourSubtotal,
    additionalSubtotal,
    subtotal,
    discountPercent,
    discountAmount,
    taxableAmount,
    supplyType,
    gstRatePercent,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount: rawGst,
    otherCharges,
    roundOff,
    grandTotal,
  };
}

export interface QuotationElevatorSpecs {
  elevatorType?: string;
  buildingConfiguration?: string;
  numberOfFloors?: number | string;
  numberOfStops?: number;
  numberOfOpenings?: number;
  capacity?: string;
  persons?: number;
  ratedLoad?: string;
  speed?: string;
  driveSystem?: string;
  machineRoomType?: string;
  doorType?: string;
  cabinMaterial?: string;
  cabinFinish?: string;
  flooring?: string;
  powerSupply?: string;
  controller?: string;
}

export interface QuotationCctvSpecs {
  systemType?: string;
  cameraTechnology?: string;
  cameraQuantity?: string;
  cameraResolution?: string;
  cameraType?: string;
  cameraBrand?: string;
  cameraModel?: string;
  dvrNvr?: string;
  recordingChannels?: string;
  hardDisk?: string;
  poeSwitch?: string;
  networkCable?: string;
  powerSupply?: string;
  installationLocation?: string;
  remoteViewing?: string;
  retentionRequirement?: string;
}

export interface QuotationElectricalSpecs {
  workCategory?: string;
  supplyType?: string;
  supplyVoltage?: string;
  connectedLoad?: string;
  wiringType?: string;
  cableMaterial?: string;
  cableSize?: string;
  conduitType?: string;
  distributionPanel?: string;
  mcb?: string;
  mccb?: string;
  rccbRcbo?: string;
  earthingSystem?: string;
  lighting?: string;
  switchesAndSockets?: string;
  generatorConnection?: string;
  upsInverter?: string;
}

export interface QuotationCabinFinishSwatch {
  title: string;
  caption?: string;
  imageBase64?: string;
}

export interface QuotationCabinDesign {
  heroImageBase64?: string;
  ceilingDesign?: string;
  cabinLighting?: string;
  copAndLop?: string;
  swatches?: QuotationCabinFinishSwatch[];
}

export interface QuotationPaymentMilestone {
  label: string;
  percentage?: number;
  description?: string;
}

export interface QuotationWarrantyDetails {
  period?: string;
  startDate?: string;
  coverage?: string;
  exclusions?: string;
}

export interface QuotationAmcDetails {
  optional?: boolean;
  annualCharges?: number;
  coverage?: string;
  serviceFrequency?: string;
  exclusions?: string;
}

export interface QuotationDeliverySchedule {
  estimatedDelivery?: string;
  installationDuration?: string;
  siteReadinessConditions?: string;
}

export interface QuotationSignatoryDetails {
  authorizedPerson?: string;
  authorizedDesignation?: string;
  customerName?: string;
  customerDesignation?: string;
}
