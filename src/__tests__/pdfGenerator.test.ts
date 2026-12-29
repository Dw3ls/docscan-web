import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { generateDocumentPdf } from '../services/pdfGenerator';
import type { ScannedPage } from '../types/scanner';

// 1x1 white JPEG valid minimal bytes
const TINY_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
  0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
  0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
  0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
  0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x09, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xd2, 0xcf, 0x20, 0xff,
  0xd9,
]);

function makePage(id: string, order: number): ScannedPage {
  return {
    id,
    order,
    originalBlob: new Blob([TINY_JPEG_BYTES], { type: 'image/jpeg' }),
    processedBlob: null,
    rotation: 0,
    filter: 'original',
    cropQuad: null,
    createdAt: Date.now(),
  };
}

describe('pdfGenerator', () => {
  it('places 2 cards per A4 page in ktp-a4 mode', async () => {
    const encoder = vi.fn(async () => TINY_JPEG_BYTES);

    const pdfTwoCards = await generateDocumentPdf(
      [makePage('p1', 0), makePage('p2', 1)],
      { fileName: 'ktp.pdf', paperSize: 'ktp-a4', jpegQuality: 0.8 },
      undefined,
      encoder,
    );
    const loadedTwo = await PDFDocument.load(await pdfTwoCards.arrayBuffer());
    expect(loadedTwo.getPageCount()).toBe(1);

    const pdfThreeCards = await generateDocumentPdf(
      [makePage('p1', 0), makePage('p2', 1), makePage('p3', 2)],
      { fileName: 'ktp3.pdf', paperSize: 'ktp-a4', jpegQuality: 0.8 },
      undefined,
      encoder,
    );
    const loadedThree = await PDFDocument.load(await pdfThreeCards.arrayBuffer());
    expect(loadedThree.getPageCount()).toBe(2);
  });

  it('creates one page per image in a4 mode', async () => {
    const encoder = vi.fn(async () => TINY_JPEG_BYTES);
    const pdfBlob = await generateDocumentPdf(
      [makePage('p1', 0), makePage('p2', 1)],
      { fileName: 'doc.pdf', paperSize: 'a4', jpegQuality: 0.8 },
      undefined,
      encoder,
    );
    const loaded = await PDFDocument.load(await pdfBlob.arrayBuffer());
    expect(loaded.getPageCount()).toBe(2);
  });

  it('retries lower compression tiers when PDF exceeds maxFileSizeBytes', async () => {
    const bigJpeg = new Uint8Array(TINY_JPEG_BYTES.length + 5000);
    bigJpeg.set(TINY_JPEG_BYTES);

    const encoder = vi.fn(async (_blob: Blob, quality: number, maxSide?: number) => {
      if (maxSide && maxSide <= 1400 && quality <= 0.6) {
        return TINY_JPEG_BYTES;
      }
      return bigJpeg;
    });

    const pdfBlob = await generateDocumentPdf(
      [makePage('p1', 0)],
      {
        fileName: 'target.pdf',
        paperSize: 'a4',
        jpegQuality: 0.92,
        maxFileSizeBytes: 2048,
      },
      undefined,
      encoder,
    );

    expect(encoder.mock.calls.length).toBeGreaterThan(1);
    expect(pdfBlob.size).toBeLessThanOrEqual(2048);
  });

  it('uses zero-reencode fast path for standard JPEG blobs without canvas re-encoding', async () => {
    const pdfBlob = await generateDocumentPdf(
      [makePage('p1', 0), makePage('p2', 1)],
      { fileName: 'fast.pdf', paperSize: 'a4', jpegQuality: 0.8 },
    );
    const loaded = await PDFDocument.load(await pdfBlob.arrayBuffer());
    expect(loaded.getPageCount()).toBe(2);
  });

  it('sets PDF title metadata, supports margin-free A4, and draws page numbers', async () => {
    const pdfBlob = await generateDocumentPdf(
      [makePage('p1', 0), makePage('p2', 1)],
      {
        fileName: 'laporan-akhir.pdf',
        paperSize: 'a4',
        pageMargin: 'none',
        showPageNumbers: true,
        jpegQuality: 0.8,
      },
    );
    const loaded = await PDFDocument.load(await pdfBlob.arrayBuffer());
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getTitle()).toBe('laporan-akhir');
  });
});
