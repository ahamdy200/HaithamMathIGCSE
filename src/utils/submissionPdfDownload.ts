import type { RenderedPageImage } from './pdfPageRenderer';

export interface SubmissionPdfInput {
  studentName?: string;
  assignment?: string;
  fileName?: string | null;
  fileMimeType?: string | null;
  fileBase64?: string | null;
  pageImages?: RenderedPageImage[] | null;
}

interface JpegPageData {
  bytes: Uint8Array;
  width: number;
  height: number;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] || '' : base64;
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  return Uint8Array.from(Buffer.from(clean, 'base64'));
}

function isPdfDataUrlOrMime(fileBase64?: string | null, fileMimeType?: string | null): boolean {
  if (fileMimeType && fileMimeType.toLowerCase().includes('pdf')) return true;
  if (fileBase64 && fileBase64.startsWith('data:application/pdf')) return true;
  return false;
}

function sanitizePdfFilename(input: SubmissionPdfInput): string {
  const rawName = (input.fileName || '').trim();
  if (rawName) {
    const base = rawName.replace(/[\\/:*?"<>|]+/g, '_').replace(/\.[^.]+$/, '');
    if (base) return `${base}.pdf`;
  }
  const student = (input.studentName || 'Student').trim().replace(/[\\/:*?"<>|]+/g, '_');
  const assignment = (input.assignment || 'Homework').trim().replace(/[\\/:*?"<>|]+/g, '_');
  return `${student} - ${assignment}.pdf`;
}

/**
 * Parse width & height from a JPEG SOF0/SOF2 marker when dimensions are not provided.
 */
export function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) break;
    const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
    if (segLen < 2) break;
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && i + 8 < bytes.length) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      if (width > 0 && height > 0) return { width, height };
    }
    i += 2 + segLen;
  }
  return null;
}

async function dataUrlToJpegPage(
  dataUrl: string,
  hintWidth?: number,
  hintHeight?: number
): Promise<JpegPageData> {
  const isJpeg =
    dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg');

  if (isJpeg) {
    const bytes = decodeBase64ToBytes(dataUrl);
    const parsed = parseJpegDimensions(bytes);
    const width = parsed?.width || hintWidth || 1240;
    const height = parsed?.height || hintHeight || 1754;
    return { bytes, width, height };
  }

  // Convert PNG / WebP / other browser-decodable images to JPEG via an offscreen canvas.
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode student page image.'));
    el.src = dataUrl;
  });

  const width = img.naturalWidth || hintWidth || 1240;
  const height = img.naturalHeight || hintHeight || 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.92);
  return {
    bytes: decodeBase64ToBytes(jpegUrl),
    width,
    height,
  };
}

/**
 * Build a standard PDF 1.4 byte array embedding one JPEG image per page.
 * Each page preserves the image aspect ratio scaled to A4 width (595.28 pt).
 */
export function buildPdfFromJpegPages(pages: JpegPageData[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('No pages available to build PDF.');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0]; // 1-based object offsets; index 0 unused

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };
  const pushStr = (s: string) => pushBytes(encoder.encode(s));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // Object 1: Catalog, Object 2: Pages
  // For each page i (0..n-1):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const pageObjIds = pages.map((_, i) => 3 + i * 3);

  const startObj = (id: number) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  const a4WidthPt = 595.28;
  pages.forEach((pg, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;
    const imgName = `/Im${i + 1}`;

    const wPt = a4WidthPt;
    const hPt = Number(((a4WidthPt * pg.height) / Math.max(1, pg.width)).toFixed(2));
    const streamStr = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n${imgName} Do\nQ\n`;
    const streamBytes = encoder.encode(streamStr);

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << ${imgName} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    startObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('\nendstream\nendobj\n');

    startObj(imageId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\nstream\n`
    );
    pushBytes(pg.bytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = offset;
  const totalObjects = 2 + pages.length * 3 + 1;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id++) {
    const offStr = String(offsets[id] ?? 0).padStart(10, '0');
    pushStr(`${offStr} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const result = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    result.set(c, pos);
    pos += c.length;
  }
  return result;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Download the student's submitted work as a PDF for external correction.
 * Uses the original uploaded PDF when available, or assembles a multi-page PDF from pageImages.
 */
export async function downloadStudentSubmissionPdf(input: SubmissionPdfInput): Promise<void> {
  const filename = sanitizePdfFilename(input);

  if (input.fileBase64 && isPdfDataUrlOrMime(input.fileBase64, input.fileMimeType)) {
    const bytes = decodeBase64ToBytes(input.fileBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    triggerBlobDownload(blob, filename);
    return;
  }

  const pageSources: Array<{ dataUrl: string; width?: number; height?: number }> = [];
  if (Array.isArray(input.pageImages) && input.pageImages.length > 0) {
    for (const pg of input.pageImages) {
      if (pg?.dataUrl) {
        pageSources.push({ dataUrl: pg.dataUrl, width: pg.width, height: pg.height });
      }
    }
  } else if (input.fileBase64) {
    pageSources.push({ dataUrl: input.fileBase64 });
  }

  if (pageSources.length === 0) {
    throw new Error('No uploaded PDF or page images found for this submission.');
  }

  const jpegPages = await Promise.all(
    pageSources.map((src) => dataUrlToJpegPage(src.dataUrl, src.width, src.height))
  );
  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  triggerBlobDownload(blob, filename);
}
