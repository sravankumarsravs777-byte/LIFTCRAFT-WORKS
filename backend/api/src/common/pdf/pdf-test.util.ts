import * as zlib from 'zlib';

/**
 * Extracts readable text from PDF streams (both literal `(...)` strings and
 * PDFKit hex-encoded `<...>` glyph strings inside FlateDecode streams).
 */
export function extractPdfReadableText(pdfBuffer: Buffer): string {
  const latin1 = pdfBuffer.toString('latin1');
  const out: string[] = [latin1];

  const streamRegex = /stream\r?\n([\s\S]*?)(\r?\n)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin1)) !== null) {
    let rawStream = Buffer.from(match[1], 'latin1');
    let content = '';
    try {
      content = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      // If compressed zlib payload legitimately ended with 0x0D before `\nendstream`,
      // greedy `\r?\n` consumed that final byte; restore `\r` and retry inflation.
      if (match[2] === '\r\n') {
        try {
          rawStream = Buffer.from(`${match[1]}\r`, 'latin1');
          content = zlib.inflateSync(rawStream).toString('latin1');
        } catch {
          continue;
        }
      } else {
        continue;
      }
    }
    out.push(content);

    const decodedRun: string[] = [];
    const hexRegex = /<([0-9a-fA-F]{2,})>/g;
    let hexMatch: RegExpExecArray | null;
    while ((hexMatch = hexRegex.exec(content)) !== null) {
      const hex = hexMatch[1];
      if (hex.length % 2 === 0) {
        decodedRun.push(Buffer.from(hex, 'hex').toString('latin1'));
      }
    }
    if (decodedRun.length > 0) {
      out.push(decodedRun.join(' '));
      out.push(decodedRun.join(''));
    }
  }

  return out.join('\n');
}
