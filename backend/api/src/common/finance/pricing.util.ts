import { GstSupplyType, QuotationItemType } from '@lcw/shared';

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

  const items: ComputedLineItem[] = params.items.map((raw) => {
    const itemType = raw.itemType || QuotationItemType.SERVICE;
    const quantity = roundMoney(raw.quantity);
    const unitPrice = roundMoney(raw.unitPrice);
    const grossLine = roundMoney(quantity * unitPrice);
    const itemDiscountPercent = Math.min(100, Math.max(0, raw.discountPercent ?? 0));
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
      description: raw.description.trim(),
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
  const discountPercent = Math.min(100, Math.max(0, params.discountPercent ?? 0));
  const discountAmount = roundMoney((subtotal * discountPercent) / 100);
  const otherCharges = roundMoney(Math.max(0, params.otherCharges ?? 0));
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount + otherCharges));

  const supplyType = params.supplyType || GstSupplyType.INTRA_STATE;
  const gstRatePercent =
    supplyType === GstSupplyType.EXEMPT
      ? 0
      : Math.min(50, Math.max(0, params.gstRatePercent ?? 18));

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
  const gstAmount = roundMoney(cgstAmount + sgstAmount + igstAmount);

  const preRound = roundMoney(taxableAmount + gstAmount);
  const roundedTarget = params.applyRoundOff ? Math.round(preRound) : preRound;
  const roundOff = roundMoney(roundedTarget - preRound);
  const grandTotal = roundMoney(preRound + roundOff);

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
    gstAmount,
    otherCharges,
    roundOff,
    grandTotal,
  };
}
