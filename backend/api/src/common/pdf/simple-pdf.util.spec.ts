import { buildSimplePdf } from './simple-pdf.util';

describe('buildSimplePdf', () => {
  it('generates a valid %PDF-1.4 document with searchable lines and xref table', () => {
    const pdf = buildSimplePdf('Quotation LCW-QUO-0001', [
      { text: 'Customer: Apex Towers', bold: true },
      { text: 'Passenger Elevator Supply & Installation (Rs. 1,500,000)' },
    ]);

    const raw = pdf.toString('utf8');
    expect(raw.startsWith('%PDF-1.4')).toBe(true);
    expect(raw).toContain('LIFTCRAFT WORKS \\(LCW\\)');
    expect(raw).toContain('Customer: Apex Towers');
    expect(raw).toContain('xref');
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
