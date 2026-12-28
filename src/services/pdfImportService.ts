const MAX_RENDER_SIDE = 2000;

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi halaman PDF menjadi gambar.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Mengimpor seluruh halaman dari file PDF lokal menjadi array JPEG Blob (maks 2000 px).
 * pdfjs-dist dimuat secara lazy sehingga tidak membebani bundle awal.
 */
export async function extractPagesFromPdfFile(
  file: File,
  onPageProgress?: (current: number, total: number) => void,
): Promise<Blob[]> {
  const [pdfjsLib, workerUrlModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlModule.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;

  try {
    const blobs: Blob[] = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      onPageProgress?.(pageNum, pdf.numPages);
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const longestBase = Math.max(baseViewport.width, baseViewport.height);
      const targetScale = Math.min(2, MAX_RENDER_SIDE / Math.max(1, longestBase));
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement('canvas');
      try {
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Gagal membuat konteks kanvas untuk membaca halaman PDF.');
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport }).promise;
        const blob = await canvasToJpegBlob(canvas, 0.92);
        blobs.push(blob);
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return blobs;
  } finally {
    await pdf.destroy();
  }
}
