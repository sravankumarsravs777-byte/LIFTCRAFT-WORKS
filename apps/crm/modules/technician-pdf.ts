import { fetchRegistrationDocumentBlob, type TechnicianRegistrationRequestRecord } from './technicians';

type Profile = { code: string; fullName: string; mobile: string; email?: string; address?: string; emergencyContact?: string; department?: string; experienceYears?: number; status: string; pinStatus?: string };

const PAGE_WIDTH = 1240, PAGE_HEIGHT = 1754;
function canvasPage(title: string, code: string) {
  const canvas = document.createElement('canvas'); canvas.width = PAGE_WIDTH; canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('PDF rendering unavailable');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.fillStyle = '#0b2039'; ctx.fillRect(0, 0, PAGE_WIDTH, 180);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 36px Arial'; ctx.fillText('LIFTCRAFT WORKS', 64, 64);
  ctx.font = '30px Arial'; ctx.fillText(title, 64, 115);
  ctx.font = '22px Arial'; ctx.fillText(code, 64, 151);
  ctx.fillStyle = '#475569'; ctx.font = '20px Arial'; ctx.fillText('CONFIDENTIAL • Authorized internal use only', 64, PAGE_HEIGHT - 56);
  return { canvas, ctx };
}
function wrap(ctx: CanvasRenderingContext2D, value: string, max: number) {
  const result: string[] = []; let line = '';
  for (const ch of value) { if (ctx.measureText(line + ch).width > max && line) { result.push(line); line = ''; } line += ch; }
  if (line) result.push(line);
  return result;
}
function photo(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('A document photo could not be rendered')); img.src = url;
  });
}
// Canvas pages are encoded as JPEG image XObjects, using ASCIIHex to keep PDF byte offsets exact.
function pdf(pages: HTMLCanvasElement[]): Blob {
  const objects: string[] = ['','<< /Type /Catalog /Pages 2 0 R >>',''];
  const ids: number[] = [];
  for (const page of pages) {
    const id = objects.length; ids.push(id);
    const content = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
    const bytes = atob(page.toDataURL('image/jpeg', 0.9).split(',')[1]);
    let hex = ''; for (let i=0; i<bytes.length; i++) hex += bytes.charCodeAt(i).toString(16).padStart(2,'0');
    hex += '>';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>',
      '<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream',
      '<< /Type /XObject /Subtype /Image /Width '+page.width+' /Height '+page.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length '+hex.length+' >>\nstream\n'+hex+'\nendstream');
  }
  objects[2] = '<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>';
  let body='%PDF-1.4\n'; const offsets=[0];
  for(let i=1;i<objects.length;i++){ offsets[i]=body.length; body+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=body.length;
  body+='xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return new Blob([body],{type:'application/pdf'});
}

export async function downloadTechnicianProfilePdf(profile: Profile, request?: TechnicianRegistrationRequestRecord | null) {
  const pages: HTMLCanvasElement[] = [];
  let {canvas,ctx} = canvasPage('Technician profile', profile.code); pages.push(canvas);
  let y=235;
  const rows: [string,string][] = [
    ['Full name',profile.fullName],['Login mobile',profile.mobile],['Email',profile.email || 'Not provided'],
    ['Address',profile.address || 'Not provided'],['Emergency contact',profile.emergencyContact || 'Not provided'],
    ['Department',profile.department || 'Not specified'],['Experience',profile.experienceYears === undefined ? 'Not specified' : profile.experienceYears+' years'],
    ['Status',profile.status],['Registration',request?.requestCode || 'No linked registration'],
    ['PIN',(profile.pinStatus || 'Private')+' — PIN not included. Contact LCW for reset.'],
  ];
  for(const [label,value] of rows){
    ctx.font='27px Arial'; const lines=wrap(ctx,value,PAGE_WIDTH-128);
    for(let i=0;i<Math.max(lines.length,1);i++){
      if(y+110>PAGE_HEIGHT-110){ ({canvas,ctx}=canvasPage('Technician profile — continued',profile.code));pages.push(canvas);y=235; }
      if(i===0){ctx.fillStyle='#475569';ctx.font='bold 22px Arial';ctx.fillText(label,64,y);y+=38;}
      ctx.fillStyle='#0b2039';ctx.font='27px Arial';ctx.fillText(lines[i] || '',64,y);y+=38;
    }
    y+=20;
  }
  for (const doc of request?.documents || []) {
    if (!doc.mimeType.startsWith('image/')) continue;
    const preview = await fetchRegistrationDocumentBlob(request!._id,doc.slot);
    try {
      const img = await photo(preview.url);
      const page=canvasPage((doc.slot || doc.category).replace(/_/g,' ')+' · '+doc.documentType,profile.code);
      const scale=Math.min((PAGE_WIDTH-128)/img.naturalWidth,(PAGE_HEIGHT-390)/img.naturalHeight);
      page.ctx.drawImage(img,(PAGE_WIDTH-img.naturalWidth*scale)/2,220,img.naturalWidth*scale,img.naturalHeight*scale);
      pages.push(page.canvas);
    } finally { URL.revokeObjectURL(preview.url); }
  }
  const url=URL.createObjectURL(pdf(pages));
  const a=document.createElement('a'); a.href=url; a.download=profile.code.replace(/[^a-zA-Z0-9_-]/g,'_')+'-profile.pdf';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
