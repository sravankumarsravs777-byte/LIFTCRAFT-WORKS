import { GstSupplyType } from '@lcw/shared';

export interface AgreementLineItemInput {
  description: string;
  specification?: string;
  hsnSac?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercent?: number;
  gstPercent?: number;
}

export interface ComputedAgreementLineItem {
  description: string;
  specification: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export interface ComputedAgreementFinancials {
  items: ComputedAgreementLineItem[];
  supplyType: GstSupplyType;
  taxInclusive: boolean;
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  contractValue: number;
  advanceAmount: number;
  balanceAmount: number;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes itemized GST and agreement financials without double-counting tax.
 * Supports tax-exclusive and tax-inclusive pricing, CGST+SGST (intra-state),
 * IGST (inter-state), or zero tax (exempt), plus advance & balance computation.
 */
export function computeAgreementFinancials(input: {
  items?: AgreementLineItemInput[];
  supplyType?: GstSupplyType;
  taxInclusive?: boolean;
  contractValue?: number;
  advanceAmount?: number;
}): ComputedAgreementFinancials {
  const supplyType = input.supplyType ?? GstSupplyType.INTRA_STATE;
  const taxInclusive = Boolean(input.taxInclusive);
  const rawItems = Array.isArray(input.items) ? input.items : [];

  const computedItems: ComputedAgreementLineItem[] = [];
  let subtotal = 0;
  let totalDiscount = 0;
  let taxableTotal = 0;
  let rawTaxTotal = 0;

  for (const raw of rawItems) {
    const qty = Math.max(0, Number(raw.quantity) || 0);
    const unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
    const discountPercent = Math.min(100, Math.max(0, Number(raw.discountPercent) || 0));
    const gstPercent =
      supplyType === GstSupplyType.EXEMPT
        ? 0
        : Math.min(50, Math.max(0, Number(raw.gstPercent ?? 18) || 0));

    const gross = roundCurrency(qty * unitPrice);
    const discountAmount = roundCurrency((gross * discountPercent) / 100);
    const netAmount = Math.max(0, roundCurrency(gross - discountAmount));

    let itemTaxable = netAmount;
    let itemTax = 0;

    if (taxInclusive && gstPercent > 0) {
      itemTaxable = roundCurrency(netAmount / (1 + gstPercent / 100));
      itemTax = roundCurrency(netAmount - itemTaxable);
    } else if (gstPercent > 0) {
      itemTaxable = netAmount;
      itemTax = roundCurrency((itemTaxable * gstPercent) / 100);
    }

    const lineTotal = roundCurrency(itemTaxable + itemTax);

    computedItems.push({
      description: String(raw.description || '').trim() || 'Item',
      specification: String(raw.specification || '').trim(),
      hsnSac: String(raw.hsnSac || '').trim(),
      quantity: qty,
      unit: String(raw.unit || 'Unit').trim() || 'Unit',
      unitPrice,
      discountPercent,
      discountAmount,
      gstPercent,
      taxableAmount: itemTaxable,
      gstAmount: itemTax,
      lineTotal,
    });

    subtotal = roundCurrency(subtotal + (taxInclusive ? roundCurrency(itemTaxable + discountAmount) : gross));
    totalDiscount = roundCurrency(totalDiscount + discountAmount);
    taxableTotal = roundCurrency(taxableTotal + itemTaxable);
    rawTaxTotal = roundCurrency(rawTaxTotal + itemTax);
  }

  // If no itemized BOM rows are provided, respect explicit manual contractValue
  let finalTaxable = taxableTotal;
  let totalTax = rawTaxTotal;
  let contractValue = roundCurrency(taxableTotal + rawTaxTotal);

  if (computedItems.length === 0) {
    const fallbackValue = Math.max(0, roundCurrency(Number(input.contractValue) || 0));
    subtotal = fallbackValue;
    totalDiscount = 0;
    finalTaxable = fallbackValue;
    totalTax = 0;
    contractValue = fallbackValue;
  }

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (supplyType === GstSupplyType.INTRA_STATE && totalTax > 0) {
    cgstAmount = roundCurrency(totalTax / 2);
    sgstAmount = roundCurrency(totalTax - cgstAmount);
  } else if (supplyType === GstSupplyType.INTER_STATE && totalTax > 0) {
    igstAmount = totalTax;
  }

  const advanceAmount = Math.min(
    contractValue,
    Math.max(0, roundCurrency(Number(input.advanceAmount) || 0)),
  );
  const balanceAmount = Math.max(0, roundCurrency(contractValue - advanceAmount));

  return {
    items: computedItems,
    supplyType,
    taxInclusive,
    subtotal,
    totalDiscount,
    taxableAmount: finalTaxable,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    contractValue,
    advanceAmount,
    balanceAmount,
  };
}
