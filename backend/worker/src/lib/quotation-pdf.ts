import { LCW_QUOTATION_LOGO } from './quotation-logo';
import { ILLUSTRATION_WIDTH, ILLUSTRATION_HEIGHT, ILLUSTRATION_JPEG_HEX } from './quotation-illustration';
import { visibleQuoteSections, type QuoteLayout, type QuotePriceLine } from '@lcw/shared';

export interface QuotationPdfData {
  quotationCode:string; version:number; title:string;
  customer:{name:string;companyName?:string;billingAddress?:string;primaryMobile?:string;email?:string};
  createdAt:string;validUntil?:string;projectDescription?:string;termsAndConditions?:string;
  layout:QuoteLayout;items:(QuotePriceLine & {lineTotal:number})[];
  subtotal:number;discountAmount:number;gstAmount:number;gstRatePercent:number;grandTotal:number;draft:boolean;
}
const money=(n:number)=>'Rs. '+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const win1252:Record<string,number>={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
// Engineering notation and typical copy/paste characters are accepted without mutating the stored quotation.
const substitutions:Record<string,string>={'₹':'Rs. ','−':'-','‐':'-','‑':'-','‒':'-','―':'-','≤':'<=','≥':'>=','≈':'~','≠':'!=','→':'->','←':'<-','↔':'<->','✓':'[x]','✔':'[x]','☑':'[x]','☐':'[ ]','✗':'[ ]','✅':'[x]','❌':'[ ]','◦':'-','▪':'-','●':'-','■':'-','○':'-','‣':'-','⌀':'Dia. ','Ø':'Ø','Ω':'ohm','μ':'µ','λ':'lambda','⁰':'^0','¹':'¹','²':'²','³':'³','⁴':'^4','⁵':'^5','⁶':'^6','⁷':'^7','⁸':'^8','⁹':'^9','₂':'2','₃':'3'};
export function normalizeQuotationPdfText(s:string):string{
  return s.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g,' ').replace(/[\u2028\u2029]/g,'\n').replace(/[\u200b\u200e\u200f\ufeff\ufe0e\ufe0f]/g,'').replace(/./gu,c=>substitutions[c]??c);
}
function byte(c:string){const n=c.codePointAt(0)!;return n>=32&&n<=126||n>=160&&n<=255?n:win1252[c];}
export function quotationPdfTextIssue(q:QuotationPdfData):string|undefined{
  const fields:[string,string|undefined][]=[
    ['Quotation title',q.title],['Customer name',q.customer.name],['Customer company',q.customer.companyName],['Customer address',q.customer.billingAddress],
    ...Object.entries(q.layout.company).map(([key,v])=>['Company '+key,v] as [string,string]),
    ...visibleQuoteSections(q.layout).flatMap(s=>[[s.title,s.title] as [string,string],...s.fields.flatMap(f=>[['Field name: '+f.label,f.label] as [string,string],[s.title+' / '+f.label,f.value] as [string,string]])]),
    ...(q.layout.includeScope?[['Project scope',q.projectDescription] as [string,string|undefined]]:[]),
    ...(q.layout.includeTerms?[['Terms & conditions',q.termsAndConditions] as [string,string|undefined]]:[]),
    ...(q.layout.includeCustomerContact?[['Customer mobile',q.customer.primaryMobile],['Customer email',q.customer.email]] as [string,string|undefined][]:[]),
    ...(q.layout.illustration?.include?[['Image caption',q.layout.illustration.caption] as [string,string]]:[]),
    ...(q.layout.pricingMode==='itemized'?q.items.flatMap((i,n)=>[['Line '+(n+1)+' description',i.description] as [string,string],['Line '+(n+1)+' unit',i.unit] as [string,string]]):[]),
  ];
  for(const [label,value] of fields)if(value){
    const unsupported=[...normalizeQuotationPdfText(value)].find(c=>c!=='\n'&&byte(c)===undefined);
    if(unsupported)return label+': unsupported PDF character "'+unsupported+'". Use English/Latin text or a supported engineering symbol in this field.';
  }
}
function esc(s:string){
  return [...normalizeQuotationPdfText(s)].map(c=>{
    if(c==='\n')return ' ';
    const b=byte(c);
    if(b===undefined)throw new Error('Unsupported quotation PDF character');
    if(b>126)return '\\'+b.toString(8).padStart(3,'0');
    return /[\\()]/.test(c)?'\\'+c:c;
  }).join('');
}
const date=(v?:string)=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toISOString().slice(0,10):'';
function width(v:string,size:number,bold=false){
  let units=0;
  for(const c of normalizeQuotationPdfText(v)){
    if(/[ ilI.,:;!|'\x60]/.test(c))units+=.30;
    else if(/[MW@%&]/.test(c))units+=.94;
    else if(/[A-Z]/.test(c))units+=.75;
    else if(/[mw]/.test(c))units+=.83;
    else if(/[0-9]/.test(c))units+=.58;
    else units+=.60;
  }
  return units*size*(bold?1.045:1);
}
function wrap(v:string,max:number,size:number,bold=false):string[]{
  const out:string[]=[];
  for(const paragraph of normalizeQuotationPdfText(v).split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/)){
      if(!word)continue;
      let part='';const pieces:string[]=[];
      for(const ch of word){if(part&&width(part+ch,size,bold)>max){pieces.push(part);part='';}part+=ch;}if(part)pieces.push(part);
      for(const piece of pieces){const next=line?line+' '+piece:piece;if(line&&width(next,size,bold)>max){out.push(line);line=piece;}else line=next;}
    }
    if(line)out.push(line);
  }
  return out;
}
type Row=[string,string];
type Panel={title:string;rows:Row[]};
export function renderQuotationPdf(q:QuotationPdfData):string{
  const issue=quotationPdfTextIssue(q);if(issue)throw new Error(issue);
  const pages:string[]=[];let stream='',y=0;
  const navy='0.035 0.19 0.35',ink='0.055 0.105 0.19',blue='0.045 0.34 0.57',pale='0.86 0.93 0.97',muted='0.27 0.34 0.42',rule='0.80 0.85 0.90',stripe='0.955 0.972 0.985',white='1 1 1';
  const left=32,right=563,W=right-left,half=(W-12)/2,bottom=65;
  const txt=(s:string,x:number,at:number,size=10,bold=false,color=ink)=>{stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${x} ${at} Tm (${esc(s)}) Tj ET\n`;};
  const rect=(x:number,at:number,w:number,h:number,color:string)=>{stream+=`${color} rg ${x} ${at} ${w} ${h} re f\n`;};
  const line=(at:number,x1=left,x2=right,color=rule,w=.45)=>{stream+=`${color} RG ${w} w ${x1} ${at} m ${x2} ${at} l S\n`;};
  const strokeV=(x:number,top:number,b:number)=>{stream+=`${rule} RG .4 w ${x} ${top} m ${x} ${b} l S\n`;};
  function rightText(s:string,x:number,at:number,size=9,bold=false,color=ink,max=115){
    const fit=Math.min(size,size*max/Math.max(1,width(s,size,bold)));
    txt(s,x-width(s,fit,bold),at,fit,bold,color);
  }
  function start(){
    stream='q /GSWatermark gs 305 0 0 102 145 370 cm /Logo Do Q\n';
    rect(0,768,595,74,white);
    rect(314,768,281,74,navy);
    stream+=`${blue} rg 277 768 m 342 842 l 382 842 l 317 768 l h f\n`;
    stream+='q 168 0 0 56.38 32 778 cm /Logo Do Q\n';
    txt(q.draft?'DRAFT QUOTATION':'QUOTATION',354,812,17,true,white);
    txt('Technical & commercial proposal',354,797,9,false,white);
    wrap(q.quotationCode+' / v'+q.version,195,8).slice(0,2).forEach((v,i)=>txt(v,354,785-i*10,8,false,white));
    line(768,left,right,blue,1);
    y=754;
  }
  function finish(){
    rect(0,0,595,49,navy);
    const details=[q.layout.company.phone,q.layout.company.email,q.layout.company.website].filter(Boolean).join('  |  ');
    const name=q.layout.company.name||'LIFTCRAFT WORKS';
    wrap(name,514,10,true).slice(0,2).forEach((v,i)=>txt(v,left,36-i*10,10,true,white));
    wrap(details,495,8).slice(0,3).forEach((v,i)=>txt(v,left,18-i*8,8,false,white));
    pages.push(stream);
  }
  function ensure(h:number){if(y-h<bottom){finish();start();}}
  function multiline(s:string,x:number,at:number,w:number,size=9.5,bold=false,color=ink,leading=12){
    const a=wrap(s,w,size,bold);a.forEach((v,i)=>txt(v,x,at-i*leading,size,bold,color));return a.length*leading;
  }
  function bar(title:string,x:number,top:number,w:number){
    const labels=wrap(title,w-23,10,true);const h=Math.max(18,labels.length*11+7);
    rect(x,top-h,w,h,pale);rect(x,top-h,3,h,blue);
    labels.forEach((v,i)=>txt(v,x+10,top-12-i*11,10,true,navy));return h;
  }
  const barHeight=(s:string,w:number)=>Math.max(18,wrap(s,w-23,10,true).length*11+7);
  function rowMetrics(row:Row,w:number){
    const labelW=w*.43;
    const a=wrap(row[0],labelW-13,8.7,true),b=wrap(row[1],w-labelW-13,9);
    return {a,b,labelW,h:Math.max(a.length,b.length,1)*10.5+4};
  }
  const panelHeight=(p:Panel,w:number)=>barHeight(p.title,w)+p.rows.reduce((n,r)=>n+rowMetrics(r,w).h,0);
  function drawRow(row:Row,x:number,top:number,w:number,alternate:boolean){
    const {a,b,labelW,h}=rowMetrics(row,w);
    if(alternate)rect(x,top-h,w,h,stripe);
    a.forEach((v,i)=>txt(v,x+6,top-9-i*10.5,8.7,true,muted));
    b.forEach((v,i)=>txt(v,x+labelW+5,top-9-i*10.5,9,false,ink));
    strokeV(x+labelW,top,top-h);line(top-h,x,x+w);return h;
  }
  function drawPanel(p:Panel,x:number,top:number,w:number){
    let t=top-bar(p.title,x,top,w);
    p.rows.forEach((r,i)=>{t-=drawRow(r,x,t,w,i%2===0);});return top-t;
  }
  function fullPanel(p:Panel){
    const first=p.rows[0];
    ensure(barHeight(p.title,W)+(first?rowMetrics(first,W).h:0));
    y-=bar(p.title,left,y,W);
    p.rows.forEach((r,i)=>{
      const h=rowMetrics(r,W).h;
      if(y-h<bottom){finish();start();y-=bar(p.title+' (continued)',left,y,W);}
      y-=drawRow(r,left,y,W,i%2===0);
    });
    y-=8;
  }
  function paragraphBlock(title:string,value:string){
    const lines=wrap(value,W-16,9.5);
    if(!lines.length)return;
    ensure(barHeight(title,W)+18);y-=bar(title,left,y,W);
    for(const v of lines){if(y-17<bottom){finish();start();y-=bar(title+' (continued)',left,y,W);}txt(v,left+8,y-12,9.5);y-=13;}
    y-=8;
  }
  start();
  // Customer and document metadata stay at the top; optional fields are never fabricated.
  const a=[q.customer.name,q.customer.companyName,q.customer.billingAddress,...(q.layout.includeCustomerContact?[q.customer.primaryMobile,q.customer.email]:[])].filter((s):s is string=>!!s);
  const b=[['Date',date(q.createdAt)],['Valid until',date(q.validUntil)]].filter((x)=>x[1]);
  const lh=14+a.reduce((n,s,i)=>n+Math.max(1,wrap(s,half-8,i===0?11:9.5,i===0).length)*12,0);
  const rh=14+b.length*13;
  const metaH=Math.max(lh,rh)+5;
  ensure(metaH);txt('PREPARED FOR',left,y,8,true,blue);txt('QUOTATION DETAILS',left+half+12,y,8,true,blue);
  let at=y-13;
  a.forEach((s,i)=>{at-=multiline(s,left,at,half-8,i===0?11:9.5,i===0,ink,12);});
  b.forEach(([k,v],i)=>{txt(k,left+half+12,y-13-i*13,9,true,muted);txt(v,left+half+91,y-13-i*13,9);});
  strokeV(left+half+5,y+5,y-metaH+5);y-=metaH;line(y,left,right);y-=14;
  for(const v of wrap(q.title,W,17,true)){ensure(24);txt(v,left,y,17,true,navy);y-=21;}
  y-=2;
  if(q.layout.company.address||q.layout.company.gstin){
    const details=[q.layout.company.address,q.layout.company.gstin?'GSTIN: '+q.layout.company.gstin:''].filter(Boolean).join(' | ');
    for(const v of wrap(details,W,8.5)){ensure(13);txt(v,left,y,8.5,false,muted);y-=11;}y-=3;
  }
  if(q.layout.includeScope&&q.projectDescription){
    const scope='Scope of supply: '+q.projectDescription;
    const lines=wrap(scope,W,9.5);
    if(lines.length<=2){ensure(lines.length*12+5);for(const v of lines){txt(v,left,y,9.5);y-=12;}y-=5;}
    else paragraphBlock('Scope of supply',q.projectDescription);
  }
  const selected=visibleQuoteSections(q.layout).map(s=>({title:s.title,rows:s.fields.map(f=>[f.label,f.value] as Row)}));
  const picture=q.layout.illustration;
  if(picture?.include){
    const picW=half-12, picH=picW*ILLUSTRATION_HEIGHT/ILLUSTRATION_WIDTH;
    const caption=wrap(picture.caption,picW-8,8);
    const photoHeight=picH+8+caption.length*9;
    const first=selected[0];
    // Use a paired photo + selected technical panel when it is compact; otherwise photo stays separate.
    const paired=first&&panelHeight(first,half)<=320;
    const blockH=Math.max(photoHeight,paired?panelHeight(first,half):0);
    ensure(blockH+8);stream+=`q ${picW} 0 0 ${picH} ${left} ${y-picH} cm /Illustration Do Q\n`;
    caption.forEach((v,i)=>txt(v,left+4,y-picH-9-i*9,8,false,muted));
    if(paired){drawPanel(first,left+half+12,y,half);selected.shift();}
    y-=blockH+8;
  }
  for(let i=0;i<selected.length;i++){
    const panel=selected[i],next=selected[i+1];
    const pH=panelHeight(panel,half),nH=next?panelHeight(next,half):Infinity;
    if(next&&pH<=265&&nH<=265){const h=Math.max(pH,nH);ensure(h);drawPanel(panel,left,y,half);drawPanel(next,left+half+12,y,half);y-=h+8;i++;}
    else fullPanel(panel);
  }
  if(q.layout.pricingMode!=='technical'){
    const summary:Row[]=[['Subtotal',money(q.subtotal)],...(q.discountAmount?[['Discount','- '+money(q.discountAmount)] as Row]:[]),['GST ('+q.gstRatePercent+'%)',money(q.gstAmount)]];
    const totalsHeight=summary.reduce((n,r)=>n+rowMetrics(r,W).h,0)+30;
    const itemized=q.layout.pricingMode==='itemized';
    const descW=258,qtyW=70,rateW=91;
    function itemHeight(i:QuotationPdfData['items'][number]){
      return Math.max(wrap(i.description,descW-13,9).length,wrap(i.quantity+' '+i.unit,qtyW-10,8.5).length,1)*12+8;
    }
    const offerHeight=barHeight('Commercial offer (INR)',W)+(itemized?20+q.items.reduce((n,i)=>n+itemHeight(i),0):0)+totalsHeight;
    if(offerHeight<640)ensure(offerHeight);
    const headers=()=>{
      y-=bar('Commercial offer (INR)',left,y,W);
      if(itemized){rect(left,y-19,W,19,stripe);txt('Description',left+6,y-12,9,true);txt('Qty / unit',left+descW+5,y-12,9,true);rightText('Rate',left+descW+qtyW+rateW-5,y-12,9,true);rightText('Amount',right-6,y-12,9,true);y-=19;line(y);}
    };
    ensure(45);headers();
    if(itemized)q.items.forEach((i,n)=>{
      const h=itemHeight(i);
      if(y-h<bottom){finish();start();headers();}
      if(n%2===0)rect(left,y-h,W,h,stripe);
      wrap(i.description,descW-13,9).forEach((s,j)=>txt(s,left+6,y-12-j*12,9));
      wrap(i.quantity+' '+i.unit,qtyW-10,8.5).forEach((s,j)=>txt(s,left+descW+5,y-12-j*12,8.5));
      rightText(money(i.unitPrice),left+descW+qtyW+rateW-5,y-12,8.5,false,ink,rateW-9);
      rightText(money(i.lineTotal),right-6,y-12,9,true,ink,W-descW-qtyW-rateW-12);
      y-=h;line(y);
    });
    if(y-totalsHeight<bottom){finish();start();y-=bar('Commercial summary (INR)',left,y,W);}
    summary.forEach((r,i)=>{const h=rowMetrics(r,W).h;if(i%2===0)rect(left,y-h,W,h,stripe);txt(r[0],left+7,y-11,9,true,muted);rightText(r[1],right-8,y-11,10,true);y-=h;line(y);});
    rect(left,y-29,W,29,navy);txt('Grand total (INR)',left+10,y-18,12,true,white);rightText(money(q.grandTotal),right-10,y-18,13,true,white,250);y-=35;
  }
  if(q.layout.includeTerms&&q.termsAndConditions)paragraphBlock('Terms & conditions',q.termsAndConditions);
  if(q.draft){ensure(16);txt('Draft - subject to review',left,y-8,8.5,true,blue);y-=14;}
  if(q.layout.includeSignature){ensure(40);y-=19;line(y,left,left+half-12,muted,.75);line(y,left+half+12,right,muted,.75);txt('Client acceptance / seal & date',left,y-13,8.7,true);txt('LCW authorized signatory / date',left+half+12,y-13,8.7,true);y-=23;}
  finish();
  const objects:string[]=['<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const image=(w:number,h:number,hex:string)=>`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length} >>\nstream\n${hex}\nendstream`;
  objects.push(image(298,100,LCW_QUOTATION_LOGO),'<< /Type /ExtGState /ca 0.055 /CA 0.055 >>');
  const illustrationId=q.layout.illustration?.include?objects.push(image(ILLUSTRATION_WIDTH,ILLUSTRATION_HEIGHT,ILLUSTRATION_JPEG_HEX)):0;
  const kids:number[]=[];
  pages.forEach((content,i)=>{
    const id=objects.length+1;kids.push(id);
    const data=content+`BT ${white} rg /F1 8 Tf 1 0 0 1 542 12 Tm (${i+1}/${pages.length}) Tj ET\n`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R ${illustrationId?'/Illustration '+illustrationId+' 0 R':''} >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,`<< /Length ${data.length} >>\nstream\n${data}endstream`);
  });
  objects[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let result='%PDF-1.4\n';const offsets=[0];objects.forEach((obj,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=result.length;result+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}
