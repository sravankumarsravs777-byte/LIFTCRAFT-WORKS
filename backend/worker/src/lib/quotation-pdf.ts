import { LCW_QUOTATION_LOGO } from './quotation-logo';
import { visibleQuoteSections, type QuoteLayout, type QuotePriceLine } from '@lcw/shared';

export interface QuotationPdfData {
  quotationCode: string; version: number; title: string; customer: { name: string; companyName?: string; billingAddress?: string };
  createdAt: string; validUntil?: string; projectDescription?: string; termsAndConditions?: string;
  layout: QuoteLayout; items: (QuotePriceLine & {lineTotal: number})[];
  subtotal: number; discountAmount: number; gstAmount: number; gstRatePercent: number; grandTotal: number; draft: boolean;
}
const money = (n:number) => 'Rs. '+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const clean = (s:string) => s.replace(/₹/g,'Rs. ').replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/•/g,'-').replace(/\r/g,'').replace(/[^\x20-\x7e\n]/g,'?');
const esc = (s:string)=>clean(s).replace(/([\\()])/g,'\\$1').replace(/\n/g,' ');
const date = (v?:string)=>v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString().slice(0,10) : '';
// Dependency-free, A4 PDF with validated xref offsets, repeated headers and auto pagination.
export function renderQuotationPdf(q:QuotationPdfData): string {
  const pages:string[]=[];
  let stream='', y=0;
  const navy='0.102 0.173 0.263', blue='0.118 0.584 0.816', muted='0.29 0.36 0.45';
  const txt=(s:string,x:number,at:number,size=10,bold=false,color=navy)=>{
    stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${x} ${at} Tm (${esc(s)}) Tj ET\n`;
  };
  const rule=(at:number)=>{stream+=`0.88 0.91 0.94 RG 0.5 w 38 ${at} m 557 ${at} l S\n`;};
  function start(){
    stream='q 149 0 0 50 38 755 cm /Logo Do Q\n';
    if(q.layout.company.name !== 'LIFTCRAFT WORKS')txt(q.layout.company.name,38,750,10,true);
    txt(q.draft?'DRAFT QUOTATION':'QUOTATION',400,778,13,true,blue);
    txt(q.quotationCode+'  /  v'+q.version,400,761,9,false,muted);
    rule(738);y=720;
  }
  function finish(){rule(54); const contact=[q.layout.company.phone,q.layout.company.email,q.layout.company.website].filter(Boolean).join('  |  ');wrap(contact,96).slice(0,2).forEach((line,i)=>txt(line,38,39-i*12,8,false,muted));pages.push(stream);}
  function ensure(h:number){if(y-h<70){finish();start();}}
  function wrap(value:string,max:number){const out:string[]=[];for(const p of clean(value).split('\n')){let row='';for(const word of p.split(/\s+/)){if(!word)continue;const parts=word.match(new RegExp('.{1,'+max+'}','g'))||[];for(const part of parts){if(row && row.length+part.length+1>max){out.push(row);row='';}row+=(row?' ':'')+part;}}if(row)out.push(row);}return out;}
  function heading(value:string){ensure(38);y-=8;for(const line of wrap(value,75)){ensure(18);txt(line,38,y,11,true,blue);y-=16;}rule(y+4);y-=10;}
  function row(label:string,value:string){const labels=wrap(label,24), values=wrap(value,63); const count=Math.max(labels.length,values.length);for(let i=0;i<count;i++){ensure(14);if(labels[i])txt(labels[i],38,y,9,true,muted);if(values[i])txt(values[i],205,y,10);y-=14;}y-=4;}
  start();
  for(const line of wrap(q.title,53)){ensure(22);txt(line,38,y,15,true);y-=20;}
  row('Customer',[q.customer.name,q.customer.companyName,q.customer.billingAddress].filter(Boolean).join(' | '));
  row('Date / Valid until',[date(q.createdAt),date(q.validUntil)].filter(Boolean).join(' / '));
  if(q.layout.company.address)row('Company address',q.layout.company.address);
  if(q.layout.company.gstin)row('GSTIN',q.layout.company.gstin);
  if(q.layout.includeScope && q.projectDescription)row('Project scope',q.projectDescription);
  for(const section of visibleQuoteSections(q.layout)){heading(section.title);for(const f of section.fields)row(f.label,f.value);}
  if(q.layout.pricingMode!=='technical'){
    heading('Commercial offer (INR)');
    if(q.layout.pricingMode==='itemized')for(const i of q.items)row(i.description,i.quantity+' '+i.unit+' x '+money(i.unitPrice)+' = '+money(i.lineTotal));
    row('Subtotal',money(q.subtotal));if(q.discountAmount)row('Discount','- '+money(q.discountAmount));
    row('GST ('+q.gstRatePercent+'%)',money(q.gstAmount));
    ensure(42);stream+=`0.92 0.96 0.99 rg 38 ${y-19} 519 34 re f\n`;txt('Grand total',48,y,12,true);txt(money(q.grandTotal),345,y,14,true,blue);y-=37;
  }
  if(q.layout.includeTerms && q.termsAndConditions){heading('Terms & conditions');for(const line of wrap(q.termsAndConditions,86)){ensure(14);txt(line,38,y);y-=14;}}
  if(q.draft){heading('Draft - subject to review');row('Status','Specifications and commercial terms are not final until authorized review.');}
  if(q.layout.includeSignature && !q.draft){ensure(72);y-=45;rule(y);txt('Authorized signatory',38,y-13,9,true);y-=26;}
  finish();
  const objects:string[]=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  objects.push(`<< /Type /XObject /Subtype /Image /Width 298 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${LCW_QUOTATION_LOGO.length} >>\nstream\n${LCW_QUOTATION_LOGO}\nendstream`);
  const kids:number[]=[];
  pages.forEach((content,i)=>{const pageId=objects.length+1; kids.push(pageId);const data=content+`BT ${muted} rg /F1 8 Tf 1 0 0 1 510 38 Tm (${i+1}/${pages.length}) Tj ET\n`;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pageId+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> >> >>`,`<< /Length ${data.length} >>\nstream\n${data}endstream`);});
  objects[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let result='%PDF-1.4\n'; const offsets=[0];objects.forEach((obj,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=result.length;result+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}
