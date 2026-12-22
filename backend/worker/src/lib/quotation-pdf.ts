import { brandHeader, brandFooter, PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT } from './pdf-brand';
import { ILLUSTRATION_WIDTH, ILLUSTRATION_HEIGHT, ILLUSTRATION_JPEG_HEX } from './quotation-illustration';
import { BusinessDivision, LCW_BRAND, QUOTE_COMPANY, visibleQuoteSections, type QuoteLayout, type QuotePriceLine } from '@lcw/shared';

export interface QuotationPdfData {
  quotationCode:string; version:number; title:string; division?:string;
  customer:{name:string;companyName?:string;billingAddress?:string;primaryMobile?:string;email?:string};
  createdAt:string;validUntil?:string;projectDescription?:string;termsAndConditions?:string;
  layout:QuoteLayout;items:(QuotePriceLine & {lineTotal:number})[];
  subtotal:number;discountPercent?:number;discountAmount:number;gstAmount:number;gstRatePercent:number;grandTotal:number;draft:boolean;
}
const money=(n:number)=>'Rs. '+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const formatInrClean=(n:number)=>{const v=Math.round((Number(n||0)+Number.EPSILON)*100)/100;return Number.isInteger(v)?v.toLocaleString('en-IN'):v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});};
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
function displayDate(v?:string){
  if(!v||Number.isNaN(Date.parse(v)))return '';
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const parts=new Date(v).toLocaleDateString('en-GB',{day:'2-digit',month:'numeric',year:'numeric',timeZone:'Asia/Kolkata'}).split('/');
  if(parts.length!==3)return date(v);
  const mIdx=Number(parts[1])-1;
  return `${Number(parts[0])} ${months[mIdx]||'Jan'} ${parts[2]}`;
}
function formatValidityText(createdAt?:string,validUntil?:string):string{
  if(!validUntil||Number.isNaN(Date.parse(validUntil)))return '';
  const endLabel=displayDate(validUntil);
  if(createdAt&&!Number.isNaN(Date.parse(createdAt))){
    const diffDays=Math.round((Date.parse(validUntil)-Date.parse(createdAt))/86400000);
    if(diffDays>0&&diffDays<=365)return `${diffDays} Days (Till ${endLabel})`;
  }
  return `Till ${endLabel}`;
}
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

function drawRupeeGlyph(x:number,baselineY:number,color:string):string{
  // Crisp ~5.2x6.8pt vector Rupee symbol matching 9.5pt bold header height
  const top=baselineY+6.6,mid=baselineY+4.3,r=x+4.8;
  return [
    `q ${color} RG 0.85 w`,
    `${x.toFixed(2)} ${top.toFixed(2)} m ${r.toFixed(2)} ${top.toFixed(2)} l S`,
    `${x.toFixed(2)} ${mid.toFixed(2)} m ${r.toFixed(2)} ${mid.toFixed(2)} l S`,
    `${(x+0.2).toFixed(2)} ${top.toFixed(2)} m ${(x+3.8).toFixed(2)} ${top.toFixed(2)} ${(x+3.8).toFixed(2)} ${(baselineY+2.4).toFixed(2)} ${(x+0.3).toFixed(2)} ${(baselineY+2.4).toFixed(2)} c S`,
    `${(x+0.4).toFixed(2)} ${(baselineY+2.4).toFixed(2)} m ${(x+3.9).toFixed(2)} ${(baselineY-0.2).toFixed(2)} l S`,
    'Q\n',
  ].join('\n');
}

function assembleQuotationPdf(pages:string[],footerFn:(pageNum:number,totalPages:number)=>string[],includeIllustration:boolean):string{
  const objects:string[]=['<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const image=(w:number,h:number,hex:string)=>`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length} >>\nstream\n${hex}\nendstream`;
  objects.push(PDF_LOGO_OBJECT,PDF_WATERMARK_OBJECT);
  const illustrationId=includeIllustration?objects.push(image(ILLUSTRATION_WIDTH,ILLUSTRATION_HEIGHT,ILLUSTRATION_JPEG_HEX)):0;
  const kids:number[]=[];
  pages.forEach((content,i)=>{
    const id=objects.length+1;kids.push(id);
    const data=content+footerFn(i+1,pages.length).join('\n')+'\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R ${illustrationId?'/Illustration '+illustrationId+' 0 R':''} >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,`<< /Length ${data.length} >>\nstream\n${data}endstream`);
  });
  objects[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let result='%PDF-1.4\n';const offsets=[0];objects.forEach((obj,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=result.length;result+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}

function renderElevatorThreePagePdf(q:QuotationPdfData):string{
  const pages:string[]=[];
  let stream='',y=0;
  // Exact palette matching the 3 uploaded reference pages
  const navy='0.043 0.176 0.322',blue='0.055 0.353 0.541',pale='0.902 0.937 0.969',tint='0.953 0.969 0.984',ink='0.075 0.137 0.216',body='0.176 0.216 0.282',muted='0.392 0.455 0.545',rule='0.796 0.835 0.882',stripe='0.973 0.980 0.992',white='1 1 1',paleWhite='0.890 0.941 0.988';
  const left=51,right=544,W=right-left,bottom=66;

  const txt=(s:string,x:number,at:number,size=9.5,bold=false,color=body)=>{
    stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size.toFixed(2)} Tf 1 0 0 1 ${x.toFixed(2)} ${at.toFixed(2)} Tm (${esc(s)}) Tj ET\n`;
  };
  const txtTracking=(s:string,x:number,at:number,size=9.2,bold=false,color=blue,charSpace=0.6)=>{
    stream+=`BT ${color} rg /${bold?'F2':'F1'} ${size.toFixed(2)} Tf ${charSpace} Tc 1 0 0 1 ${x.toFixed(2)} ${at.toFixed(2)} Tm (${esc(s)}) Tj 0 Tc ET\n`;
  };
  const rect=(x:number,at:number,w:number,h:number,color:string)=>{
    stream+=`${color} rg ${x.toFixed(2)} ${at.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f\n`;
  };
  const hLine=(at:number,x1=left,x2=right,color=rule,lw=0.6)=>{
    stream+=`${color} RG ${lw} w ${x1.toFixed(2)} ${at.toFixed(2)} m ${x2.toFixed(2)} ${at.toFixed(2)} l S\n`;
  };
  const vLine=(x:number,topY:number,botY:number,color=rule,lw=0.6)=>{
    stream+=`${color} RG ${lw} w ${x.toFixed(2)} ${topY.toFixed(2)} m ${x.toFixed(2)} ${botY.toFixed(2)} l S\n`;
  };
  const rightText=(s:string,x:number,at:number,size=9.2,bold=false,color=body,max=220)=>{
    const fit=Math.min(size,size*max/Math.max(1,width(s,size,bold)));
    txt(s,x-width(s,fit,bold),at,fit,bold,color);
  };
  const centerText=(s:string,cx:number,at:number,size=9,bold=false,color=body,maxW=140)=>{
    const fit=Math.min(size,size*maxW/Math.max(1,width(s,size,bold)));
    txt(s,cx-width(s,fit,bold)/2,at,fit,bold,color);
  };

  function drawPage1Header(){
    const compName=(q.layout.company.name&&q.layout.company.name.trim())||'LIFTCRAFT WORKS (LCW)';
    const leftTitle=compName==='LIFTCRAFT WORKS'?'LIFTCRAFT WORKS (LCW)':compName;
    txt(leftTitle,left,775,Math.min(17.5,17.5*290/Math.max(1,width(leftTitle,17.5,true))),true,navy);
    stream+=`q 76 0 0 25.5 ${left} 800 cm /Logo Do Q\n`;
    txtTracking('ELEVATOR SOLUTIONS',left,760,9,true,blue,0.8);
    txt('Sales \u2022 Installation \u2022 Modernization \u2022 Service & AMC',left,744,8.2,false,body);

    const boxW=192,boxH=47,boxX=right-boxW,boxBottom=743;
    rect(boxX,boxBottom,boxW,boxH,navy);
    rightText(q.draft?'DRAFT QUOTATION':'QUOTATION',right-12,768,17.5,true,white,boxW-24);
    rightText('Elevator Supply & Installation',right-12,752,8.8,false,paleWhite,boxW-24);

    hLine(731,left,right,navy,1.4);
  }

  function startPage(isFirst=false){
    stream='q /GSWatermark gs 330 0 0 110.74 132.5 366 cm /Logo Do Q\n';
    if(isFirst){drawPage1Header();y=712;}
    else{y=792;}
  }
  function finishPage(){pages.push(stream);}
  function ensureSpace(h:number){if(y-h<bottom){finishPage();startPage(false);}}

  function sectionBanner(title:string,at=y,w=W,x=left){
    const h=23;
    rect(x,at-h,w,h,pale);
    rect(x,at-h,3.2,h,navy);
    txt(title,x+11,at-15.5,10.8,true,navy);
    return h;
  }

  // ==================== PAGE 1 ====================
  startPage(true);

  const allVisible=visibleQuoteSections(q.layout);
  const byId=new Map(allVisible.map(s=>[s.id,s]));
  const projectSec=byId.get('project');
  const elevatorSec=byId.get('elevator');
  const cabinSec=byId.get('cabin');
  const doorsSec=byId.get('doors');
  const safetySec=byId.get('safety');
  const hoistwaySec=byId.get('hoistway');
  const componentsSec=byId.get('components');
  const commercialSec=byId.get('commercial');

  const getField=(sec:typeof projectSec,id:string)=>sec?.fields.find(f=>f.id===id)?.value?.trim()||'';
  const projectLabel=[getField(projectSec,'building'),getField(projectSec,'installation')].filter(Boolean).join(' / ');
  const locationLabel=[...new Set([getField(projectSec,'location'),getField(projectSec,'address')].filter(Boolean))].join(' / ');

  // Two-column Customer + Metadata block
  const infoTop=y;
  const colSplitX=306;
  const leftMaxW=colSplitX-left-14;

  let ly=infoTop-10;
  txt('To,',left,ly,9.2,false,body);ly-=14;

  const custHeadline=q.customer.name||q.customer.companyName||'Customer';
  for(const line of wrap(custHeadline,leftMaxW,10.2,true)){txt(line,left,ly,10.2,true,navy);ly-=13.5;}
  if(q.customer.companyName&&q.customer.companyName!==q.customer.name){
    for(const line of wrap(q.customer.companyName,leftMaxW,9,false)){txt(line,left,ly,9,false,body);ly-=12.5;}
  }
  if(q.customer.billingAddress){
    txt('Address:',left,ly,9,false,body);ly-=12;
    for(const line of wrap(q.customer.billingAddress,leftMaxW,9,false)){txt(line,left,ly,9,false,body);ly-=12;}
  }
  if(q.layout.includeCustomerContact){
    if(q.customer.primaryMobile){txt('Phone: '+q.customer.primaryMobile,left,ly,9,false,body);ly-=12;}
    if(q.customer.email){txt('Email: '+q.customer.email,left,ly,9,false,body);ly-=12;}
  }

  const metaRows:[string,string,boolean][]=[
    ['Quotation No.',q.quotationCode,true],
    ['Date',displayDate(q.createdAt)||date(q.createdAt),false],
    ['Validity',formatValidityText(q.createdAt,q.validUntil),false],
    ['Project',projectLabel,false],
    ['Location',locationLabel,false],
  ].filter(([,v])=>Boolean(v)) as [string,string,boolean][];

  let ry=infoTop-10;
  const labelX=colSplitX+12,valX=labelX+76,valMaxW=right-valX-6;
  for(const [k,v,valBold] of metaRows){
    txt(k,labelX,ry,9.2,true,navy);
    const wrappedVal=wrap(v,valMaxW,9.2,valBold);
    wrappedVal.forEach((wl,idx)=>{
      txt((idx===0?': ':'  ')+wl,valX,ry-idx*12.5,9.2,valBold,valBold?navy:body);
    });
    ry-=Math.max(1,wrappedVal.length)*14.2;
  }
  const infoBottom=Math.min(ly,ry)+1;
  vLine(colSplitX,infoTop-2,infoBottom,rule,0.7);
  y=infoBottom-14;

  // Main Proposal Title
  txt('Technical & Commercial Proposal',left,y,16.2,true,navy);y-=17;
  for(const wl of wrap(q.title,W,9.6,true)){txt(wl,left,y,9.6,true,ink);y-=13;}
  if(q.layout.company.gstin){txt('GSTIN: '+q.layout.company.gstin,left,y,8.6,false,muted);y-=12;}
  y-=8;

  // Optional Illustrative Picture (only when opted in)
  const picture=q.layout.illustration;
  if(picture?.include){
    const picW=180,picH=picW*ILLUSTRATION_HEIGHT/ILLUSTRATION_WIDTH;
    const capLines=wrap(picture.caption,picW,8);
    ensureSpace(picH+capLines.length*10+12);
    stream+=`q ${picW} 0 0 ${picH} ${left} ${y-picH} cm /Illustration Do Q\n`;
    capLines.forEach((cl,idx)=>txt(cl,left,y-picH-10-idx*9,8,false,muted));
    y-=picH+capLines.length*10+10;
  }

  // Merge primary elevator specs into "Proposed Elevator - Key Details"
  const specLabelOverrides:Record<string,string>={
    category:'Elevator Type',
    buildingConfig:'Building Configuration',
    capacity:'Capacity',
    speed:'Speed',
    drive:'Drive System',
    controller:'Controller',
    motor:'Motor / Capacity / Type',
    machineRoom:'Machine Room',
    doorType:'Door Type',
    material:'Cabin Material',
    finish:'Cabin Finish',
    flooring:'Flooring',
  };
  const keyRows:Row[]=[];
  const seenKeyLabels=new Set<string>();
  const pushKeyRow=(label:string,val:string)=>{
    const clean=label.trim();
    if(!val.trim()||seenKeyLabels.has(clean.toLowerCase()))return;
    seenKeyLabels.add(clean.toLowerCase());
    keyRows.push([clean,val.trim()]);
  };

  if(elevatorSec){
    for(const f of elevatorSec.fields){
      pushKeyRow(specLabelOverrides[f.id]||f.label,f.value);
    }
  }
  // Auto-derive Building Configuration if user populated Floors / Stops / Entrances without explicit buildingConfig
  if(!seenKeyLabels.has('building configuration')&&projectSec){
    const fl=getField(projectSec,'floors'),st=getField(projectSec,'stops'),en=getField(projectSec,'entrances');
    if(fl||st||en){
      const cfg=[fl,st||en?`(${[st?`${st} Stops`:'',en?`${en} Openings`:''].filter(Boolean).join(' / ')})`:''].filter(Boolean).join(' ');
      if(cfg)keyRows.splice(Math.min(1,keyRows.length),0,['Building Configuration',cfg]);
    }
  }
  if(projectSec){
    for(const f of projectSec.fields){
      if(!['building','installation','location','address'].includes(f.id))pushKeyRow(f.label,f.value);
    }
  }
  if(doorsSec){
    for(const f of doorsSec.fields){
      pushKeyRow(specLabelOverrides[f.id]||f.label,f.value);
    }
  }
  // Include Cabin Material / Cabin Finish / Flooring inside Key Details when present, keeping 4-col Cabin Design table separate
  const cabinTableFieldIds=new Set(['wallPanel','backPanel','flooringOption1','flooringOption2']);
  if(cabinSec){
    for(const f of cabinSec.fields){
      if(!cabinTableFieldIds.has(f.id))pushKeyRow(specLabelOverrides[f.id]||f.label,f.value);
    }
  }
  for(const extraSec of [hoistwaySec,componentsSec]){
    if(extraSec){
      for(const f of extraSec.fields)pushKeyRow(f.label,f.value);
    }
  }
  // Include standard custom sections not matched to core IDs
  const knownIds=new Set(['project','elevator','cabin','doors','safety','hoistway','components','commercial']);
  const customSections=allVisible.filter(s=>!knownIds.has(s.id));

  if(keyRows.length>0){
    const col1W=Math.round(W*0.365),col2W=W-col1W;
    const drawSpecHeader=()=>{
      const th=20;
      rect(left,y-th,W,th,navy);
      txt('Specification',left+8,y-13.5,9,true,white);
      txt('Details',left+col1W+8,y-13.5,9,true,white);
      vLine(left,y,y-th,rule);vLine(left+col1W,y,y-th,rule);vLine(right,y,y-th,rule);
      y-=th;
    };
    const rowDim=(r:Row)=>{
      const lLines=wrap(r[0],col1W-14,9,true),vLines=wrap(r[1],col2W-14,9,false);
      return {lLines,vLines,h:Math.max(21.5,Math.max(lLines.length,vLines.length)*12+9.5)};
    };
    ensureSpace(23+5+20+rowDim(keyRows[0]).h);
    y-=sectionBanner('Proposed Elevator \u2013 Key Details')+4;
    drawSpecHeader();
    keyRows.forEach((r)=>{
      const {lLines,vLines,h}=rowDim(r);
      if(y-h<bottom){
        finishPage();startPage(false);
        y-=sectionBanner('Proposed Elevator \u2013 Key Details (Continued)')+4;
        drawSpecHeader();
      }
      lLines.forEach((ln,i)=>txt(ln,left+8,y-14-i*12,9,true,ink));
      vLines.forEach((ln,i)=>txt(ln,left+col1W+8,y-14-i*12,9,false,body));
      vLine(left,y,y-h,rule);vLine(left+col1W,y,y-h,rule);vLine(right,y,y-h,rule);hLine(y-h,left,right,rule);
      y-=h;
    });
    y-=14;
  }

  // Cabin Design & Finish (Proposed) 4-column table at bottom of Page 1
  if(cabinSec){
    const preferredCols=['wallPanel','backPanel','flooringOption1','flooringOption2']
      .map(id=>cabinSec.fields.find(f=>f.id===id))
      .filter((f):f is NonNullable<typeof f>=>Boolean(f&&f.value.trim()));
    const cabinCols=preferredCols.length?preferredCols:cabinSec.fields.slice(0,4);
    if(cabinCols.length){
      const colW=W/cabinCols.length;
      const cellLines=cabinCols.map(c=>wrap(c.value,colW-12,8.8,false));
      const rowH=Math.max(23,Math.max(...cellLines.map(cl=>cl.length))*11.5+11);
      ensureSpace(23+5+20+rowH+6);
      y-=sectionBanner('Cabin Design & Finish (Proposed)')+4;
      rect(left,y-20,W,20,navy);
      cabinCols.forEach((c,idx)=>{
        const cx=left+idx*colW;
        centerText(c.label,cx+colW/2,y-13.5,8.8,true,white,colW-10);
        vLine(cx,y,y-20,rule);
      });
      vLine(right,y,y-20,rule);
      y-=20;
      cellLines.forEach((cl,idx)=>{
        const cx=left+idx*colW;
        const startY=y-(rowH-cl.length*11.5)/2-8.5;
        cl.forEach((ln,li)=>centerText(ln,cx+colW/2,startY-li*11.5,8.8,false,body,colW-10));
        vLine(cx,y,y-rowH,rule);
      });
      vLine(right,y,y-rowH,rule);
      hLine(y-rowH,left,right,rule);
      y-=rowH+8;
    }
  }

  for(const cs of customSections){
    const col1W=Math.round(W*0.365);
    ensureSpace(50);
    y-=sectionBanner(cs.title)+4;
    rect(left,y-20,W,20,navy);
    txt('Specification',left+8,y-13.5,9,true,white);
    txt('Details',left+col1W+8,y-13.5,9,true,white);
    y-=20;
    for(const f of cs.fields){
      const lines=wrap(f.value,W-col1W-14,8.8,false);
      const h=Math.max(19.5,lines.length*11.5+8);
      if(y-h<bottom){finishPage();startPage(false);}
      txt(f.label,left+8,y-13,8.8,true,ink);
      lines.forEach((ln,i)=>txt(ln,left+col1W+8,y-13-i*11.5,8.8,false,body));
      vLine(left,y,y-h,rule);vLine(left+col1W,y,y-h,rule);vLine(right,y,y-h,rule);hLine(y-h,left,right,rule);
      y-=h;
    }
    y-=10;
  }

  // ==================== PAGE 2 ====================
  finishPage();
  startPage(false);

  // 1. Key Features & Safety (2-column grid, column-major order matching reference)
  if(safetySec&&safetySec.fields.length>0){
    const items=safetySec.fields.map(f=>{
      const v=f.value.trim();
      const generic=/^(included|yes|standard|reviewed specification|true)$/i.test(v);
      return '\u2022 '+(generic?f.label:`${f.label}: ${v}`);
    });
    const halfRows=Math.ceil(items.length/2);
    const gridRows:[string,string][]=[];
    for(let i=0;i<halfRows;i++)gridRows.push([items[i],items[i+halfRows]||'']);
    const colW=W/2;
    y-=sectionBanner('Key Features & Safety')+4;
    hLine(y,left,right,rule);
    for(const [c1,c2] of gridRows){
      const l1=wrap(c1,colW-16,9,false),l2=c2?wrap(c2,colW-16,9,false):[];
      const h=Math.max(20,Math.max(l1.length,l2.length)*11.5+8);
      if(y-h<bottom){finishPage();startPage(false);}
      l1.forEach((ln,i)=>txt(ln,left+8,y-13-i*11.5,9,false,body));
      l2.forEach((ln,i)=>txt(ln,left+colW+8,y-13-i*11.5,9,false,body));
      vLine(left,y,y-h,rule);vLine(left+colW,y,y-h,rule);vLine(right,y,y-h,rule);hLine(y-h,left,right,rule);
      y-=h;
    }
    y-=12;
  }

  // 2. Scope of Supply (bullet list)
  if(q.layout.includeScope&&q.projectDescription?.trim()){
    const scopeLines=q.projectDescription.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(scopeLines.length>0){
      ensureSpace(45);
      y-=sectionBanner('Scope of Supply')+6;
      for(const lineText of scopeLines){
        const wrapped=wrap(lineText.replace(/^[\u2022\-*]\s*/,''),W-18,9.2,false);
        for(let i=0;i<wrapped.length;i++){
          if(y-16<bottom){finishPage();startPage(false);}
          if(i===0)txt('\u2022',left+3,y-9,9.5,true,body);
          txt(wrapped[i],left+15,y-9,9.2,false,body);
          y-=14.5;
        }
      }
      y-=8;
    }
  }

  // 3. Commercial Offer
  if(q.layout.pricingMode!=='technical'){
    const serialW=46,amountW=126,descW=W-serialW-amountW;
    const itemized=q.layout.pricingMode==='itemized';
    const drawOfferHeader=()=>{
      y-=sectionBanner('Commercial Offer')+4;
      if(itemized){
        const th=21;
        rect(left,y-th,W,th,navy);
        centerText('Sl. No.',left+serialW/2,y-14,8.8,true,white,serialW-8);
        txt('Description',left+serialW+8,y-14,8.8,true,white);
        // Draw "Amount (₹)" using clean white vector Rupee glyph with tight kerning
        const closeParenW=width(')',8.8,true),rupeeSpace=5.2,prefix='Amount (';
        const rupeeX=right-8-closeParenW-rupeeSpace;
        const prefixX=rupeeX-width(prefix,8.8,true)+0.4;
        txt(prefix,prefixX,y-14,8.8,true,white);
        stream+=drawRupeeGlyph(rupeeX,y-14,white);
        txt(')',right-8-closeParenW,y-14,8.8,true,white);
        vLine(left,y,y-th,rule);vLine(left+serialW,y,y-th,rule);vLine(left+serialW+descW,y,y-th,rule);vLine(right,y,y-th,rule);
        y-=th;
      }
    };
    ensureSpace(80);
    drawOfferHeader();
    if(itemized){
      q.items.forEach((item,idx)=>{
        const wrappedDesc=wrap(item.description,descW-14,9,false);
        const showQtyNote=(item.quantity!==1||!['lot','unit'].includes((item.unit||'').toLowerCase()))&&item.unitPrice>0;
        const h=Math.max(20.5,wrappedDesc.length*11.5+(showQtyNote?10:0)+8.5);
        if(y-h<bottom){finishPage();startPage(false);drawOfferHeader();}
        centerText(String(idx+1),left+serialW/2,y-13.5,9,false,body,serialW-8);
        wrappedDesc.forEach((ln,i)=>txt(ln,left+serialW+8,y-13.5-i*11.5,9,false,body));
        if(showQtyNote)txt(`${item.quantity} ${item.unit} x Rs. ${formatInrClean(item.unitPrice)}`,left+serialW+8,y-13.5-wrappedDesc.length*11.5,7.8,false,muted);
        if(item.lineTotal>0||q.items.length===1){
          rightText(formatInrClean(item.lineTotal),right-8,y-13.5,9,false,body,amountW-14);
        }
        vLine(left,y,y-h,rule);vLine(left+serialW,y,y-h,rule);vLine(left+serialW+descW,y,y-h,rule);vLine(right,y,y-h,rule);hLine(y-h,left,right,rule);
        y-=h;
      });
    }
    const summaryRows:[string,string,boolean][]=[
      ['Sub Total',formatInrClean(q.subtotal),true],
      ...(q.discountAmount>0?[[q.discountPercent?`Discount (${q.discountPercent}%)`:'Discount','- '+formatInrClean(q.discountAmount),false] as [string,string,boolean]]:[]),
      [`GST @ ${q.gstRatePercent}%`,formatInrClean(q.gstAmount),false],
    ];
    for(const [lbl,val,isBold] of summaryRows){
      const sh=20;
      if(y-sh<bottom){finishPage();startPage(false);}
      rightText(lbl,left+serialW+descW-8,y-13.5,9,isBold,isBold?ink:body,200);
      rightText(val,right-8,y-13.5,9,isBold,isBold?ink:body,amountW-14);
      vLine(left,y,y-sh,rule);vLine(left+serialW+descW,y,y-sh,rule);vLine(right,y,y-sh,rule);hLine(y-sh,left,right,rule);
      y-=sh;
    }
    const gtH=23;
    if(y-gtH<bottom){finishPage();startPage(false);}
    rect(left,y-gtH,W,gtH,navy);
    txt('Grand Total (INR)',left+8,y-15,9.5,true,white);
    rightText(formatInrClean(q.grandTotal),right-8,y-15,9.8,true,white,amountW-12);
    y-=gtH+12;
  }

  // 4. Payment Terms (Proposed)
  const paymentField=getField(commercialSec,'payment');
  if(paymentField){
    const pieces=paymentField.split(/\s*(?:\/|;|\r?\n)\s*/).filter(Boolean);
    const parsed=pieces.map(p=>p.match(/^(\d+(?:\.\d+)?%)\s+(.+)$/));
    ensureSpace(78);
    y-=sectionBanner('Payment Terms (Proposed)')+4;
    if(parsed.length>=2&&parsed.length<=5&&parsed.every(Boolean)){
      const colW=W/parsed.length;
      const pctH=21;
      hLine(y,left,right,rule);
      rect(left,y-pctH,W,pctH,tint);
      parsed.forEach((m,i)=>{
        const cx=left+i*colW;
        centerText(m![1],cx+colW/2,y-14,10,true,navy,colW-10);
        vLine(cx,y,y-pctH,rule);
      });
      vLine(right,y,y-pctH,rule);
      hLine(y-pctH,left,right,rule);
      y-=pctH;

      const stageWrapped=parsed.map(m=>wrap(m![2],colW-16,8.8,false));
      const descH=Math.max(30,Math.max(...stageWrapped.map(s=>s.length))*11.5+10);
      if(y-descH<bottom){finishPage();startPage(false);}
      stageWrapped.forEach((lines,i)=>{
        const cx=left+i*colW;
        const startY=y-(descH-lines.length*11.5)/2-8.5;
        lines.forEach((ln,li)=>centerText(ln,cx+colW/2,startY-li*11.5,8.8,false,body,colW-12));
        vLine(cx,y,y-descH,rule);
      });
      vLine(right,y,y-descH,rule);
      hLine(y-descH,left,right,rule);
      y-=descH+12;
    }else{
      const lines=wrap(paymentField,W-16,9,false);
      const bh=Math.max(24,lines.length*12+10);
      lines.forEach((ln,i)=>txt(ln,left+8,y-14-i*12,9,false,body));
      hLine(y,left,right,rule);vLine(left,y,y-bh,rule);vLine(right,y,y-bh,rule);hLine(y-bh,left,right,rule);
      y-=bh+12;
    }
  }

  // 5. Warranty, AMC & Delivery
  const warrantyVal=getField(commercialSec,'warranty');
  const amcVal=getField(commercialSec,'amc');
  const delivVal=[getField(commercialSec,'delivery'),getField(commercialSec,'installationSchedule')].filter(Boolean).join('\n');
  const wCols:[string,string][]=[
    ['Warranty',warrantyVal],
    ['AMC (Optional)',amcVal],
    ['Delivery & Installation',delivVal],
  ].filter(([,v])=>Boolean(v)) as [string,string][];

  if(wCols.length>0){
    const colW=W/wCols.length;
    const wrappedCols=wCols.map(([,v])=>wrap(v,colW-16,8.6,false));
    const bodyH=Math.max(36,Math.max(...wrappedCols.map(c=>c.length))*11.5+14);
    ensureSpace(23+4+20+bodyH);
    y-=sectionBanner('Warranty, AMC & Delivery')+4;
    rect(left,y-20,W,20,navy);
    wCols.forEach(([title],i)=>{
      const cx=left+i*colW;
      txt(title,cx+8,y-13.5,8.8,true,white);
      vLine(cx,y,y-20,rule);
    });
    vLine(right,y,y-20,rule);
    y-=20;
    wrappedCols.forEach((lines,i)=>{
      const cx=left+i*colW;
      lines.forEach((ln,li)=>txt(ln,cx+8,y-13.5-li*11.5,8.6,false,body));
      vLine(cx,y,y-bodyH,rule);
    });
    vLine(right,y,y-bodyH,rule);
    hLine(y-bodyH,left,right,rule);
    y-=bodyH+8;
  }

  // Keep selected exclusions, responsibilities and any additional commercial fields.
  if(commercialSec){
    const extra=commercialSec.fields.filter(f=>!['payment','warranty','amc','delivery','installationSchedule'].includes(f.id));
    if(extra.length){
      ensureSpace(44);y-=sectionBanner('Commercial Conditions')+5;
      for(const f of extra){
        const lines=wrap(f.label+': '+f.value,W-18,9.2,false);
        for(const line of lines){if(y-16<bottom){finishPage();startPage(false);}txt(line,left+8,y-10,9.2,false,body);y-=15;}
        y-=4;
      }
    }
  }

  // ==================== PAGE 3 ====================
  finishPage();
  startPage(false);

  // 1. Terms & Conditions (Summary)
  if(q.layout.includeTerms&&q.termsAndConditions?.trim()){
    const termLines=q.termsAndConditions.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(termLines.length>0){
      y-=sectionBanner('Terms & Conditions (Summary)')+8;
      for(const lineText of termLines){
        const wrapped=wrap(lineText.replace(/^[\u2022\-*]\s*/,''),W-18,9.4,false);
        for(let i=0;i<wrapped.length;i++){
          if(y-18<bottom){
            finishPage();startPage(false);
            y-=sectionBanner('Terms & Conditions (Summary) (Continued)')+8;
          }
          if(i===0)txt('\u2022',left+3,y-10,9.8,true,body);
          txt(wrapped[i],left+16,y-10,9.4,false,body);
          y-=16.5;
        }
        y-=2;
      }
      y-=14;
    }
  }

  // 2. Navy-blue LCW Company Contact Box (directly below Terms bullets on Page 3)
  const cBoxH=58;
  ensureSpace(cBoxH+10);
  const comp=q.layout.company;
  const displayCompName=(comp.name&&comp.name.trim())||QUOTE_COMPANY.name;
  const compHeader=displayCompName.includes('LCW')?displayCompName:`${displayCompName} (LCW)`;
  const compAddr=comp.address?.trim()||LCW_BRAND.CONTACT.OFFICE_ADDRESS;
  const compPhone=comp.phone?.trim()||LCW_BRAND.CONTACT.MOBILE_DISPLAY;
  const compEmail=comp.email?.trim()||LCW_BRAND.CONTACT.EMAIL;
  const rawWeb=(comp.website?.trim()||LCW_BRAND.CONTACT.WEBSITE).replace(/^https?:\/\//i,'');
  const compWeb=rawWeb.startsWith('www.')?rawWeb:`www.${rawWeb}`;

  rect(left,y-cBoxH,W,cBoxH,navy);
  txt(`${compHeader} \u2013 Elevator Solutions`,left+14,y-17,9.8,true,white);
  txt(compAddr,left+14,y-33,8.6,false,paleWhite);
  txt(`Phone: ${compPhone}  |  Email: ${compEmail}  |  Web: ${compWeb}`,left+14,y-47,8.6,false,paleWhite);
  y-=cBoxH+18;

  // Optional Signature Block (only when explicitly enabled via CRM setting)
  if(q.layout.includeSignature){
    ensureSpace(44);
    const sigW=(W-24)/2;
    hLine(y-12,left,left+sigW,muted,0.75);
    hLine(y-12,left+sigW+24,right,muted,0.75);
    txt('Client acceptance / seal & date',left,y-25,8.7,true,body);
    txt('LCW authorized signatory / date',left+sigW+24,y-25,8.7,true,body);
    y-=34;
  }

  finishPage();

  const footerFn=(pageNum:number,totalPages:number)=>{
    const cmds=[
      `${rule} RG 0.60 w ${left} 52 m ${right} 52 l S`,
      `BT ${muted} rg /F1 8.00 Tf 1 0 0 1 ${left}.00 37.00 Tm (${esc(`Liftcraft Works (LCW) \u2013 Elevator Quotation (${q.quotationCode})`)}) Tj ET`,
    ];
    const pStr=`Page ${pageNum} of ${totalPages}`;
    const pw=width(pStr,8,false);
    cmds.push(`BT ${muted} rg /F1 8.00 Tf 1 0 0 1 ${(right-pw).toFixed(2)} 37.00 Tm (${esc(pStr)}) Tj ET`);
    cmds.push(`q 49 0 0 16.44 ${left} 10 cm /Logo Do Q`);
    const contact=`${compPhone} | ${compEmail} | ${compWeb}`;
    const contactSize=Math.min(7,7*(W-60)/Math.max(1,width(contact,7)));
    cmds.push(`BT ${muted} rg /F1 ${contactSize.toFixed(2)} Tf 1 0 0 1 ${left+58} 23 Tm (${esc(contact)}) Tj ET`);
    cmds.push(`BT ${navy} rg /F2 7 Tf 1 0 0 1 ${left+58} 12 Tm (AMC SERVICE | 24/7 RESPONSE) Tj ET`);
    if(q.draft)cmds.push(`BT ${muted} rg /F2 7 Tf 1 0 0 1 ${right-75} 12 Tm (${esc('DRAFT / v'+q.version)}) Tj ET`);
    return cmds;
  };

  return assembleQuotationPdf(pages,footerFn,Boolean(q.layout.illustration?.include));
}

function renderDivisionLegacyPdf(q:QuotationPdfData):string{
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
  const selected=visibleQuoteSections(q.layout).map(s=>({id:s.id,title:s.title,rows:s.fields.map(f=>[f.label,f.value] as Row)}));
  const commercial=selected.filter(s=>s.id==='commercial');
  const nonCommercial=selected.filter(s=>s.id!=='commercial');
  selected.splice(0,selected.length,...nonCommercial);
  const picture=q.layout.illustration;
  if(picture?.include){
    const picW=half-12, picH=picW*ILLUSTRATION_HEIGHT/ILLUSTRATION_WIDTH;
    const caption=wrap(picture.caption,picW-8,8);
    const photoHeight=picH+8+caption.length*9;
    const first=selected[0];
    const paired=first&&panelHeight(first,half)<=320;
    const blockH=Math.max(photoHeight,paired?panelHeight(first,half):0);
    ensure(blockH+8);stream+=`q ${picW} 0 0 ${picH} ${left} ${y-picH} cm /Illustration Do Q\n`;
    caption.forEach((v,i)=>txt(v,left+4,y-picH-9-i*9,8,false,muted));
    if(paired){drawPanel(first,left+half+12,y,half);selected.shift();}
    y-=blockH+8;
  }
  for(let i=0;i<selected.length;i++){
    fullPanel(selected[i]);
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
  for(const panel of commercial)fullPanel(panel);
  if(q.layout.includeTerms&&q.termsAndConditions)paragraphBlock('Terms & Conditions (Summary)',q.termsAndConditions);
  if(q.draft){ensure(16);txt('Draft - subject to review',left,y-8,8.5,true,blue);y-=14;}
  if(q.layout.includeSignature){ensure(40);y-=19;line(y,left,left+half-12,muted,.75);line(y,left+half+12,right,muted,.75);txt('Client acceptance / seal & date',left,y-13,8.7,true);txt('LCW authorized signatory / date',left+half+12,y-13,8.7,true);y-=23;}
  finish();

  const footerFn=(pageNum:number,totalPages:number)=>brandFooter(pageNum,totalPages,{name:q.layout.company.name,phone:q.layout.company.phone,email:q.layout.company.email,website:q.layout.company.website,state:q.layout.company.address||undefined},esc,left);
  return assembleQuotationPdf(pages,footerFn,Boolean(q.layout.illustration?.include));
}

export function renderQuotationPdf(q:QuotationPdfData):string{
  const issue=quotationPdfTextIssue(q);if(issue)throw new Error(issue);
  const div=String(q.division||'').toUpperCase();
  if(div.includes('CCTV')||div.includes('SECURITY')||div.includes('ELECTRICAL')){
    return renderDivisionLegacyPdf(q);
  }
  return renderElevatorThreePagePdf(q);
}
