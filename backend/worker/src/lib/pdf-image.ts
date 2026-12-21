export interface PdfPreparedImage {
  width: number;
  height: number;
  dictBody: string;
  streamBytes: Uint8Array;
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
  const read = new Response(stream.readable).arrayBuffer();
  await writer.write(data as unknown as BufferSource);
  await writer.close();
  const ab = await read;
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
    if (!info || info.width*info.height>2_000_000) return null;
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

    if (!width || !height || width*height>2_000_000 || interlace !== 0 || bitDepth !== 8 || idatParts.length === 0) {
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

