import { PDFDocument } from 'pdf-lib';
import type { PdfExportOptions, ScannedPage } from '../types/scanner';
import { convertBlobToJpegBytes } from './imageProcessor';

const A4_PORTRAIT_WIDTH = 595.28;
const A4_PORTRAIT_HEIGHT = 841.89;
const A4_MARGIN = 24;

export async function generateDocumentPdf(
  pages: ScannedPage[],
  options: PdfExportOptions,
  onProgress?: (completed: number, total: number) => void,
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('Tambahkan minimal satu halaman sebelum mengekspor PDF.');
  }

  const orderedPages = [...pages].sort((a, b) => a.order - b.order);
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('DocScan Web');
  pdfDoc.setProducer('DocScan Web (Client-Side)');
  pdfDoc.setCreationDate(new Date());

  for (let i = 0; i < orderedPages.length; i += 1) {
    const pageData = orderedPages[i];
    const sourceBlob = pageData.processedBlob ?? pageData.originalBlob;

    // Wajib konversi ke JPEG sesuai kualitas pilihan (tidak pernah menyematkan PNG mentah).
    const jpegBytes = await convertBlobToJpegBytes(sourceBlob, options.jpegQuality);
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);
    const { width: imgW, height: imgH } = embeddedImage.scale(1);

    if (options.paperSize === 'auto-fit') {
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
      const usableW = pageW - A4_MARGIN * 2;
      const usableH = pageH - A4_MARGIN * 2;

      const scale = Math.min(usableW / imgW, usableH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;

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

  const pdfBytes = await pdfDoc.save();
  const safeCopy = new Uint8Array(pdfBytes);
  return new Blob([safeCopy], { type: 'application/pdf' });
}
