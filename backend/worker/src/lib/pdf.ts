import type { PdfPreparedImage } from './pdf-image';
import type { Context } from 'hono';
import { asciiPdfText, brandFooter, brandHeader, brandText, brandTextWidth, PDF_COLORS, PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT } from './pdf-brand';

export function escapePdfText(raw: string): string { return asciiPdfText(raw); }
export function wrapLine(text: string, maxChars = 84): string[] {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean) return [''];
  const lines: string[] = [];
  let current = '';
  for (const raw of clean.split(/\s+/)) {
    const words = raw.match(new RegExp('.{1,' + maxChars + '}', 'g')) || [''];
    for (const word of words) {
      if (current && current.length + 1 + word.length > maxChars) { lines.push(current); current = ''; }
      current = current ? current + ' ' + word : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function wrapWidth(value: string, width: number, size: number, bold = false): string[] {
  const result: string[] = [];
  for (const paragraph of value.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let part = '';
      for (const char of word) {
        if (part && brandTextWidth(part + char, size, bold) > width) {
          if (line) { result.push(line); line = ''; }
          result.push(part); part = '';
        }
        part += char;
      }
      if (line && brandTextWidth(line + ' ' + part, size, bold) > width) {
        result.push(line); line = '';
      }
      line += (line ? ' ' : '') + part;
    }
    result.push(line);
  }
  return result.length ? result : [''];
}

export interface LcwPdfSection {
  title: string;
  columns?: string[];
  rows?: string[][];
  paragraphs?: string[];
  total?: string;
  summary?: [string, string][];
}
export interface LcwPdfOptions {
  title: string;
  documentCode?: string;
  subtitle?: string;
  subject?: string;
  lines: string[];
  footer?: string;
  division?: string;
  party?: string[];
  metadata?: [string,string][];
  sections?: LcwPdfSection[];
  authorizedSignature?: { name: string; image?: PdfPreparedImage };
}
/** A4 document layout: reference-inspired header, ruled tables, terms and contact footer. */
export function buildLcwPdfBytes(options: LcwPdfOptions): Uint8Array {
  const c=PDF_COLORS, left=50, right=545, width=495, bottom=76;
  const division=options.division || options.lines.find(l=>/^Division:/i.test(l))?.split(':').slice(1).join(':').trim();
  const pages:string[][]=[]; let ops:string[]=[]; let y=0;
  const text=(s:string,x:number,at:number,size=10,bold=false,color=c.ink)=>ops.push(brandText(s,x,at,size,bold,color));
  const rect=(x:number,at:number,w:number,h:number,color:string)=>ops.push(`${color} rg ${x} ${at} ${w} ${h} re f`);
  const rule=(x:number,top:number,w:number,h:number)=>ops.push(`${c.rule} RG .5 w ${x} ${top-h} ${w} ${h} re S`);
  const fit=(s:string,w:number,size:number,bold=false)=>Math.min(size,size*w/Math.max(1,brandTextWidth(s,size,bold)));
  function rightText(s:string,rightX:number,at:number,w:number,size=10,bold=false,color=c.ink){
    const fs=fit(s,w,size,bold); text(s,rightX-brandTextWidth(s,fs,bold),at,fs,bold,color);
  }
  function startPage(){
    ops=brandHeader(options.title,options.subtitle||'LCW document',options.documentCode||'',division,asciiPdfText,left,790,pages.length>0);
    y=pages.length?792:702;pages.push(ops);
  }
  function ensure(h:number){if(y-h<bottom)startPage();}
  function banner(title:string){
    const labels=wrapWidth(title,width-25,12,true), h=labels.length*14+10;
    ensure(h+25);rect(left,y-h,width,h,c.pale);rect(left,y-h,3,h,c.navy);labels.forEach((v,i)=>text(v,left+10,y-16-i*14,12,true,c.navy));y-=h+5;
  }
  function table(section:LcwPdfSection){
    let columns=section.columns||['Description','Details'];
    if(!columns.length)columns=['Description','Details'];
    const widths=columns.length===2?[width*.38,width*.62]:columns.length===3?[width*.10,width*.65,width*.25]:columns.map(()=>width/columns.length);
    const xs=widths.map((_,i)=>left+widths.slice(0,i).reduce((s,n)=>s+n,0));
    function header(continued=false){banner(section.title+(continued?' (continued)':''));rect(left,y-24,width,24,c.navy);columns.forEach((h,i)=>text(h,xs[i]+7,y-16,fit(h,widths[i]-14,10,true),true,c.white));y-=24;}
    header();
    for(const [number,row] of (section.rows||[]).entries()){
      const cells=columns.map((_,i)=>wrapWidth(String(row[i]??''),widths[i]-14,10,i===0&&columns.length===2));
      const lines=Math.max(1,...cells.map(v=>v.length));
      let offset=0;
      while(offset<lines){
        if(y-25<bottom){startPage();header(true);}
        const count=Math.min(lines-offset,Math.floor((y-bottom-10)/13));
        if(count<1){startPage();header(true);continue;}
        const h=count*13+10;
        if(number%2===1)rect(left,y-h,width,h,c.stripe);
        cells.forEach((cell,i)=>{
          rule(xs[i],y,widths[i],h);
          for(let j=0;j<count;j++){const v=cell[offset+j];if(v!==undefined)text(v,xs[i]+7,y-15-j*13,10,i===0&&columns.length===2);}
        });
        y-=h;offset+=count;
      }
    }
    if(section.summary?.length||section.total!==undefined){
      const sumH=(section.summary?.length||0)*23+(section.total!==undefined?27:0);
      if(y-sumH<bottom){startPage();banner(section.title+' - Summary');}
      const amountWidth=width*.25;
      for(const [label,value] of section.summary||[]){
        rect(left,y-23,width,23,c.stripe);rule(left,y,width,23);rightText(label,right-amountWidth-8,y-15,width-amountWidth-18,10,true);rightText(value,right-8,y-15,amountWidth-16,10,true);y-=23;
      }
      if(section.total!==undefined){rect(left,y-27,width,27,c.navy);text('Grand Total (INR)',left+8,y-18,11,true,c.white);rightText(section.total,right-8,y-18,amountWidth-12,12,true,c.white);y-=27;}
    }
    y-=12;
  }
  function paragraphs(section:LcwPdfSection){
    banner(section.title);
    for(const p of section.paragraphs||[]){
      const lines=wrapWidth(p,width-24,10);
      lines.forEach((s,i)=>{if(y-18<bottom){startPage();banner(section.title+' (continued)');}if(i===0)text('-',left+2,y-12,10,true);text(s,left+14,y-12,10);y-=15;});
      y-=5;
    }
    y-=10;
  }
  startPage();
  if(options.party?.length||options.metadata?.length){
    const mid=left+width*.52, party=options.party||[], meta=options.metadata||[];
    const leftLines=party.flatMap((v,i)=>wrapWidth(v,mid-left-15,10.5,i===0));
    const rightLines=meta.flatMap(([k,v])=>wrapWidth(k+': '+v,right-mid-15,10));
    const rows=Math.max(leftLines.length+1,rightLines.length); 
    // Very long data is allowed to flow on following pages, never under the footer.
    const count=Math.min(rows,Math.floor((y-bottom-8)/14));
    text('To,',left,y,10);y-=14;
    for(let i=0;i<count;i++){if(leftLines[i])text(leftLines[i],left,y-i*14,10.5,i===0,i===0?c.navy:c.ink);if(rightLines[i])text(rightLines[i],mid+10,y-i*14,10,i===0);}
    ops.push(`${c.rule} RG .6 w ${mid} ${y+16} m ${mid} ${y-count*14+8} l S`);
    y-=count*14+8;
    for(const remainder of [...leftLines.slice(count),...rightLines.slice(count)]){ensure(16);text(remainder,left,y,10);y-=14;}
  }
  if(options.subject){for(const value of wrapWidth(options.subject,width,16,true)){ensure(22);text(value,left,y,16,true,c.navy);y-=21;}y-=6;}
  const content=[...options.lines,...(options.footer?['Note: '+options.footer]:[])];
  if(content.length)table({title:'Document Details',rows:content.map(raw=>{
    const split=raw.indexOf(':'), labeled=split>0&&split<=52&&!raw.slice(0,split).includes('\n');
    return labeled?[raw.slice(0,split+1),raw.slice(split+1).trimStart()]:['',raw];
  })});
  for(const section of options.sections||[]){if(section.paragraphs?.length)paragraphs(section);else if(section.rows?.length||section.total!==undefined||section.summary?.length)table(section);}
  let signaturePage=-1;
  if(options.authorizedSignature){
    ensure(94);banner('Authorization');const sig=options.authorizedSignature.image;
    if(sig){const scale=Math.min(135/sig.width,38/sig.height);const w=sig.width*scale,h=sig.height*scale;ops.push(`q ${w} 0 0 ${h} ${left+10} ${y-42} cm /Signature Do Q`);signaturePage=pages.length-1;}
    y-=46;text('Authorized signatory: '+options.authorizedSignature.name,left+8,y,10,true);y-=14;
  }
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT,
  ];
  if(signaturePage>=0&&options.authorizedSignature?.image){const img=options.authorizedSignature.image;const hex=Array.from(img.streamBytes,b=>b.toString(16).padStart(2,'0')).join('')+'>';const dict=img.dictBody.replace(/\/Filter (\/\w+)/,'/Filter [/ASCIIHexDecode $1]').replace(/\/DecodeParms (<<[^>]+>>)/,'/DecodeParms [null $1]');objects.push(`<< ${dict} /Length ${hex.length} >>\nstream\n${hex}\nendstream`);}
  const kids: number[] = [];
  pages.forEach((page, index) => {
    const id = objects.length + 1;
    kids.push(id);
    const data = [...page, ...brandFooter(index + 1, pages.length, {}, asciiPdfText, left)].join('\n') + '\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R ${index===signaturePage?'/Signature 7 0 R':''} >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,
      `<< /Length ${data.length} >>\nstream\n${data}endstream`);
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.map((id) => id+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj, i) => { offsets.push(body.length); body += `${i+1} 0 obj\n${obj}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${offsets.length}\n0000000000 65535 f \n` + offsets.slice(1).map((o) => String(o).padStart(10,'0')+' 00000 n \n').join('') + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

export function pdfBinaryResponse(
  c: Context<any>,
  bytes: Uint8Array,
  filename: string,
  inline = false,
) {
  const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, '_');
  c.header('Content-Type', 'application/pdf');
  c.header(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
  );
  c.header('X-Content-Type-Options', 'nosniff');
  return c.body(bytes as unknown as ArrayBuffer);
}
