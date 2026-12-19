import { LCW_QUOTATION_LOGO } from './quotation-logo';
import { visibleQuoteSections, type QuoteLayout, type QuotePriceLine } from '@lcw/shared';

export interface QuotationPdfData {
  quotationCode: string; version: number; title: string; customer: { name: string; companyName?: string; billingAddress?: string };
  createdAt: string; validUntil?: string; projectDescription?: string; termsAndConditions?: string;
  layout: QuoteLayout; items: (QuotePriceLine & {lineTotal: number})[];
  subtotal: number; discountAmount: number; gstAmount: number; gstRatePercent: number; grandTotal: number; draft: boolean;
}
const money=(n:number)=>'Rs. '+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const clean=(s:string)=>s.replace(/₹/g,'Rs. ').replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/•/g,'-').replace(/\r/g,'').replace(/[^\x20-\x7e\n]/g,'?');
const esc=(s:string)=>clean(s).replace(/([\\()])/g,'\\$1').replace(/\n/g,' ');
const date=(v?:string)=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toISOString().slice(0,10):'';
// Conservative glyph widths for standard Helvetica; wrap on physical page widths, not character counts.
function width(v:string,size:number,bold=false){
  let units=0;
  for(const c of clean(v)){
    if(/[ ilI.,:;!|'\x60]/.test(c))units+=0.32;
    else if(/[MW@%&]/.test(c))units+=0.94;
    else if(/[A-Z]/.test(c))units+=0.76;
    else if(/[mw]/.test(c))units+=0.86;
    else if(/[0-9]/.test(c))units+=0.58;
    else units+=0.60;
  }
  return units*size*(bold?1.045:1);
}
function wrap(v:string,max:number,size:number,bold=false):string[]{
  const out:string[]=[];
  for(const paragraph of clean(v).split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/)){
      if(!word)continue;
      let part='';
      const pieces:string[]=[];
      for(const ch of word){if(part&&width(part+ch,size,bold)>max){pieces.push(part);part='';}part+=ch;}if(part)pieces.push(part);
      for(const piece of pieces){const next=line?line+' '+piece:piece;if(line&&width(next,size,bold)>max){out.push(line);line=piece;}else line=next;}
    }
    if(line)out.push(line);
  }
  return out;
}

// An original LCW A4 design: original logo, pale center watermark, consistent two-column specification tables,
// compact commercial summary, repeated page header/footer, and blank acceptance/signatory lines.
export function renderQuotationPdf(q:QuotationPdfData): string {
  const pages:string[]=[];
  let stream='', y=0;
  const navy='0.102 0.173 0.263', blue='0.118 0.584 0.816', muted='0.29 0.36 0.45', light='0.88 0.91 0.94';
  const left=38,right=557,split=224,bodyWidth=right-left;
  const txt=(s:string,x:number,at:number,size=10,bold=false,color=navy)=>{
    stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${x} ${at} Tm (${esc(s)}) Tj ET\n`;
  };
  const line=(at:number,x1=left,x2=right,color=light,w=.45)=>{stream+=`${color} RG ${w} w ${x1} ${at} m ${x2} ${at} l S\n`;};
  function start(){
    // Draw the original logo at 5.5% opacity under all content. The header remains fully opaque.
    stream='q /GSWatermark gs 310 0 0 104 142.5 369 cm /Logo Do Q\n';
    stream+=`${navy} rg 38 811 519 5 re f\nq 155 0 0 52 38 749 cm /Logo Do Q\n`;
    txt(q.draft?'DRAFT QUOTATION':'QUOTATION',385,785,13,true,blue);
    wrap(q.quotationCode+' / v'+q.version,170,9).slice(0,3).forEach((v,i)=>txt(v,385,769-i*11,9,false,muted));
    line(738,left,right,blue,.9);y=712;
  }
  function finish(){
    line(56,left,right,light,.8);
    const footer=[q.layout.company.phone,q.layout.company.email,q.layout.company.website].filter(Boolean).join('  |  ');
    wrap(footer,450,8).slice(0,3).forEach((v,i)=>txt(v,left,41-i*10,8,false,muted));
    pages.push(stream);
  }
  function ensure(h:number){if(y-h<70){finish();start();}}
  function heading(value:string,firstRowHeight=20){
    const rows=wrap(value,bodyWidth-18,11,true);
    ensure(rows.length*15+20+Math.min(firstRowHeight,540));y-=7;
    stream+=`${blue} rg ${left} ${y-3} 3 13 re f\n`;
    for(const v of rows){txt(v,left+10,y,11,true,navy);y-=15;}
    line(y+5,left,right,light,.75);y-=7;
  }
  const rowHeight=(label:string,value:string)=>Math.max(wrap(label,split-left-21,9,true).length,wrap(value,right-split-8,10).length,1)*13+7;
  function row(label:string,value:string){
    const a=wrap(label,split-left-21,9,true),b=wrap(value,right-split-8,10);
    const count=Math.max(a.length,b.length,1),h=count*13+7;
    // All allowed quote field values fit one content page; preserve the row as a unit where possible.
    ensure(Math.min(h,610));
    for(let i=0;i<count;i++){
      ensure(15);
      if(a[i])txt(a[i],left+4,y,9,true,muted);
      if(b[i])txt(b[i],split,y,10,false,navy);
      y-=13;
    }
    line(y+4);y-=7;
  }
  function paragraph(value:string,max=bodyWidth,size=10){for(const v of wrap(value,max,size)){ensure(15);txt(v,left,y,size);y-=14;}y-=2;}
  start();
  for(const v of wrap(q.title,bodyWidth,17,true)){ensure(24);txt(v,left,y,17,true);y-=21;}
  y-=4;
  row('Prepared for',[q.customer.name,q.customer.companyName,q.customer.billingAddress].filter(Boolean).join(' | '));
  row('Quotation date / Valid until',[date(q.createdAt),date(q.validUntil)].filter(Boolean).join(' / '));
  if(q.layout.company.name!=='LIFTCRAFT WORKS')row('Company',q.layout.company.name);
  if(q.layout.company.address)row('Registered address',q.layout.company.address);
  if(q.layout.company.gstin)row('GSTIN',q.layout.company.gstin);
  if(q.layout.includeScope&&q.projectDescription)row('Project scope',q.projectDescription);
  for(const section of visibleQuoteSections(q.layout)){const first=section.fields[0];heading(section.title,rowHeight(first.label,first.value));for(const f of section.fields)row(f.label,f.value);}
  if(q.layout.pricingMode!=='technical'){
    const itemRows=q.layout.pricingMode==='itemized'?q.items.map(i=>[i.description,i.quantity+' '+i.unit+' x '+money(i.unitPrice)+' = '+money(i.lineTotal)] as const):[];
    const totals:[string,string][]=[['Subtotal',money(q.subtotal)],...(q.discountAmount?[['Discount','- '+money(q.discountAmount)] as [string,string]]:[]),['GST ('+q.gstRatePercent+'%)',money(q.gstAmount)]];
    const summaryHeight=totals.reduce((n,[k,v])=>n+rowHeight(k,v),0)+42;
    const commercialHeight=35+itemRows.reduce((n,[k,v])=>n+rowHeight(k,v),0)+summaryHeight;
    if(commercialHeight<=620)ensure(commercialHeight);
    const first=itemRows[0]||totals[0];
    heading('Commercial offer (INR)',rowHeight(first[0],first[1]));
    for(const [k,v] of itemRows)row(k,v);
    if(y-summaryHeight<70){finish();start();heading('Commercial summary (INR)',summaryHeight);}
    for(const [k,v] of totals)row(k,v);
    ensure(42);
    stream+=`${navy} rg ${left} ${y-17} ${bodyWidth} 34 re f\n`;
    txt('Grand total',left+10,y,12,true,'1 1 1');
    const total=money(q.grandTotal);
    txt(total,Math.max(235,right-12-width(total,14,true)),y,14,true,'1 1 1');y-=35;
  }
  if(q.layout.includeTerms&&q.termsAndConditions){heading('Terms & conditions',20);paragraph(q.termsAndConditions);}
  if(q.draft){ensure(35);txt('Draft - subject to review',left,y,9,true,blue);y-=13;paragraph('Specifications and commercial terms are not final until authorized review.',bodyWidth,8);}
  if(q.layout.includeSignature){
    ensure(64);y-=31;
    line(y,left,left+227,muted,.65);line(y,split+60,right,muted,.65);
    txt('Client acceptance / seal & date',left,y-13,9,true);
    txt('LCW authorized signatory / date',split+60,y-13,9,true);y-=26;
  }
  finish();
  const objects:string[]=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  objects.push(`<< /Type /XObject /Subtype /Image /Width 298 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${LCW_QUOTATION_LOGO.length} >>\nstream\n${LCW_QUOTATION_LOGO}\nendstream`);
  objects.push('<< /Type /ExtGState /ca 0.055 /CA 0.055 >>');
  const kids:number[]=[];
  pages.forEach((content,i)=>{
    const pageId=objects.length+1;kids.push(pageId);
    const data=content+`BT ${muted} rg /F1 8 Tf 1 0 0 1 521 41 Tm (${i+1}/${pages.length}) Tj ET\n`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pageId+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,`<< /Length ${data.length} >>\nstream\n${data}endstream`);
  });
  objects[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let result='%PDF-1.4\n';const offsets=[0];objects.forEach((obj,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=result.length;result+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}
