import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfFromJpegPages,
  parseJpegDimensions,
} from '../src/utils/submissionPdfDownload';

test('parseJpegDimensions extracts width and height from SOF0 marker', () => {
  // Minimal JPEG SOI + SOF0 header: FF D8 | FF C0 00 0B 08 <H: 0x04B0=1200> <W: 0x0320=800>
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0xb0, 0x03, 0x20, 0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  assert.deepEqual(parseJpegDimensions(jpeg), { width: 800, height: 1200 });
});

test('buildPdfFromJpegPages creates a valid multi-page PDF 1.4 with accurate xref offsets', () => {
  const fakeJpeg1 = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const fakeJpeg2 = new Uint8Array([0xff, 0xd8, 0x00, 0xff, 0xd9]);

  const pdfBytes = buildPdfFromJpegPages([
    { bytes: fakeJpeg1, width: 1000, height: 1414 },
    { bytes: fakeJpeg2, width: 1414, height: 1000 },
  ]);

  const text = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('/Width 1000 /Height 1414'));
  assert.ok(text.includes('/Width 1414 /Height 1000'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));

  // Verify xref table points to exact object headers
  const xrefMatch = text.match(/xref\n0 9\n([\s\S]*?)trailer/);
  assert.ok(xrefMatch, 'xref table should exist');
  const entries = xrefMatch[1].trim().split('\n');
  assert.equal(entries.length, 9);
  for (let id = 1; id <= 8; id++) {
    const offset = Number(entries[id].slice(0, 10));
    const slice = Buffer.from(pdfBytes.subarray(offset, offset + 10)).toString('ascii');
    assert.ok(slice.startsWith(`${id} 0 obj`), `Object ${id} offset ${offset} should start with "${id} 0 obj", got "${slice}"`);
  }
});
