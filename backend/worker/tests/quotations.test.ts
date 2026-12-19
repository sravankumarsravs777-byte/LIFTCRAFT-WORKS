import { describe, expect, it } from 'vitest';
import { computeQuotePrice, freshQuoteLayout, visibleQuoteSections, quotationFieldSuggestions } from '@lcw/shared';
import { renderQuotationPdf, type QuotationPdfData } from '../src/lib/quotation-pdf';

function example():QuotationPdfData {
  const layout=freshQuoteLayout();
  layout.sections[1].fields[0].value='Passenger elevator';
  layout.sections[1].fields[1].value='Hidden model abc';
  layout.sections[1].fields[1].include=false;
  layout.sections[2].fields[0].value='SS 304';
  layout.sections[2].include=false;
  const price=computeQuotePrice([{itemType:'SERVICE',description:'Supply and installation',quantity:2,unit:'lot',unitPrice:12500}],10,18);
  return {quotationCode:'LCW-TEST',version:1,title:'Elevator proposal',customer:{name:'Test customer'},createdAt:'2026-12-19',layout, ...price, projectDescription:'Project description',termsAndConditions:'Payment as agreed',draft:true};
}
describe('Dynamic quotation content',()=>{
  it('keeps blank and disabled fields out of PDF content',()=>{
    const q=example();
    expect(visibleQuoteSections(q.layout).map(s=>s.title)).toEqual(['Elevator specifications']);
    const pdf=renderQuotationPdf(q);
    expect(pdf).toContain('Passenger elevator');
    expect(pdf).not.toContain('Hidden model abc');
    expect(pdf).not.toContain('SS 304');
    expect(pdf).not.toContain('Cabin specifications');
    expect(pdf).not.toContain('Capacity (persons');
  });
  it('includes reference-based fields without prefilled dimensions and prints original-logo watermark',()=>{
    const q=example();
    const fresh=freshQuoteLayout();
    expect(fresh.sections.map(s=>s.id)).toContain('hoistway');
    expect(fresh.sections.map(s=>s.id)).toContain('components');
    expect(fresh.sections.every(s=>s.fields.every(f=>f.value===''))).toBe(true);
    expect(quotationFieldSuggestions('components','driveBrand')).toContain('Yaskawa');
    expect(quotationFieldSuggestions('hoistway','wellWidth')).toContain('To be confirmed after site survey');
    const field=q.layout.sections.find(s=>s.id==='components')!.fields.find(f=>f.id==='guideRails')!;
    field.value='Manual custom rail specification';
    expect(renderQuotationPdf(q)).toContain('Manual custom rail specification');
    field.include=false;
    const pdf=renderQuotationPdf(q);
    expect(pdf).not.toContain('Manual custom rail specification');
    expect(pdf).toContain('/GSWatermark gs');
    expect(pdf).toContain('/ca 0.055 /CA 0.055');
    expect(pdf).toContain('Client acceptance / seal & date');
    expect(pdf).toContain('LCW authorized signatory / date');
  });
  it('calculates INR amounts and only shows the selected pricing mode',()=>{
    const q=example();
    expect(q.subtotal).toBe(25000);expect(q.discountAmount).toBe(2500);expect(q.gstAmount).toBe(4050);expect(q.grandTotal).toBe(26550);
    q.layout.pricingMode='total'; expect(renderQuotationPdf(q)).not.toContain('Supply and installation');
    q.layout.pricingMode='technical'; const pdf=renderQuotationPdf(q);expect(pdf).not.toContain('Commercial offer');expect(pdf).not.toContain('Grand total');
  });
  it('escapes PDF text, includes logo, paginates and generates correct xref offsets',()=>{
    const q=example(); q.title='Customer (test) \\ lift'; q.termsAndConditions=Array.from({length:90},(_,i)=>'Term '+i+' applies to this project.').join('\n');
    const pdf=renderQuotationPdf(q);expect(pdf).toContain('Customer \\(test\\) \\\\ lift');
    expect(pdf).toContain('/Logo 5 0 R');expect(pdf).toMatch(/\/Count [2-9]/);
    const offset=Number(pdf.match(/startxref\n(\d+)/)?.[1]);expect(pdf.slice(offset,offset+4)).toBe('xref');
    expect(pdf).toContain('Term 89');
  });
});
