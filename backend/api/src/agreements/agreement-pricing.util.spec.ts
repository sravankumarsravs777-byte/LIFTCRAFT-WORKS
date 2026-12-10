import { GstSupplyType } from '@lcw/shared';
import { computeAgreementFinancials } from './agreement-pricing.util';

describe('computeAgreementFinancials', () => {
  it('computes intra-state CGST + SGST accurately without double-counting', () => {
    const res = computeAgreementFinancials({
      supplyType: GstSupplyType.INTRA_STATE,
      taxInclusive: false,
      advanceAmount: 50000,
      items: [
        {
          description: '4MP IP Bullet Camera',
          quantity: 4,
          unitPrice: 5000,
          discountPercent: 10,
          gstPercent: 18,
        },
        {
          description: '8-Channel NVR + 2TB HDD',
          quantity: 1,
          unitPrice: 20000,
          discountPercent: 0,
          gstPercent: 18,
        },
      ],
    });

    // Item 1: 4 * 5000 = 20000; 10% disc = 2000; taxable = 18000; tax = 3240
    // Item 2: 1 * 20000 = 20000; 0% disc = 0; taxable = 20000; tax = 3600
    expect(res.subtotal).toBe(40000);
    expect(res.totalDiscount).toBe(2000);
    expect(res.taxableAmount).toBe(38000);
    expect(res.totalTax).toBe(6840);
    expect(res.cgstAmount).toBe(3420);
    expect(res.sgstAmount).toBe(3420);
    expect(res.igstAmount).toBe(0);
    expect(res.contractValue).toBe(44840);
    expect(res.advanceAmount).toBe(44840); // capped at contractValue
    expect(res.balanceAmount).toBe(0);
  });

  it('computes inter-state IGST accurately and extracts tax-inclusive GST cleanly', () => {
    const res = computeAgreementFinancials({
      supplyType: GstSupplyType.INTER_STATE,
      taxInclusive: true,
      advanceAmount: 30000,
      items: [
        {
          description: 'Passenger Elevator Supply',
          quantity: 1,
          unitPrice: 118000,
          gstPercent: 18,
        },
      ],
    });

    expect(res.taxableAmount).toBe(100000);
    expect(res.totalTax).toBe(18000);
    expect(res.cgstAmount).toBe(0);
    expect(res.sgstAmount).toBe(0);
    expect(res.igstAmount).toBe(18000);
    expect(res.contractValue).toBe(118000);
    expect(res.balanceAmount).toBe(88000);
  });

  it('handles EXEMPT supply type with zero GST and manual contractValue fallback when no items', () => {
    const exemptWithItems = computeAgreementFinancials({
      supplyType: GstSupplyType.EXEMPT,
      items: [{ description: 'Maintenance', quantity: 1, unitPrice: 12000, gstPercent: 18 }],
      advanceAmount: 2000,
    });
    expect(exemptWithItems.totalTax).toBe(0);
    expect(exemptWithItems.contractValue).toBe(12000);
    expect(exemptWithItems.balanceAmount).toBe(10000);

    const manualFallback = computeAgreementFinancials({
      items: [],
      contractValue: 250000,
      advanceAmount: 75000,
    });
    expect(manualFallback.contractValue).toBe(250000);
    expect(manualFallback.advanceAmount).toBe(75000);
    expect(manualFallback.balanceAmount).toBe(175000);
  });
});
