function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(line: string, maxChars = 88): string[] {
  if (line.length <= maxChars) return [line];
  const words = line.split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      out.push(current);
      current = word;
    }
  }
  if (current) out.push(current);
  return out;
}

export interface PdfLine {
  text: string;
  bold?: boolean;
  fontSize?: number;
}

/**
 * Generates a lightweight standards-compliant %PDF-1.4 document with zero
 * external native dependencies.
 */
export function buildSimplePdf(title: string, lines: PdfLine[]): Buffer {
  const allLines: PdfLine[] = [
    { text: 'LIFTCRAFT WORKS (LCW)', bold: true, fontSize: 16 },
    { text: title, bold: true, fontSize: 13 },
    { text: '----------------------------------------------------------------------------------------' },
    ...lines.flatMap((entry) =>
      wrapText(entry.text, entry.fontSize && entry.fontSize > 11 ? 72 : 88).map(
        (chunk) => ({
          text: chunk,
          bold: entry.bold,
          fontSize: entry.fontSize || 10,
        }),
      ),
    ),
  ];

  // Split across A4 pages (top margin 790pt down to 48pt)
  const pages: PdfLine[][] = [];
  let currentPage: PdfLine[] = [];
  let y = 785;
  for (const item of allLines) {
    const step = (item.fontSize || 10) + 5;
    if (y - step < 48 && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      y = 785;
    }
    currentPage.push(item);
    y -= step;
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  // Object allocation:
  // 1: Catalog, 2: Pages, 3: Helvetica (/F1), 4: Helvetica-Bold (/F2),
  // Then per page i: pageObjId = 5 + i*2, contentObjId = 6 + i*2
  const objects: string[] = [];
  const pageObjIds = pages.map((_, idx) => 5 + idx * 2);

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`,
  );

  pages.forEach((pageLines, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    let cursorY = 785;
    const ops: string[] = ['BT'];
    for (const line of pageLines) {
      const size = line.fontSize || 10;
      const font = line.bold ? '/F2' : '/F1';
      ops.push(`${font} ${size} Tf`);
      ops.push(`1 0 0 1 42 ${cursorY} Tm`);
      ops.push(`(${escapePdfText(line.text)}) Tj`);
      cursorY -= size + 5;
    }
    ops.push('ET');
    const stream = ops.join('\n');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  });

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets: number[] = [0];
  let bytePos = chunks[0].length;

  for (const obj of objects) {
    offsets.push(bytePos);
    const buf = Buffer.from(obj, 'utf8');
    chunks.push(buf);
    bytePos += buf.length;
  }

  const xrefOffset = bytePos;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'utf8'));

  return Buffer.concat(chunks);
}
