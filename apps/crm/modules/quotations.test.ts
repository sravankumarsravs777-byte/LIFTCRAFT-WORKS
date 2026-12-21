import { BusinessDivision, GstSupplyType, QuotationItemType, QuotationStatus } from '@lcw/shared';
import {
  ApiError,
  downloadApiFile,
  formatPdfErrorResponse,
  saveStoredSession,
} from './api-client';
import {
  buildQuotationRequestPayload,
  computeFormPricingPreview,
  createInitialQuotationFormState,
  populateFormFromQuotation,
} from './quotation-form';

describe('CRM Quotation Form & PDF Modal Error Handling', () => {
  it('formats 400, 401, 403, 404, and 500 server PDF errors clearly', () => {
    expect(
      formatPdfErrorResponse(400, JSON.stringify({ message: ['items must contain at least 1 element'] })),
    ).toBe('items must contain at least 1 element (400)');
    expect(formatPdfErrorResponse(401, '')).toContain('Session expired or unauthorized');
    expect(formatPdfErrorResponse(403, '')).toContain('Access denied');
    expect(formatPdfErrorResponse(404, '')).toContain('not found (404)');
    expect(formatPdfErrorResponse(500, JSON.stringify({ message: 'Renderer timeout' }))).toContain(
      'Renderer timeout (500)',
    );
  });

  it('computes commercial offer totals matching CGST+SGST, IGST, discount, additional charges & roundOff', () => {
    const base = createInitialQuotationFormState('cust-1');
    base.items = [
      {
        itemType: QuotationItemType.MATERIAL,
        description: 'Elevator Unit',
        hsnSac: '84281011',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 800000,
        discountPercent: 0,
      },
      {
        itemType: QuotationItemType.ADDITIONAL,
        description: 'Transportation',
        hsnSac: '996511',
        quantity: 1,
        unit: 'Lot',
        unitPrice: 50000,
        discountPercent: 0,
      },
    ];
    base.discountPercent = '10';
    base.otherCharges = '15000';
    base.gstRatePercent = '18';
    base.supplyType = GstSupplyType.INTRA_STATE;

    const intra = computeFormPricingPreview(base);
    expect(intra.subtotal).toBe(850000);
    expect(intra.discountAmount).toBe(85000);
    expect(intra.taxableAmount).toBe(780000);
    expect(intra.cgstAmount).toBe(70200);
    expect(intra.sgstAmount).toBe(70200);
    expect(intra.igstAmount).toBe(0);
    expect(intra.grandTotal).toBe(920400);

    base.supplyType = GstSupplyType.INTER_STATE;
    const inter = computeFormPricingPreview(base);
    expect(inter.cgstAmount).toBe(0);
    expect(inter.sgstAmount).toBe(0);
    expect(inter.igstAmount).toBe(140400);
    expect(inter.grandTotal).toBe(920400);
  });

  it('omits internal notes and issueImmediately when building draft preview payloads and restores draft records for editing', () => {
    const form = createInitialQuotationFormState();
    form.customerId = '';
    form.title = 'G+3 Passenger Elevator Proposal';
    form.notes = 'CONFIDENTIAL_MARGIN_DO_NOT_SEND_IN_PREVIEW';
    form.issueImmediately = true;

    const previewPayload = buildQuotationRequestPayload(form, { forPreview: true });
    expect(previewPayload.customerId).toBeUndefined();
    expect(previewPayload.notes).toBeUndefined();
    expect(previewPayload.issueImmediately).toBeUndefined();
    expect(previewPayload.title).toBe('G+3 Passenger Elevator Proposal');

    const savePayload = buildQuotationRequestPayload(form, { forPreview: false });
    expect(savePayload.notes).toBe('CONFIDENTIAL_MARGIN_DO_NOT_SEND_IN_PREVIEW');
    expect(savePayload.issueImmediately).toBe(true);

    const populated = populateFormFromQuotation({
      _id: 'q1',
      quotationCode: 'DRAFT-1234',
      version: 1,
      title: 'Existing Draft',
      division: BusinessDivision.LIFTS_ELEVATORS,
      status: QuotationStatus.DRAFT,
      subtotal: 500000,
      discountPercent: 5,
      discountAmount: 25000,
      taxableAmount: 475000,
      gstRatePercent: 18,
      gstAmount: 85500,
      grandTotal: 560500,
      serviceSubtotal: 500000,
      materialSubtotal: 0,
      labourSubtotal: 0,
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: 'Supply & Install',
          quantity: 1,
          unit: 'Set',
          unitPrice: 500000,
          lineTotal: 500000,
        },
      ],
      createdAt: '2026-12-19T00:00:00.000Z',
    });
    expect(populated.title).toBe('Existing Draft');
    expect(populated.discountPercent).toBe('5');
  });

  it('surfaces backend JSON error messages in downloadApiFile instead of bare HTTP 400', async () => {
    const store = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k) => store.get(k) ?? null,
      key: (i) => Array.from(store.keys())[i] ?? null,
      removeItem: (k) => store.delete(k),
      setItem: (k, v) => store.set(k, v),
    };
    Object.defineProperty(globalThis, 'window', {
      value: { dispatchEvent: jest.fn(), localStorage: storage, sessionStorage: storage },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true });

    saveStoredSession({
      accessToken: 'tok-123',
      user: {
        id: 'u1',
        fullName: 'Test Admin',
        mobile: '9876543210',
        role: 'SUPER_ADMIN',
        permissions: ['*'],
      },
    });

    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ message: 'Customer email or phone missing' }),
    })) as unknown as typeof fetch;

    try {
      await expect(downloadApiFile('/quotations/123/pdf', 'q.pdf')).rejects.toThrow(
        new ApiError('Customer email or phone missing (400)', 400),
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});
