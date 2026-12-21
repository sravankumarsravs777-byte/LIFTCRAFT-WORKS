import { LCW_QUOTATION_LOGO } from './quotation-logo';

export const PDF_COLORS = {
  navy: '0.047 0.188 0.333', ink: '0.055 0.105 0.19',
  blue: '0.045 0.34 0.57', pale: '0.863 0.933 0.980',
  muted: '0.27 0.34 0.42', rule: '0.80 0.85 0.90',
  stripe: '0.953 0.969 0.976', white: '1 1 1',
};
export const PDF_CONTACT = {
  name: 'LIFTCRAFT WORKS (LCW)',
  state: 'Hyderabad, Telangana, India',
  phone: '+91 9440409484',
  email: 'contact@liftcraftworks.in',
  website: 'liftcraftworks.in',
  service: 'AMC SERVICE | 24/7 RESPONSE',
};
export const PDF_LOGO_OBJECT = `<< /Type /XObject /Subtype /Image /Width 298 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${LCW_QUOTATION_LOGO.length} >>\nstream\n${LCW_QUOTATION_LOGO}\nendstream`;
export const PDF_WATERMARK_OBJECT = '<< /Type /ExtGState /ca 0.055 /CA 0.055 >>';

export type BrandEscape = (value: string) => string;
export const asciiPdfText: BrandEscape = (value) => value
  .replace(/₹/g, 'Rs. ').replace(/[–—−]/g, '-').replace(/[•●]/g, '-')
  .replace(/[^\x20-\x7e]/g, ' ').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
export function brandText(value: string, x: number, y: number, size: number, bold = false, color = PDF_COLORS.ink, escape: BrandEscape = asciiPdfText) {
  return `BT ${color} rg /${bold ? 'F2' : 'F1'} ${size.toFixed(2)} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escape(value)}) Tj ET`;
}
// A conservative width estimate makes the header safe for long document codes/names.
export function brandTextWidth(value: string, size: number, bold = false): number {
  let units = 0;
  for (const c of value) units += /[ ilI.,:;!|']/.test(c) ? .30 : /[MW@%&]/.test(c) ? .94 : /[A-Z]/.test(c) ? .75 : /[mw]/.test(c) ? .83 : /[0-9]/.test(c) ? .58 : .60;
  return units * size * (bold ? 1.045 : 1);
}
export function brandFit(value: string, x: number, y: number, width: number, size: number, bold = false, color = PDF_COLORS.ink, escape: BrandEscape = asciiPdfText) {
  return brandText(value, x, y, Math.min(size, size * width / Math.max(1, brandTextWidth(value, size, bold))), bold, color, escape);
}
export function brandDivision(raw?: string) {
  const v = String(raw || '').toUpperCase();
  if (v.includes('CCTV') || v.includes('SECURITY')) return 'CCTV & SECURITY SYSTEMS';
  if (v.includes('ELECTRICAL')) return 'ELECTRICAL SERVICES';
  if (v.includes('LIFT') || v.includes('ELEVATOR')) return 'ELEVATOR SOLUTIONS';
  return 'ELEVATORS | SECURITY | ELECTRICAL';
}
export function brandHeader(title: string, subtitle: string, reference: string, division?: string, escape: BrandEscape = asciiPdfText, inset = 32, top = 836, continuation = false): string[] {
  const c = PDF_COLORS, right = 595-inset;
  const watermark = 'q /GSWatermark gs 330 0 0 110.74 132.5 366 cm /Logo Do Q';
  if (continuation) return [watermark];
  const badgeW = (right-inset)*.38, badgeX=right-badgeW;
  const titleSize=Math.min(17,17*(badgeW-20)/Math.max(1,brandTextWidth(title,17,true)));
  return [
    watermark,
    'q 76 0 0 25.5 '+inset+' '+(top-25.5)+' cm /Logo Do Q',
    brandFit(PDF_CONTACT.name, inset, top-40, badgeX-inset-12, 16.6, true, c.navy, escape),
    brandFit(brandDivision(division), inset, top-53, badgeX-inset-12, 9.3, true, c.blue, escape),
    brandFit('Sales - Installation - Modernization - Service & AMC', inset, top-64, badgeX-inset-12, 8.2, false, c.muted, escape),
    `${c.navy} rg ${badgeX} ${top-59} ${badgeW} 59 re f`,
    brandText(title, right-10-brandTextWidth(title,titleSize,true), top-20, titleSize, true, c.white, escape),
    brandFit(subtitle, badgeX+10, top-36, badgeW-20, 9.2, false, c.pale, escape),
    brandFit(reference, badgeX+10, top-49, badgeW-20, 8.3, true, c.white, escape),
    `${c.navy} RG 1.3 w ${inset} ${top-72} m ${right} ${top-72} l S`,
  ];
}
export function brandFooter(page: number, total: number, contact: Partial<{ name: string; state: string; phone: string; email: string; website: string }> = {}, escape: BrandEscape = asciiPdfText, inset = 32): string[] {
  const c = PDF_COLORS, right=595-inset, width=right-inset;
  const name = contact.name || PDF_CONTACT.name;
  const phone = contact.phone || PDF_CONTACT.phone;
  const email = contact.email || PDF_CONTACT.email;
  const website = contact.website || PDF_CONTACT.website;
  return [
    `${c.navy} rg ${inset} 34 ${width} 31 re f`,
    `${c.white} rg ${inset+5} 38 65 23 re f`,
    'q 62 0 0 20.8 '+(inset+6)+' 39 cm /Logo Do Q',
    brandFit(name + ' | ' + (contact.state || PDF_CONTACT.state), inset+77, 56, width-84, 8.3, true, c.pale, escape),
    brandFit(phone + ' | ' + email + ' | ' + website, inset+77, 46.5, width-84, 7.5, false, c.white, escape),
    brandFit(PDF_CONTACT.service, inset+77, 37.5, width-84, 7.5, true, c.white, escape),
    `${c.rule} RG .65 w ${inset} 29 m ${right} 29 l S`,
    brandFit(name, inset, 18, width-90, 8, false, c.muted, escape),
    brandText('Page ' + page + ' of ' + total, right-64, 18, 8, false, c.muted, escape),
  ];
}
