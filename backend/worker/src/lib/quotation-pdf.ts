import { brandHeader, brandFooter, PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT } from './pdf-brand';
import { ILLUSTRATION_WIDTH, ILLUSTRATION_HEIGHT, ILLUSTRATION_JPEG_HEX } from './quotation-illustration';
import { visibleQuoteSections, type QuoteLayout, type QuotePriceLine } from '@lcw/shared';

export interface QuotationPdfData {
  quotationCode:string; version:number; title:string; division?:string;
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
  const navy='0.047 0.188 0.333',ink='0.055 0.105 0.19',blue='0.045 0.34 0.57',pale='0.863 0.933 0.980',muted='0.27 0.34 0.42',rule='0.80 0.85 0.90',stripe='0.953 0.969 0.976',white='1 1 1';
  const left=50,right=545,W=right-left,half=(W-16)/2,bottom=76;
  const txt=(s:string,x:number,at:number,size=10,bold=false,color=ink)=>{stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${x} ${at} Tm (${esc(s)}) Tj ET\n`;};
  const rect=(x:number,at:number,w:number,h:number,color:string)=>{stream+=`${color} rg ${x} ${at} ${w} ${h} re f\n`;};
  const line=(at:number,x1=left,x2=right,color=rule,w=.45)=>{stream+=`${color} RG ${w} w ${x1} ${at} m ${x2} ${at} l S\n`;};
  const strokeV=(x:number,top:number,b:number)=>{stream+=`${rule} RG .4 w ${x} ${top} m ${x} ${b} l S\n`;};
  function rightText(s:string,x:number,at:number,size=9,bold=false,color=ink,max=115){
    const fit=Math.min(size,size*max/Math.max(1,width(s,size,bold)));
    txt(s,x-width(s,fit,bold),at,fit,bold,color);
  }
  function start(){
    stream=brandHeader(q.draft?'DRAFT QUOTATION':'QUOTATION','Technical & commercial proposal',q.quotationCode+' / v'+q.version,q.division,esc,left,790,pages.length>0).join('\n')+'\n';
    y=pages.length?792:702;
  }
  function finish(){pages.push(stream);}
  function ensure(h:number){if(y-h<bottom){finish();start();}}
  function multiline(s:string,x:number,at:number,w:number,size=9.5,bold=false,color=ink,leading=12){
    const a=wrap(s,w,size,bold);a.forEach((v,i)=>txt(v,x,at-i*leading,size,bold,color));return a.length*leading;
  }
  function bar(title:string,x:number,top:number,w:number){
    const labels=wrap(title,w-23,12,true);const h=Math.max(24,labels.length*14+9);
    rect(x,top-h,w,h,pale);rect(x,top-h,3,h,navy);
    labels.forEach((v,i)=>txt(v,x+10,top-16-i*14,12,true,navy));return h;
  }
  const barHeight=(s:string,w:number)=>Math.max(24,wrap(s,w-23,12,true).length*14+9);
  function rowMetrics(row:Row,w:number){
    const labelW=w*.38;
    const a=wrap(row[0],labelW-16,10,true),b=wrap(row[1],w-labelW-16,10);
    return {a,b,labelW,h:Math.max(a.length,b.length,1)*13+10};
  }
  const tableHeaderHeight=24;
  function tableHeader(x:number,top:number,w:number){
    rect(x,top-tableHeaderHeight,w,tableHeaderHeight,navy);
    txt('Specification',x+8,top-16,10,true,white);
    txt('Details',x+w*.38+8,top-16,10,true,white);
    return tableHeaderHeight;
  }
  const panelHeight=(p:Panel,w:number)=>barHeight(p.title,w)+tableHeaderHeight+p.rows.reduce((n,r)=>n+rowMetrics(r,w).h,0);
  function drawRow(row:Row,x:number,top:number,w:number,alternate:boolean){
    const {a,b,labelW,h}=rowMetrics(row,w);
    if(alternate)rect(x,top-h,w,h,stripe);
    a.forEach((v,i)=>txt(v,x+6,top-15-i*13,10,true,ink));
    b.forEach((v,i)=>txt(v,x+labelW+8,top-15-i*13,10,false,ink));
    strokeV(x,top,top-h);strokeV(x+w,top,top-h);strokeV(x+labelW,top,top-h);line(top-h,x,x+w);return h;
  }
  function drawPanel(p:Panel,x:number,top:number,w:number){
    let t=top-bar(p.title,x,top,w); t-=tableHeader(x,t,w);
    p.rows.forEach((r,i)=>{t-=drawRow(r,x,t,w,i%2===0);});return top-t;
  }
  function fullPanel(p:Panel){
    const first=p.rows[0];
    ensure(barHeight(p.title,W)+tableHeaderHeight+(first?rowMetrics(first,W).h:0));
    y-=bar(p.title,left,y,W)+5; y-=tableHeader(left,y,W);
    p.rows.forEach((r,i)=>{
      const h=rowMetrics(r,W).h;
      if(y-h<bottom){finish();start();y-=bar(p.title+' (continued)',left,y,W);y-=tableHeader(left,y,W);}
      y-=drawRow(r,left,y,W,i%2===1);
    });
    y-=13;
  }
  function matrix(title:string,headers:string[],rows:string[][]){
    const col=W/headers.length;
    function heading(continued=false){y-=bar(title+(continued?' (continued)':''),left,y,W)+5;if(headers.some(Boolean)){rect(left,y-24,W,24,navy);headers.forEach((h,i)=>txt(h,left+i*col+7,y-16,Math.min(10,10*(col-14)/Math.max(1,width(h,10,true))),true,white));y-=24;}}
    ensure(barHeight(title,W)+55);heading();
    rows.forEach((row,n)=>{
      const cells=row.map(v=>wrap(v,col-14,10));
      const max=Math.max(1,...cells.map(c=>c.length));let at=0;
      while(at<max){
        if(y-25<bottom){finish();start();heading(true);}
        const count=Math.min(max-at,Math.floor((y-bottom-10)/13));
        if(count<1){finish();start();heading(true);continue;}
        const h=count*13+10;
        if(n%2===1)rect(left,y-h,W,h,stripe);
        cells.forEach((c,i)=>{const x=left+i*col;strokeV(x,y,y-h);c.slice(at,at+count).forEach((v,j)=>txt(v,x+7,y-15-j*13,10));});
        strokeV(right,y,y-h);y-=h;line(y);at+=count;
      }
    });y-=12;
  }
  function paragraphBlock(title:string,value:string){
    const paragraphs=value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
    if(!paragraphs.length)return;
    ensure(barHeight(title,W)+22);y-=bar(title,left,y,W)+5;
    for(const p of paragraphs){
      const lines=wrap(p.replace(/^[•-]\s*/,''),W-29,10.3);
      for(let i=0;i<lines.length;i++){
        if(y-17<bottom){finish();start();y-=bar(title+' (continued)',left,y,W)+5;}
        if(i===0)txt('•',left+2,y-12,10.3,true);
        txt(lines[i],left+15,y-12,10.3);y-=15;
      }
      y-=3;
    }
    y-=9;
  }
  start();
  // Customer and document metadata stay at the top; optional fields are never fabricated.
  const projectSection=visibleQuoteSections(q.layout).find(s=>s.id==='project');
  const projectLabel=projectSection?.fields.find(f=>f.id==='building')?.value;
  const locationLabel=projectSection?.fields.find(f=>f.id==='address'||f.id==='location')?.value;
  const a=[q.customer.name,q.customer.companyName,q.customer.billingAddress?'Address: '+q.customer.billingAddress:'',...(q.layout.includeCustomerContact?[q.customer.primaryMobile?'Phone: '+q.customer.primaryMobile:'',q.customer.email?'Email: '+q.customer.email:'']:[])].filter((s):s is string=>!!s);
  const b=[['Quotation No.',q.quotationCode],['Date',date(q.createdAt)],['Validity',date(q.validUntil)],['Project',projectLabel||''],['Location',locationLabel||'']].filter(x=>x[1]);
  const lh=18+a.reduce((n,s,i)=>n+Math.max(1,wrap(s,half-10,i===0?11.5:10,i===0).length)*14,0);
  const rh=b.reduce((n,[,v])=>n+Math.max(1,wrap(v,half-96,10).length)*14,0)+4;
  const metaH=Math.max(lh,rh)+9;
  ensure(metaH);txt('To,',left,y,10.5,false,ink);
  let at=y-16;
  a.forEach((s,i)=>{at-=multiline(s,left,at,half-10,i===0?11.5:10,i===0,i===0?navy:ink,14);});
  let metaY=y;
  b.forEach(([k,v])=>{txt(k,left+half+16,metaY,9.8,true,navy);const lines=wrap(v,half-100,9.8);lines.forEach((v,i)=>txt(v,left+half+108,metaY-i*14,9.8));metaY-=Math.max(1,lines.length)*14;});
  strokeV(left+half+6,y+6,y-metaH+9);y-=metaH+6;
  ensure(28);txt('Technical & Commercial Proposal',left,y,17,true,navy);y-=20;
  for(const v of wrap(q.title,W,10.5,true)){ensure(15);txt(v,left,y,10.5,true,ink);y-=14;}
  y-=8;
  if(q.layout.company.gstin){
    for(const v of wrap('GSTIN: '+q.layout.company.gstin,W,9)){ensure(13);txt(v,left,y,9,false,muted);y-=12;}y-=4;
  }
  const titles:Record<string,string>={'Elevator specifications':'Proposed Elevator - Key Details','Cabin specifications':'Cabin Design & Finish (Proposed)','Safety & accessories':'Key Features & Safety','Commercial terms':'Payment Terms, Warranty, AMC & Delivery'};
  const selected=visibleQuoteSections(q.layout).map(s=>({id:s.id,title:titles[s.title]||s.title,rows:s.fields.map(f=>[f.label,f.value] as Row)}));
  const commercial=selected.filter(s=>s.id==='commercial');
  const nonCommercial=selected.filter(s=>s.id!=='commercial');
  selected.splice(0,selected.length,...nonCommercial);
  const detailed=selected.filter(s=>s.id!=='safety').reduce((n,p)=>n+p.rows.length,0)>=10;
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
    if(detailed&&selected[i].id==='safety'&&y<700){finish();start();}
    const panel=selected[i];
    if(panel.id==='safety'&&panel.title==='Key Features & Safety'){
      const items=panel.rows.map(([label,value])=>label+': '+value);
      const rows:string[][]=[];for(let k=0;k<items.length;k+=2)rows.push([items[k],items[k+1]||'']);
      matrix(panel.title,['',''],rows);
    }else if(panel.id==='cabin'&&panel.title==='Cabin Design & Finish (Proposed)'&&panel.rows.length<=4&&panel.rows.length>1)matrix(panel.title,panel.rows.map(r=>r[0]),[panel.rows.map(r=>r[1])]);
    else fullPanel(panel);
  }
  if(q.layout.includeScope&&q.projectDescription)paragraphBlock('Scope of Supply',q.projectDescription);
  if(q.layout.pricingMode!=='technical'){
    const summary:Row[]=[['Subtotal',money(q.subtotal)],...(q.discountAmount?[['Discount','- '+money(q.discountAmount)] as Row]:[]),['GST ('+q.gstRatePercent+'%)',money(q.gstAmount)]];
    const totalsHeight=summary.reduce((n,r)=>n+rowMetrics(r,W).h,0)+30;
    const itemized=q.layout.pricingMode==='itemized';
    const serialW=48,amountW=118,descW=W-serialW-amountW;
    function itemHeight(i:QuotationPdfData['items'][number]){
      return Math.max(1,wrap(i.description,descW-16,10).length)*13+25;
    }
    const offerHeight=barHeight('Commercial offer (INR)',W)+(itemized?20+q.items.reduce((n,i)=>n+itemHeight(i),0):0)+totalsHeight;
    if(offerHeight<640)ensure(offerHeight);
    const headers=()=>{
      y-=bar('Commercial offer (INR)',left,y,W)+5;
      if(itemized){rect(left,y-24,W,24,navy);txt('Sl. No.',left+7,y-16,9,true,white);txt('Description',left+serialW+8,y-16,10,true,white);rightText('Amount (INR)',right-8,y-16,10,true,white);y-=24;line(y);}
    };
    ensure(45);headers();
    if(itemized)q.items.forEach((i,n)=>{
      const h=itemHeight(i);
      if(y-h<bottom){finish();start();headers();}
      if(n%2===1)rect(left,y-h,W,h,stripe);
      txt(String(n+1),left+18,y-15,10);
      const desc=wrap(i.description,descW-16,10);
      desc.forEach((s,j)=>txt(s,left+serialW+8,y-15-j*13,10));
      const detail=String(i.quantity)+' '+i.unit+' x '+money(i.unitPrice);
      txt(detail,left+serialW+8,y-16-desc.length*13,8.7,false,muted);
      rightText(money(i.lineTotal),right-8,y-15,10,true,ink,amountW-15);
      strokeV(left,y,y-h);strokeV(left+serialW,y,y-h);strokeV(right-amountW,y,y-h);strokeV(right,y,y-h);
      y-=h;line(y);
    });
    if(y-totalsHeight<bottom){finish();start();y-=bar('Commercial summary (INR)',left,y,W);}
    summary.forEach((r,i)=>{const h=rowMetrics(r,W).h;if(i%2===0)rect(left,y-h,W,h,stripe);rightText(r[0],right-amountW-8,y-15,10,true,ink,200);rightText(r[1],right-8,y-15,10,true,ink,amountW-15);strokeV(right-amountW,y,y-h);y-=h;line(y);});
    rect(left,y-29,W,29,navy);txt('Grand total (INR)',left+10,y-18,12,true,white);rightText(money(q.grandTotal),right-10,y-18,13,true,white,250);y-=35;
  }
  for(const panel of commercial){
    if(panel.title!=='Payment Terms, Warranty, AMC & Delivery'){fullPanel(panel);continue;}
    const payment=panel.rows.find(([label])=>label==='Payment schedule');
    if(payment){
      const pieces=payment[1].split(/\s*\/\s*|\s*;\s*/).filter(Boolean);
      const milestones=pieces.map(p=>p.match(/^\s*(\d+(?:\.\d+)?%)\s+(.+)$/));
      if(milestones.length>=2&&milestones.length<=5&&milestones.every(Boolean))matrix('Payment Terms (Proposed)',milestones.map(m=>m![1]),[milestones.map(m=>m![2])]);
      else paragraphBlock('Payment Terms (Proposed)',payment[1]);
    }
    const warranty=panel.rows.filter(([label])=>['Warranty','AMC','Delivery','Installation schedule'].includes(label));
    const other=panel.rows.filter(r=>r!==payment&&!warranty.includes(r));
    if(warranty.length)matrix('Warranty, AMC & Delivery',warranty.map(r=>r[0]),[warranty.map(r=>r[1])]);
    if(other.length)fullPanel({title:'Commercial Conditions',rows:other});
  }
  if(q.layout.includeTerms&&q.termsAndConditions){if(detailed&&y<650){finish();start();}paragraphBlock('Terms & Conditions (Summary)',q.termsAndConditions);}
  if(q.draft){ensure(16);txt('Draft - subject to review',left,y-8,8.5,true,blue);y-=14;}
  if(q.layout.includeSignature){ensure(40);y-=19;line(y,left,left+half-12,muted,.75);line(y,left+half+12,right,muted,.75);txt('Client acceptance / seal & date',left,y-13,8.7,true);txt('LCW authorized signatory / date',left+half+12,y-13,8.7,true);y-=23;}
  finish();
  const objects:string[]=['<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const image=(w:number,h:number,hex:string)=>`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length} >>\nstream\n${hex}\nendstream`;
  objects.push(PDF_LOGO_OBJECT,PDF_WATERMARK_OBJECT);
  const illustrationId=q.layout.illustration?.include?objects.push(image(ILLUSTRATION_WIDTH,ILLUSTRATION_HEIGHT,ILLUSTRATION_JPEG_HEX)):0;
  const kids:number[]=[];
  pages.forEach((content,i)=>{
    const id=objects.length+1;kids.push(id);
    const data=content+brandFooter(i+1,pages.length,{name:q.layout.company.name,phone:q.layout.company.phone,email:q.layout.company.email,website:q.layout.company.website,state:q.layout.company.address||undefined},esc,left).join('\n')+'\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R ${illustrationId?'/Illustration '+illustrationId+' 0 R':''} >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,`<< /Length ${data.length} >>\nstream\n${data}endstream`);
  });
  objects[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let result='%PDF-1.4\n';const offsets=[0];objects.forEach((obj,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=result.length;result+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}
