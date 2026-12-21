import { LCW_QUOTATION_LOGO } from './quotation-logo';

export const PDF_COLORS = {
  navy: '0.035 0.19 0.35', ink: '0.055 0.105 0.19',
  blue: '0.045 0.34 0.57', pale: '0.86 0.93 0.97',
  muted: '0.27 0.34 0.42', rule: '0.80 0.85 0.90',
  stripe: '0.955 0.972 0.985', white: '1 1 1',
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
export function brandHeader(title: string, subtitle: string, reference: string, division?: string, escape: BrandEscape = asciiPdfText): string[] {
  const c = PDF_COLORS;
  return [
    'q /GSWatermark gs 330 0 0 110.74 132.5 366 cm /Logo Do Q',
    `${c.white} rg 0 770 595 72 re f`,
    'q 149 0 0 50 32 787 cm /Logo Do Q',
    brandFit(brandDivision(division), 32, 778, 285, 8.7, true, c.blue, escape),
    `${c.navy} rg 330 778 233 58 re f`,
    brandFit(title, 342, 814, 209, 16, true, c.white, escape),
    brandFit(subtitle, 342, 799, 209, 8.7, false, c.pale, escape),
    brandFit(reference, 342, 786, 209, 7.7, true, c.white, escape),
    `${c.navy} RG 1 w 32 770 m 563 770 l S`,
  ];
}
export function brandFooter(page: number, total: number, contact: Partial<{ name: string; state: string; phone: string; email: string; website: string }> = {}, escape: BrandEscape = asciiPdfText): string[] {
  const c = PDF_COLORS;
  const name = contact.name || PDF_CONTACT.name;
  const phone = contact.phone || PDF_CONTACT.phone;
  const email = contact.email || PDF_CONTACT.email;
  const website = contact.website || PDF_CONTACT.website;
  return [
    `${c.rule} RG .6 w 32 65 m 563 65 l S`,
    `${c.navy} rg 32 15 531 47 re f`,
    `${c.white} rg 39 22 105 34 re f`,
    'q 99 0 0 33.22 42 22.4 cm /Logo Do Q',
    brandFit(name + ' | ' + (contact.state || PDF_CONTACT.state), 152, 50, 400, 8.4, true, c.white, escape),
    brandFit(phone + ' | ' + email + ' | ' + website, 152, 37, 400, 7.8, false, c.white, escape),
    brandFit(PDF_CONTACT.service, 152, 25, 305, 8, true, c.pale, escape),
    brandText('Page ' + page + ' of ' + total, 500, 25, 7.3, false, c.white, escape),
  ];
}
