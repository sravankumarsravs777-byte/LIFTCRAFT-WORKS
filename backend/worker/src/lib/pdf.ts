import type { Context } from 'hono';

function escapePdfText(raw: string): string {
  return raw
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 84): string[] {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean) return [''];
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Builds a valid multi-line %PDF-1.4 document with standard ASCII/Latin metrics
 * so browser PDF viewers and downloads display real document content inside Workers.
 */
export function buildLcwPdfBytes(options: {
  title: string;
  documentCode?: string;
  subtitle?: string;
  lines: string[];
  footer?: string;
}): Uint8Array {
  const allLines: Array<{ text: string; size: number }> = [
    { text: 'LIFTCRAFT WORKS (LCW)', size: 15 },
    {
      text: options.documentCode
        ? `${options.title} — ${options.documentCode}`
        : options.title,
      size: 13,
    },
  ];

  if (options.subtitle) {
    for (const part of wrapLine(options.subtitle, 82)) {
      allLines.push({ text: part, size: 10 });
    }
  }
  allLines.push({
    text: '--------------------------------------------------------------------------------',
    size: 10,
  });

  for (const rawLine of options.lines) {
    for (const wrapped of wrapLine(rawLine, 84)) {
      allLines.push({ text: wrapped, size: 10 });
    }
  }

  allLines.push({
    text: '--------------------------------------------------------------------------------',
    size: 10,
  });
  allLines.push({
    text:
      options.footer ||
      `Generated on ${new Date().toISOString().slice(0, 10)} | LIFTCRAFT WORKS`,
    size: 9,
  });

  const maxLinesPerPage = 44;
  const pages: Array<Array<{ text: string; size: number }>> = [];
  for (let i = 0; i < allLines.length; i += maxLinesPerPage) {
    pages.push(allLines.slice(i, i + maxLinesPerPage));
  }
  if (pages.length === 0) pages.push([{ text: options.title, size: 14 }]);

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: Font Helvetica, then pairs of (Page, ContentStream)
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let p = 0; p < pages.length; p += 1) {
    const pageObjNum = 4 + p * 2;
    const contentObjNum = pageObjNum + 1;
    pageObjNums.push(pageObjNum);

    const streamOps: string[] = ['BT'];
    let y = 760;
    for (const item of pages[p]) {
      streamOps.push(`/F1 ${item.size} Tf`);
      streamOps.push(`1 0 0 1 48 ${y} Tm (${escapePdfText(item.text)}) Tj`);
      y -= item.size >= 13 ? 20 : 15;
    }
    streamOps.push('ET');
    const stream = streamOps.join('\n');

    objects[pageObjNum] =
      `${pageObjNum} 0 obj\n` +
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Contents ${contentObjNum} 0 R /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`;
    objects[contentObjNum] =
      `${contentObjNum} 0 obj\n` +
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
  }

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;
  objects[3] =
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = body.length;
    body += objects[id];
  }

  const xrefOffset = body.length;
  body += `xref\n0 ${objects.length}\n`;
  body += '0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id += 1) {
    body += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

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
