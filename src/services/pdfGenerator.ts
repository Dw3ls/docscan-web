import type { PdfExportOptions, ScannedPage } from '../types/scanner';
import { convertBlobToJpegBytes } from './imageProcessor';

const A4_PORTRAIT_WIDTH = 595.28;
const A4_PORTRAIT_HEIGHT = 841.89;
const A4_MARGIN = 24;

// Kotak proporsional kartu KTP/SIM/NPWP (rasio standar ~1.586:1) pada halaman A4 potret.
const KTP_BOX_WIDTH = 260;
const KTP_BOX_HEIGHT = 168;
const KTP_TOP_CENTER_Y = 560;
const KTP_BOTTOM_CENTER_Y = 280;

const TARGET_SIZE_TIERS: ReadonlyArray<{ quality: number; maxSide: number }> = [
  { quality: 0.72, maxSide: 1650 },
  { quality: 0.6, maxSide: 1400 },
  { quality: 0.5, maxSide: 1150 },
  { quality: 0.42, maxSide: 950 },
  { quality: 0.34, maxSide: 780 },
];

export type JpegBytesEncoder = (
  sourceBlob: Blob,
  quality: number,
  maxSide?: number,
) => Promise<Uint8Array<ArrayBuffer>>;

async function buildPdfBlobWithSettings(
  orderedPages: ScannedPage[],
  title: string,
  paperSize: PdfExportOptions['paperSize'],
  pageMargin: 'standard' | 'none',
  showPageNumbers: boolean,
  jpegQuality: number,
  maxSide: number | undefined,
  encodeJpeg: JpegBytesEncoder,
  onProgress?: (completed: number, total: number) => void,
): Promise<Blob> {
  // Dynamic import agar bundle awal tetap ringan (~540 kB pdf-lib hanya dimuat saat ekspor).
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title.replace(/\.pdf$/i, '').trim() || 'DocScan Web');
  pdfDoc.setCreator('DocScan Web');
  pdfDoc.setProducer('DocScan Web (Client-Side)');
  pdfDoc.setCreationDate(new Date());

  if (paperSize === 'ktp-a4') {
    for (let i = 0; i < orderedPages.length; i += 2) {
      const page = pdfDoc.addPage([A4_PORTRAIT_WIDTH, A4_PORTRAIT_HEIGHT]);
      const pair = [orderedPages[i], orderedPages[i + 1]].filter(Boolean);

      for (let slot = 0; slot < pair.length; slot += 1) {
        const pageData = pair[slot];
        const sourceBlob = pageData.processedBlob ?? pageData.originalBlob;
        const jpegBytes = await encodeJpeg(sourceBlob, jpegQuality, maxSide);
        const embeddedImage = await pdfDoc.embedJpg(jpegBytes);
        const { width: imgW, height: imgH } = embeddedImage.scale(1);

        const scale = Math.min(KTP_BOX_WIDTH / imgW, KTP_BOX_HEIGHT / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const x = (A4_PORTRAIT_WIDTH - drawW) / 2;
        const centerY = slot === 0 ? KTP_TOP_CENTER_Y : KTP_BOTTOM_CENTER_Y;
        const y = centerY - drawH / 2;

        // Bingkai tipis di sekitar kartu agar mudah dipotong saat dicetak.
        page.drawRectangle({
          x: x - 4,
          y: y - 4,
          width: drawW + 8,
          height: drawH + 8,
          borderColor: rgb(0.82, 0.85, 0.89),
          borderWidth: 0.6,
        });

        page.drawImage(embeddedImage, {
          x,
          y,
          width: drawW,
          height: drawH,
        });

        onProgress?.(i + slot + 1, orderedPages.length);
      }
    }
  } else {
    for (let i = 0; i < orderedPages.length; i += 1) {
      const pageData = orderedPages[i];
      const sourceBlob = pageData.processedBlob ?? pageData.originalBlob;

      // Wajib konversi ke JPEG sesuai kualitas pilihan (tidak pernah menyematkan PNG mentah).
      const jpegBytes = await encodeJpeg(sourceBlob, jpegQuality, maxSide);
      const embeddedImage = await pdfDoc.embedJpg(jpegBytes);
      const { width: imgW, height: imgH } = embeddedImage.scale(1);

      if (paperSize === 'auto-fit') {
        const page = pdfDoc.addPage([imgW, imgH]);
        page.drawImage(embeddedImage, {
          x: 0,
          y: 0,
          width: imgW,
          height: imgH,
        });
      } else {
        const isLandscape = imgW > imgH;
        const pageW = isLandscape ? A4_PORTRAIT_HEIGHT : A4_PORTRAIT_WIDTH;
        const pageH = isLandscape ? A4_PORTRAIT_WIDTH : A4_PORTRAIT_HEIGHT;
        const margin = pageMargin === 'none' ? 0 : A4_MARGIN;
        const bottomReserve = showPageNumbers ? Math.max(margin, 22) : margin;
        const usableW = pageW - margin * 2;
        const usableH = pageH - margin - bottomReserve;

        const scale = Math.min(usableW / imgW, usableH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const x = (pageW - drawW) / 2;
        const y = bottomReserve + (usableH - drawH) / 2;

        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embeddedImage, {
          x,
          y,
          width: drawW,
          height: drawH,
        });
      }

      onProgress?.(i + 1, orderedPages.length);
    }
  }

  if (showPageNumbers) {
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const pdfPages = pdfDoc.getPages();
    const total = pdfPages.length;
    const fontSize = 9;
    pdfPages.forEach((pdfPage, idx) => {
      const label = `${idx + 1} / ${total}`;
      const textWidth = font.widthOfTextAtSize(label, fontSize);
      const { width: pW } = pdfPage.getSize();
      pdfPage.drawText(label, {
        x: (pW - textWidth) / 2,
        y: 8,
        size: fontSize,
        font,
        color: rgb(0.38, 0.45, 0.54),
      });
    });
  }

  const pdfBytes = await pdfDoc.save();
  const safeCopy = new Uint8Array(pdfBytes);
  return new Blob([safeCopy], { type: 'application/pdf' });
}

export async function generateDocumentPdf(
  pages: ScannedPage[],
  options: PdfExportOptions,
  onProgress?: (completed: number, total: number) => void,
  customJpegEncoder?: JpegBytesEncoder,
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('Tambahkan minimal satu halaman sebelum mengekspor PDF.');
  }

  const encodeJpeg = customJpegEncoder ?? convertBlobToJpegBytes;
  const orderedPages = [...pages].sort((a, b) => a.order - b.order);
  const pageMargin = options.pageMargin ?? 'standard';
  const showPageNumbers = Boolean(options.showPageNumbers);

  let bestBlob = await buildPdfBlobWithSettings(
    orderedPages,
    options.fileName,
    options.paperSize,
    pageMargin,
    showPageNumbers,
    options.jpegQuality,
    undefined,
    encodeJpeg,
    onProgress,
  );

  const targetBytes = options.maxFileSizeBytes;
  if (!targetBytes || targetBytes <= 0 || bestBlob.size <= targetBytes) {
    return bestBlob;
  }

  // Otomatis turunkan kualitas dan dimensi gambar bertahap hingga memenuhi target ukuran file.
  for (const tier of TARGET_SIZE_TIERS) {
    const startQuality = Math.min(options.jpegQuality, tier.quality);
    const candidate = await buildPdfBlobWithSettings(
      orderedPages,
      options.fileName,
      options.paperSize,
      pageMargin,
      showPageNumbers,
      startQuality,
      tier.maxSide,
      encodeJpeg,
    );

    if (candidate.size < bestBlob.size) {
      bestBlob = candidate;
    }
    if (candidate.size <= targetBytes) {
      return candidate;
    }
  }

  return bestBlob;
}
