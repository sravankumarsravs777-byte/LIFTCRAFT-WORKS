import { describe, expect, it } from 'vitest';
import { computeQuotePrice, freshQuoteLayout, visibleQuoteSections, quotationFieldSuggestions, buildElevatorPresetQuotation } from '@lcw/shared';
import { renderQuotationPdf, quotationPdfTextIssue, normalizeQuotationPdfText, type QuotationPdfData } from '../src/lib/quotation-pdf';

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
    // PDF table cells wrap across separate text operators. Compare their rendered text in order.
    const renderedText=(pdf:string)=>Array.from(pdf.matchAll(/\(((?:\\.|[^\\()])*)\) Tj ET/g),m=>m[1]).join(' ');
    expect(renderedText(renderQuotationPdf(q))).toContain('Manual custom rail specification');
    field.include=false;
    const pdf=renderQuotationPdf(q);
    expect(renderedText(pdf)).not.toContain('Manual custom rail');
    expect(pdf).toContain('LIFTCRAFT WORKS \\(LCW\\)');
    expect(pdf).toContain('ELEVATOR SOLUTIONS');
    expect(pdf).toContain('QUOTATION');
    expect(pdf).toContain('liftcraftworks.in');
    expect(pdf).toContain('Specification');
    expect(pdf).toContain('Page 1 of 3');
    expect(pdf).toContain('Page 2 of 3');
    expect(pdf).toContain('Page 3 of 3');
    expect(pdf).toContain('Client acceptance / seal & date');
    expect(pdf).toContain('LCW authorized signatory / date');
    expect(pdf).toContain('/GSWatermark gs');
    expect(pdf).toContain('/Logo Do');
    expect(pdf).toContain('AMC SERVICE | 24/7 RESPONSE');
    expect(pdf).toContain('DRAFT QUOTATION');

    // Non-elevator division quotations preserve the branded legacy header/footer untouched
    const cctvLayout=freshQuoteLayout('CCTV_SECURITY');
    const cctvPdf=renderQuotationPdf({...q, division:'CCTV_SECURITY', layout:cctvLayout});
    expect(cctvPdf).toContain('/GSWatermark gs');
    expect(cctvPdf).toContain('/ca 0.055 /CA 0.055');
    expect(cctvPdf).toContain('AMC SERVICE | 24/7 RESPONSE');
  });

  it('generates exact 3-page A4 Elevator Quotation PDFs for Passenger, Goods, and Home Lift presets',()=>{
    for(const presetKey of ['passenger','goods','home'] as const){
      const preset=buildElevatorPresetQuotation(presetKey);
      expect(preset.items.every(item=>['SERVICE','MATERIAL','LABOUR','ADDITIONAL'].includes(item.itemType))).toBe(true);
      const price=computeQuotePrice(preset.items, 0, preset.gstRatePercent);
      const pdf=renderQuotationPdf({
        quotationCode:'LCW/QTN/2026/0124',
        version:1,
        title:preset.title,
        division:'LIFTS_ELEVATORS',
        customer:{
          name:'Srinivas Rao',
          companyName:'Sri Sai Residency',
          billingAddress:'Vishakhapatnam, Andhra Pradesh.',
          primaryMobile:'+91 98765 43210',
          email:'client@example.com',
        },
        createdAt:'2026-12-19T10:00:00.000Z',
        validUntil:'2027-01-18T10:00:00.000Z',
        projectDescription:preset.projectDescription,
        termsAndConditions:preset.termsAndConditions,
        layout:preset.layout,
        ...price,
        draft:false,
      });
      expect(pdf).toContain('/Count 3');
      expect(pdf).toContain('Page 1 of 3');
      expect(pdf).toContain('Page 2 of 3');
      expect(pdf).toContain('Page 3 of 3');
      expect(pdf).toContain('Liftcraft Works \\(LCW\\)');
      expect(pdf).toContain('LCW/QTN/2026/0124');
      expect(pdf).toContain('Cabin Design & Finish');
      expect(pdf).toContain('Key Features & Safety');
      expect(pdf).toContain('Scope of Supply');
      expect(pdf).toContain('Commercial Offer');
      expect(pdf).toContain('Payment Terms');
      expect(pdf).toContain('Warranty, AMC & Delivery');
      expect(pdf).toContain('Terms & Conditions \\(Summary\\)');
      expect(pdf).not.toContain('Client acceptance / seal & date');
    }
  });
  it('retains selected additional project and commercial fields',()=>{
    const q=example();
    const project=q.layout.sections.find(s=>s.id==='project')!;
    project.fields.find(f=>f.id==='quantity')!.value='Two lifts';
    const commercial=q.layout.sections.find(s=>s.id==='commercial')!;
    commercial.fields.find(f=>f.id==='exclusions')!.value='Civil work excluded';
    commercial.fields.find(f=>f.id==='responsibilities')!.value='Customer to provide power';
    const pdf=renderQuotationPdf(q);
    expect(pdf).toContain('Two lifts');
    expect(pdf).toContain('Civil work excluded');
    expect(pdf).toContain('Customer to provide power');
  });
  it('calculates INR amounts and only shows the selected pricing mode',()=>{
    const q=example();
    expect(q.subtotal).toBe(25000);expect(q.discountAmount).toBe(2500);expect(q.gstAmount).toBe(4050);expect(q.grandTotal).toBe(26550);
    q.layout.pricingMode='total'; expect(renderQuotationPdf(q)).not.toContain('Supply and installation');
    q.layout.pricingMode='technical'; const pdf=renderQuotationPdf(q);expect(pdf).not.toContain('Commercial offer');expect(pdf).not.toContain('Grand total');
  });
  it('renders copy/pasted engineering notation without rejecting a saved draft',()=>{
    const q=example();
    q.title='G+3 – 1000 × 1200 mm / 90°';
    q.termsAndConditions='✓ Supply\tand installation\n₹ 5,00,000 • ± 2 mm • 20 m² • ≤ 5';
    expect(quotationPdfTextIssue(q)).toBeUndefined();
    expect(normalizeQuotationPdfText(q.termsAndConditions)).toContain('[x] Supply and installation');
    const pdf=renderQuotationPdf(q);
    expect(pdf).toContain('/WinAnsiEncoding');
    expect(pdf).toContain('Rs. 5,00,000');
    expect(new TextEncoder().encode(pdf).length).toBe(pdf.length);
    expect(pdf).toContain('<= 5');
  });
  it('only includes opted-in illustration and customer contact',()=>{
    const q=example();
    q.customer.email='demo@example.test';
    q.customer.primaryMobile='6000000000';
    expect(renderQuotationPdf(q)).not.toContain('/Illustration Do');
    expect(renderQuotationPdf(q)).not.toContain('demo@example.test');
    q.layout.illustration={include:true,caption:'Reference illustration only'};
    q.layout.includeCustomerContact=true;
    const pdf=renderQuotationPdf(q);
    expect(pdf).toContain('/Illustration Do');
    expect(pdf).toContain('Reference illustration only');
    expect(pdf).toContain('demo@example.test');
    expect(pdf).toContain('6000000000');
    q.layout.includeCustomerContact=false;
    q.layout.illustration.include=false;
    expect(renderQuotationPdf(q)).not.toContain('Reference illustration only');
    expect(renderQuotationPdf(q)).not.toContain('demo@example.test');
  });
  it('pinpoints unsupported visible text but ignores unselected fields and notes',()=>{
    const q=example();
    q.layout.sections[1].fields[1].value='తెలుగు';
    expect(quotationPdfTextIssue(q)).toBeUndefined();
    q.layout.sections[1].fields[1].include=true;
    expect(quotationPdfTextIssue(q)).toContain('Elevator specifications / Model / code');
  });
  it('escapes PDF text, includes logo, paginates and generates correct xref offsets',()=>{
    const q=example(); q.title='Customer (test) \\ lift'; q.termsAndConditions=Array.from({length:90},(_,i)=>'Term '+i+' applies to this project.').join('\n');
    const pdf=renderQuotationPdf(q);expect(pdf).toContain('Customer \\(test\\) \\\\ lift');
    expect(pdf).toContain('/Logo 5 0 R');expect(pdf).toMatch(/\/Count [2-9]/);
    const offset=Number(pdf.match(/startxref\n(\d+)/)?.[1]);expect(pdf.slice(offset,offset+4)).toBe('xref');
    expect(pdf).toContain('Term 89');
  });
});

describe('Division specific quotation creation',()=>{
  it('uses only the selected division catalog and preserves an empty template',()=>{
    const cctv=freshQuoteLayout('CCTV_SECURITY'), electrical=freshQuoteLayout('ELECTRICAL');
    expect(cctv.sections.map(s=>s.id)).toContain('cctv');
    expect(electrical.sections.map(s=>s.id)).toContain('electrical');
    expect(cctv.sections.map(s=>s.id)).not.toContain('elevator');
    expect(electrical.sections.map(s=>s.id)).not.toContain('cctv');
    expect(cctv.sections.every(s=>s.fields.every(f=>f.value===''))).toBe(true);
  });
});
