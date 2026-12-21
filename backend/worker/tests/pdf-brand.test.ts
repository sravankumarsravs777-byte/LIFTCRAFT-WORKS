import { describe, expect, it } from 'vitest';
import { buildLcwPdfBytes } from '../src/lib/pdf';
import { brandDivision, PDF_CONTACT } from '../src/lib/pdf-brand';

describe('LCW universal document identity', () => {
  const documents = ['TAX INVOICE', 'PAYMENT RECEIPT', 'AGREEMENT', 'AMC CONTRACT', 'TECHNICIAN PROJECT PAYMENT SLIP', 'FIELD SERVICE REPORT'];
  it.each(documents)('brands %s without changing the supplied contents', (title) => {
    const pdf = new TextDecoder().decode(buildLcwPdfBytes({
      title, documentCode: 'LCW-QA-001', division: 'CCTV_SECURITY',
      lines: ['Customer: Test only', 'Grand Total: INR 118000', 'Reference: TEST-REF'],
    }));
    expect(pdf).toContain('/MediaBox [0 0 595 842]');
    expect(pdf).toContain(title);
    expect(pdf).toContain('CCTV & SECURITY SYSTEMS');
    expect(pdf).toContain('LCW-QA-001');
    expect(pdf).toContain('INR 118000');
    expect(pdf).toContain('/GSWatermark gs');
    expect(pdf.match(/\/Logo Do/g)).toHaveLength(3);
    expect(pdf).toContain(PDF_CONTACT.phone);
    expect(pdf).toContain(PDF_CONTACT.website);
    expect(pdf).toContain(PDF_CONTACT.service);
    expect(pdf).toContain('Page 1 of 1');
    expect(pdf.slice(Number(pdf.match(/startxref\n(\d+)/)?.[1]), -1)).toMatch(/^xref/);
  });
  it('retains department labels and adds the same identity to every page', () => {
    expect(brandDivision('LIFTS_ELEVATORS')).toBe('ELEVATOR SOLUTIONS');
    expect(brandDivision('ELECTRICAL')).toBe('ELECTRICAL SERVICES');
    const pdf = new TextDecoder().decode(buildLcwPdfBytes({
      title: 'REPORT', lines: Array.from({ length: 100 }, (_, i) => 'Entry ' + (i+1) + ': ' + 'Long report value. '.repeat(14)),
    }));
    const total = Number(pdf.match(/\/Count (\d+)/)?.[1]);
    expect(total).toBeGreaterThan(2);
    expect(pdf.match(/AMC SERVICE \| 24\/7 RESPONSE/g)).toHaveLength(total);
    expect(pdf).toContain('Entry 100:');
    expect(pdf).toContain('Page ' + total + ' of ' + total);
  });
});

describe('LCW reference document sections',()=>{
  it('renders party, actual item data, grand total, terms, and page numbers',()=>{
    const pdf=new TextDecoder().decode(buildLcwPdfBytes({
      title:'TAX INVOICE',documentCode:'LCW-TEST-DRAFT',division:'ELECTRICAL',
      party:['Demo customer','Sample address'],metadata:[['Date','21 Dec 2026']],lines:[],
      sections:[{title:'Invoice Items',columns:['Sl. No.','Description','Amount (INR)'],rows:[['1','Cable installation','Rs. 1,000.00']],summary:[['Sub Total','Rs. 1,000.00'],['GST','Rs. 180.00']],total:'Rs. 1,180.00'},{title:'Terms & Conditions (Summary)',paragraphs:['Test payment terms']}],
    }));
    for(const text of ['Demo customer','Cable installation','Rs. 1,180.00','Test payment terms','ELECTRICAL SERVICES','Page 1 of 1'])expect(pdf).toContain(text);
  });
});
