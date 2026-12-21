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

/** A4 branded renderer shared by invoices, AMC, receipts, reports and agreements. */
export function buildLcwPdfBytes(options: {
  title: string;
  documentCode?: string;
  subtitle?: string;
  lines: string[];
  footer?: string;
  division?: string;
}): Uint8Array {
  const c = PDF_COLORS;
  const left = 32, right = 563, width = 531, bottom = 76;
  const division = options.division || options.lines.find((l) => /^Division:/i.test(l))?.split(':').slice(1).join(':').trim();
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;
  let rowNumber = 0;
  function startPage() {
    ops = brandHeader(options.title, options.subtitle || 'LCW document', options.documentCode || '', division);
    y = 753;
    ops.push(`${c.pale} rg ${left} ${y - 22} ${width} 22 re f`, `${c.blue} rg ${left} ${y - 22} 3 22 re f`);
    ops.push(brandText(pages.length ? 'Document details (continued)' : 'Document details', left + 9, y - 15, 11, true, c.navy));
    y -= 27;
    ops.push(`${c.navy} rg ${left} ${y - 19} ${width} 19 re f`);
    ops.push(brandText('Description', left + 7, y - 13, 9, true, c.white), brandText('Details', left + 190, y - 13, 9, true, c.white));
    y -= 19;
    pages.push(ops);
  }
  startPage();
  const content = [...options.lines, ...(options.footer ? ['Note: ' + options.footer] : [])];
  for (const raw of content) {
    const split = raw.indexOf(':');
    const labeled = split > 0 && split <= 52 && !raw.slice(0, split).includes('\n');
    const label = labeled ? raw.slice(0, split + 1) : '';
    const value = labeled ? raw.slice(split + 1).trimStart() : raw;
    const a = labeled ? wrapWidth(label, 172, 9.5, true) : [];
    const b = wrapWidth(value, labeled ? 334 : 515, 9.5);
    const lines = Math.max(1, a.length, b.length);
    let first = 0;
    while (first < lines) {
      if (y - 26 < bottom) startPage();
      const count = Math.min(lines - first, Math.max(1, Math.floor((y - bottom - 10) / 13)));
      const height = Math.max(23, count * 13 + 10);
      if (y - height < bottom) { startPage(); continue; }
      if (rowNumber % 2 === 0) ops.push(`${c.stripe} rg ${left} ${y - height} ${width} ${height} re f`);
      for (let i = 0; i < count; i++) {
        const yy = y - 14 - i * 13;
        if (a[first+i]) ops.push(brandText(a[first+i], left+7, yy, 9.5, true, c.navy));
        if (b[first+i]) ops.push(brandText(b[first+i], labeled ? left+190 : left+7, yy, 9.5));
      }
      if (labeled) ops.push(`${c.rule} RG .45 w ${left+183} ${y} m ${left+183} ${y-height} l S`);
      y -= height;
      ops.push(`${c.rule} RG .45 w ${left} ${y} m ${right} ${y} l S`);
      first += count;
    }
    rowNumber++;
  }
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT,
  ];
  const kids: number[] = [];
  pages.forEach((page, index) => {
    const id = objects.length + 1;
    kids.push(id);
    const data = [...page, ...brandFooter(index + 1, pages.length)].join('\n') + '\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> /ExtGState << /GSWatermark 6 0 R >> >> >>`,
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
