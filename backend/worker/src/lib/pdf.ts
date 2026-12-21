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

export interface WorkerPdfDocumentItem {
  source: 'KYC' | 'REGISTRATION';
  category: string;
  documentType: string;
  maskedDocumentNumber?: string;
  mimeType: string;
  reviewStatus?: string;
  uploadedAt?: string;
  bytes?: Uint8Array;
}

export interface WorkerTechnicianDossierPdfInput {
  title: string;
  subtitle: string;
  referenceCode: string;
  generatedDate: string;
  fullName: string;
  mobile: string;
  pinConfigured?: boolean;
  email?: string;
  address?: string;
  emergencyContact?: string;
  department?: string;
  designation?: string;
  joiningDate?: string;
  experienceYears?: number;
  skills?: string[];
  specializations?: string[];
  serviceAreas?: string[];
  statusLabel: string;
  verificationLabel: string;
  sourceLabel?: string;
  rejectionReason?: string;
  requestedInfoMessage?: string;
  profilePhoto?: { bytes: Uint8Array; mimeType: string };
  documents: WorkerPdfDocumentItem[];
}

export interface PdfPreparedImage {
  width: number;
  height: number;
  dictBody: string;
  streamBytes: Uint8Array;
}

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

  pushTextObj(5, `5 0 obj\n${PDF_LOGO_OBJECT}\nendobj\n`);
  pushTextObj(6, `6 0 obj\n${PDF_WATERMARK_OBJECT}\nendobj\n`);
  for (const page of pages) {
    const xObjectRefs: string[] = ['/Logo 5 0 R'];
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
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents ${contentObjId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xObjDict} /ExtGState << /GSWatermark 6 0 R >> >> >>\nendobj\n`,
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

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function parseJpegInfo(bytes: Uint8Array): {
  width: number;
  height: number;
  components: number;
} | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;
    if (
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3
    ) {
      if (offset + 8 <= bytes.length) {
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const components = bytes[offset + 7];
        if (width > 0 && height > 0) {
          return { width, height, components };
        }
      }
    }
    offset += segLen;
  }
  return null;
}

async function zlibTransform(
  data: Uint8Array,
  mode: 'decompress' | 'compress',
): Promise<Uint8Array> {
  const StreamCtor =
    mode === 'decompress' ? DecompressionStream : CompressionStream;
  if (typeof StreamCtor === 'undefined') {
    throw new Error('Web CompressionStream unavailable');
  }
  const stream = new StreamCtor('deflate');
  const writer = stream.writable.getWriter();
  await writer.write(data as unknown as BufferSource);
  await writer.close();
  const ab = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(ab);
}

function unfilterPngScanlines(
  raw: Uint8Array,
  width: number,
  height: number,
  bpp: number,
): Uint8Array {
  const stride = width * bpp;
  const expected = height * (stride + 1);
  if (raw.length < expected) {
    throw new Error('Truncated PNG scanline stream');
  }
  const output = new Uint8Array(height * stride);
  for (let row = 0; row < height; row += 1) {
    const inStart = row * (stride + 1);
    const filter = raw[inStart];
    const outStart = row * stride;
    for (let x = 0; x < stride; x += 1) {
      const byte = raw[inStart + 1 + x];
      const left = x >= bpp ? output[outStart + x - bpp] : 0;
      const up = row > 0 ? output[outStart - stride + x] : 0;
      const upLeft =
        row > 0 && x >= bpp ? output[outStart - stride + x - bpp] : 0;
      let val = byte;
      if (filter === 1) {
        val = (byte + left) & 0xff;
      } else if (filter === 2) {
        val = (byte + up) & 0xff;
      } else if (filter === 3) {
        val = (byte + ((left + up) >> 1)) & 0xff;
      } else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        val = (byte + pr) & 0xff;
      }
      output[outStart + x] = val;
    }
  }
  return output;
}

export async function prepareImageXObject(
  bytes?: Uint8Array,
): Promise<PdfPreparedImage | null> {
  if (!bytes || bytes.length < 16) return null;

  // JPEG (/DCTDecode)
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const info = parseJpegInfo(bytes);
    if (!info) return null;
    const cs =
      info.components === 1
        ? '/DeviceGray'
        : info.components === 4
          ? '/DeviceCMYK'
          : '/DeviceRGB';
    return {
      width: info.width,
      height: info.height,
      dictBody: `/Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode`,
      streamBytes: bytes,
    };
  }

  // PNG (/FlateDecode)
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    let offset = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 8;
    let colorType = 2;
    let interlace = 0;
    const idatParts: Uint8Array[] = [];
    while (offset + 12 <= bytes.length) {
      const length = readUint32BE(bytes, offset);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7],
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > bytes.length) break;
      if (type === 'IHDR' && length >= 13) {
        width = readUint32BE(bytes, dataStart);
        height = readUint32BE(bytes, dataStart + 4);
        bitDepth = bytes[dataStart + 8];
        colorType = bytes[dataStart + 9];
        interlace = bytes[dataStart + 12];
      } else if (type === 'IDAT') {
        idatParts.push(bytes.subarray(dataStart, dataEnd));
      } else if (type === 'IEND') {
        break;
      }
      offset = dataEnd + 4;
    }

    if (!width || !height || interlace !== 0 || bitDepth !== 8 || idatParts.length === 0) {
      return null;
    }

    const totalIdat = idatParts.reduce((acc, part) => acc + part.length, 0);
    const idat = new Uint8Array(totalIdat);
    let cursor = 0;
    for (const part of idatParts) {
      idat.set(part, cursor);
      cursor += part.length;
    }

    if (colorType === 2 || colorType === 0) {
      const colors = colorType === 2 ? 3 : 1;
      const cs = colorType === 2 ? '/DeviceRGB' : '/DeviceGray';
      return {
        width,
        height,
        dictBody: `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${colors} /BitsPerComponent 8 /Columns ${width} >>`,
        streamBytes: idat,
      };
    }

    // RGBA (colorType === 6): composite against white into RGB scanlines
    if (colorType === 6) {
      try {
        const decompressed = await zlibTransform(idat, 'decompress');
        const rgba = unfilterPngScanlines(decompressed, width, height, 4);
        const rgb = new Uint8Array(width * height * 3);
        for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
          const alpha = rgba[i + 3] / 255;
          const inv = 1 - alpha;
          rgb[j] = Math.round(rgba[i] * alpha + 255 * inv);
          rgb[j + 1] = Math.round(rgba[i + 1] * alpha + 255 * inv);
          rgb[j + 2] = Math.round(rgba[i + 2] * alpha + 255 * inv);
        }
        const compressedRgb = await zlibTransform(rgb, 'compress');
        return {
          width,
          height,
          dictBody: `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
          streamBytes: compressedRgb,
        };
      } catch {
        return null;
      }
    }
  }

  return null;
}

/**
 * Builds an A4-proportion PDF dossier inside Workers with header banner,
 * credential highlight box, optional embedded profile photo, profile rows, and
 * dedicated pages for each uploaded document image.
 */
export async function buildTechnicianDossierPdfBytes(
  input: WorkerTechnicianDossierPdfInput,
): Promise<Uint8Array> {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN = 36;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  const preparedProfilePhoto = input.profilePhoto
    ? await prepareImageXObject(input.profilePhoto.bytes)
    : null;
  const preparedDocs = await Promise.all(
    input.documents.map((d) => prepareImageXObject(d.bytes)),
  );

  interface PdfPagePlan {
    ops: string[];
    images: Array<{ alias: string; img: PdfPreparedImage }>;
  }

  const pages: PdfPagePlan[] = [];
  let imageCounter = 0;

  const startNewPage = (headerTitle: string): { page: PdfPagePlan; y: number } => {
    const ops = brandHeader(headerTitle, 'Confidential technician dossier', input.referenceCode + ' | ' + input.generatedDate, input.department);
    const page: PdfPagePlan = { ops, images: [] };
    pages.push(page);
    return { page, y: 754 };
  };

  let cur = startNewPage(input.title.toUpperCase());

  // Top summary + photo card
  const cardH = 112;
  const photoW = 96;
  const summaryW = CONTENT_W - photoW - 12;
  const cardBottomY = cur.y - cardH;

  // Left card
  cur.page.ops.push(
    `0.957 0.973 0.988 rg 0.816 0.843 0.871 RG 0.8 w ${MARGIN} ${cardBottomY} ${summaryW} ${cardH} re B`,
    `BT /F2 13 Tf 0.027 0.102 0.196 rg 1 0 0 1 ${MARGIN + 10} ${cur.y - 20} Tm (${escapePdfText(input.fullName)}) Tj ET`,
    `BT /F1 9 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${MARGIN + 10} ${cur.y - 36} Tm (${escapePdfText(input.subtitle)}) Tj ET`,
    // Credential inner box
    `1 1 1 rg 0.749 0.839 0.925 RG 0.8 w ${MARGIN + 10} ${cardBottomY + 10} ${summaryW - 20} 54 re B`,
    `BT /F2 8 Tf 0.027 0.545 0.816 rg 1 0 0 1 ${MARGIN + 18} ${cardBottomY + 50} Tm (TECHNICIAN APP LOGIN CREDENTIALS) Tj ET`,
    `BT /F1 8.5 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${MARGIN + 18} ${cardBottomY + 35} Tm (Mobile: ${escapePdfText(input.mobile)}    |    6-Digit PIN: ${escapePdfText(input.pinConfigured !== false ? 'Secured (Hashed)' : 'Not Set')}) Tj ET`,
    `BT /F2 9 Tf 0.059 0.090 0.165 rg 1 0 0 1 ${MARGIN + 18} ${cardBottomY + 19} Tm (Status: ${escapePdfText(input.statusLabel)}    |    KYC: ${escapePdfText(input.verificationLabel)}) Tj ET`,
  );

  // Right photo box
  const photoX = MARGIN + summaryW + 12;
  cur.page.ops.push(
    `0.973 0.980 0.988 rg 0.816 0.843 0.871 RG 0.8 w ${photoX} ${cardBottomY} ${photoW} ${cardH} re B`,
  );
  if (preparedProfilePhoto) {
    imageCounter += 1;
    const alias = `/Im${imageCounter}`;
    cur.page.images.push({ alias, img: preparedProfilePhoto });
    const boxW = photoW - 12;
    const boxH = cardH - 22;
    const scale = Math.min(
      boxW / preparedProfilePhoto.width,
      boxH / preparedProfilePhoto.height,
    );
    const drawW = Math.max(1, preparedProfilePhoto.width * scale);
    const drawH = Math.max(1, preparedProfilePhoto.height * scale);
    const dx = photoX + (photoW - drawW) / 2;
    const dy = cardBottomY + 16 + (boxH - drawH) / 2;
    cur.page.ops.push(
      `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm ${alias} Do Q`,
    );
    cur.page.ops.push(
      `BT /F1 7 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${photoX + 20} ${cardBottomY + 5} Tm (Profile Photo) Tj ET`,
    );
  } else {
    cur.page.ops.push(
      `BT /F1 8 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${photoX + 14} ${cardBottomY + 52} Tm (No Profile Photo) Tj ET`,
    );
  }

  cur.y = cardBottomY - 16;

  const drawSectionBar = (title: string) => {
    if (cur.y < 105) {
      cur = startNewPage(input.title.toUpperCase());
    }
    cur.page.ops.push(
      `0.027 0.545 0.816 rg ${MARGIN} ${cur.y - 20} ${CONTENT_W} 20 re f`,
      `BT /F2 9.5 Tf 1 1 1 rg 1 0 0 1 ${MARGIN + 8} ${cur.y - 14} Tm (${escapePdfText(title)}) Tj ET`,
    );
    cur.y -= 24;
  };

  const drawRows = (rows: Array<[string, string]>) => {
    for (const [label, value] of rows) {
      const wrapped = wrapLine(value || '-', 58);
      const rowH = Math.max(18, wrapped.length * 12 + 8);
      if (cur.y - rowH < 76) {
        cur = startNewPage(input.title.toUpperCase());
      }
      cur.page.ops.push(
        `1 1 1 rg 0.816 0.843 0.871 RG 0.5 w ${MARGIN} ${cur.y - rowH} ${CONTENT_W} ${rowH} re B`,
        `BT /F2 8.5 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${MARGIN + 8} ${cur.y - 13} Tm (${escapePdfText(label)}) Tj ET`,
      );
      wrapped.forEach((line, idx) => {
        cur.page.ops.push(
          `BT /F1 9 Tf 0.059 0.090 0.165 rg 1 0 0 1 ${MARGIN + 150} ${cur.y - 13 - idx * 12} Tm (${escapePdfText(line)}) Tj ET`,
        );
      });
      cur.y -= rowH;
    }
  };

  drawSectionBar('PERSONAL & EMPLOYMENT PROFILE');
  drawRows([
    ['Technician / Request ID', input.referenceCode],
    ['Full Name', input.fullName],
    ['Registered Mobile', input.mobile],
    [
      '6-Digit App Login PIN',
      input.pinConfigured !== false
        ? 'Secured (One-Way Hash Configured - Reset via CRM if forgotten)'
        : 'Not Set (Reset in CRM)',
    ],
    ['Email Address', input.email || '-'],
    ['Emergency Contact', input.emergencyContact || '-'],
    ['Residential Address', input.address || '-'],
    ['Department', input.department || '-'],
    ['Designation', input.designation || '-'],
    ['Joining Date', input.joiningDate || '-'],
    [
      'Experience',
      typeof input.experienceYears === 'number'
        ? `${input.experienceYears} years`
        : '-',
    ],
    ['Skills', input.skills?.length ? input.skills.join(', ') : '-'],
    [
      'Specializations',
      input.specializations?.length ? input.specializations.join(', ') : '-',
    ],
    [
      'Service Areas',
      input.serviceAreas?.length ? input.serviceAreas.join(', ') : '-',
    ],
    ['Verification Status', input.verificationLabel],
    ['Account Status', input.statusLabel],
    ...(input.sourceLabel ? [['Source', input.sourceLabel] as [string, string]] : []),
    ...(input.rejectionReason
      ? [['Rejection Reason', input.rejectionReason] as [string, string]]
      : []),
    ...(input.requestedInfoMessage
      ? [['Requested Info', input.requestedInfoMessage] as [string, string]]
      : []),
  ]);

  cur.y -= 12;
  drawSectionBar(`UPLOADED DOCUMENTS (${input.documents.length})`);
  if (input.documents.length === 0) {
    drawRows([['Documents', 'No documents uploaded yet']]);
  } else {
    drawRows(
      input.documents.map((item, idx) => [
        `Document #${idx + 1}`,
        [
          `${item.category} - ${item.documentType}`,
          item.maskedDocumentNumber ? `No: ${item.maskedDocumentNumber}` : null,
          item.reviewStatus ? `Status: ${item.reviewStatus}` : null,
          item.mimeType,
          item.uploadedAt ? `Uploaded: ${item.uploadedAt}` : null,
        ]
          .filter(Boolean)
          .join(' | '),
      ]),
    );
  }

  // Dedicated Attachment Page per document
  for (let i = 0; i < input.documents.length; i += 1) {
    const item = input.documents[i];
    const img = preparedDocs[i];
    const docPage = startNewPage(`DOCUMENT ATTACHMENT ${i + 1}`);
    let dy = docPage.y;

    docPage.page.ops.push(
      `0.957 0.973 0.988 rg 0.816 0.843 0.871 RG 0.8 w ${MARGIN} ${dy - 42} ${CONTENT_W} 42 re B`,
      `BT /F2 10 Tf 0.027 0.102 0.196 rg 1 0 0 1 ${MARGIN + 10} ${dy - 17} Tm (${escapePdfText(`${item.category} - ${item.documentType}`)}) Tj ET`,
      `BT /F1 8.5 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${MARGIN + 10} ${dy - 33} Tm (${escapePdfText(
        [
          `Source: ${item.source}`,
          item.maskedDocumentNumber ? `Doc No: ${item.maskedDocumentNumber}` : null,
          item.reviewStatus ? `Status: ${item.reviewStatus}` : null,
          item.mimeType,
        ]
          .filter(Boolean)
          .join(' | '),
      )}) Tj ET`,
    );

    dy -= 54;
    const frameBottom = 76;
    const frameH = dy - frameBottom;
    docPage.page.ops.push(
      `1 1 1 rg 0.816 0.843 0.871 RG 0.8 w ${MARGIN} ${frameBottom} ${CONTENT_W} ${frameH} re B`,
    );

    if (img) {
      imageCounter += 1;
      const alias = `/Im${imageCounter}`;
      docPage.page.images.push({ alias, img });
      const availW = CONTENT_W - 24;
      const availH = frameH - 24;
      const scale = Math.min(availW / img.width, availH / img.height);
      const drawW = Math.max(1, img.width * scale);
      const drawH = Math.max(1, img.height * scale);
      const ix = MARGIN + 12 + (availW - drawW) / 2;
      const iy = frameBottom + 12 + (availH - drawH) / 2;
      docPage.page.ops.push(
        `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)} cm ${alias} Do Q`,
      );
    } else {
      const note =
        item.mimeType === 'application/pdf'
          ? 'Uploaded file is a PDF document (metadata recorded above; view attachment in CRM).'
          : 'Document binary preview could not be embedded inline.';
      docPage.page.ops.push(
        `BT /F1 10 Tf 0.400 0.439 0.522 rg 1 0 0 1 ${MARGIN + 40} ${frameBottom + frameH / 2} Tm (${escapePdfText(note)}) Tj ET`,
      );
    }
  }

  pages.forEach((p, idx) => p.ops.push(...brandFooter(idx + 1, pages.length)));
  return assemblePdfDocument(pages, PAGE_W, PAGE_H);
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
