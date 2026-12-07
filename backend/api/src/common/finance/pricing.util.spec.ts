import { QuotationItemType } from '@lcw/shared';
import { computeDocumentPricing } from './pricing.util';

describe('computeDocumentPricing', () => {
  it('computes category subtotals, discount, taxable amount, GST, and grand total', () => {
    const result = computeDocumentPricing({
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: 'Lift engineering & GAD',
          quantity: 1,
          unitPrice: 50000,
        },
        {
          itemType: QuotationItemType.MATERIAL,
          description: 'Traction machine & controller',
          quantity: 2,
          unitPrice: 120000,
        },
        {
          itemType: QuotationItemType.LABOUR,
          description: 'Erection & commissioning team',
          quantity: 1,
          unitPrice: 60000,
        },
        {
          itemType: QuotationItemType.ADDITIONAL,
          description: 'Scaffolding & crane rigging charges',
          quantity: 1,
          unitPrice: 10000,
        },
      ],
      discountPercent: 10,
      gstRatePercent: 18,
    });

    expect(result.serviceSubtotal).toBe(50000);
    expect(result.materialSubtotal).toBe(240000);
    expect(result.labourSubtotal).toBe(60000);
    expect(result.additionalSubtotal).toBe(10000);
    expect(result.subtotal).toBe(360000);
    expect(result.discountAmount).toBe(36000);
    expect(result.taxableAmount).toBe(324000);
    expect(result.gstAmount).toBe(58320);
    expect(result.grandTotal).toBe(382320);
  });
});
