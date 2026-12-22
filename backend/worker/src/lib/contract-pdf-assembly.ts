import type { PdfPreparedImage } from './pdf-image';
import { PDF_LOGO_OBJECT, PDF_WATERMARK_OBJECT } from './pdf-brand';
export interface PdfPageAssemblyPlan {
  ops: string[];
  images: Array<{ alias: string; img: PdfPreparedImage }>;
}

export function assemblePdfDocument(
  pages: PdfPageAssemblyPlan[],
  pageW = 595,
  pageH = 842,
): Uint8Array {
  const encoder = new TextEncoder();
  let nextObjId = 7;
  const pageObjIds: number[] = [];
  const pdfObjBytes: Array<{ id: number; bytes: Uint8Array }> = [];

  const pushTextObj = (id: number, str: string) => {
    pdfObjBytes.push({ id, bytes: encoder.encode(str) });
  };

  pushTextObj(5, "5 0 obj\n"+PDF_LOGO_OBJECT+"\nendobj\n");
  pushTextObj(6, "6 0 obj\n"+PDF_WATERMARK_OBJECT+"\nendobj\n");
  for (const page of pages) {
    const xObjectRefs: string[] = ["/Logo 5 0 R"];
    for (const { alias, img } of page.images) {
      const imgObjId = nextObjId++;
      xObjectRefs.push(`${alias} ${imgObjId} 0 R`);
      const header = encoder.encode(
        `${imgObjId} 0 obj\n<< ${img.dictBody} /Length ${img.streamBytes.length} >>\nstream\n`,
      );
      const footer = encoder.encode(`\nendstream\nendobj\n`);
      const combined = new Uint8Array(
        header.length + img.streamBytes.length + footer.length,
      );
      combined.set(header, 0);
      combined.set(img.streamBytes, header.length);
      combined.set(footer, header.length + img.streamBytes.length);
      pdfObjBytes.push({ id: imgObjId, bytes: combined });
    }

    const pageObjId = nextObjId++;
    const contentObjId = nextObjId++;
    pageObjIds.push(pageObjId);

    const streamStr = page.ops.join('\n');
    const streamBytes = encoder.encode(streamStr);
    const xObjDict =
      xObjectRefs.length > 0 ? `/XObject << ${xObjectRefs.join(' ')} >>` : '';

    pushTextObj(
      pageObjId,
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents ${contentObjId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /ExtGState << /GSWatermark 6 0 R >> ${xObjDict} >> >>\nendobj\n`,
    );
    pushTextObj(
      contentObjId,
      `${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`,
    );
  }

  pushTextObj(1, '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  pushTextObj(
    2,
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`,
  );
  pushTextObj(
    3,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );
  pushTextObj(
    4,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  );

  pdfObjBytes.sort((a, b) => a.id - b.id);

  const chunks: Uint8Array[] = [encoder.encode('%PDF-1.4\n')];
  let byteOffset = chunks[0].length;
  const offsets: number[] = [0];

  for (const obj of pdfObjBytes) {
    offsets[obj.id] = byteOffset;
    chunks.push(obj.bytes);
    byteOffset += obj.bytes.length;
  }

  const totalObjs = pdfObjBytes.length + 1;
  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjs; id += 1) {
    xref += `${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  chunks.push(encoder.encode(xref));

  const totalSize = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

