import type { ScannedPage } from '../types/scanner';

export type OcrLanguage = 'ind+eng' | 'ind' | 'eng';

export interface OcrProgressInfo {
  page: number;
  totalPages: number;
  progress: number;
  status: string;
}

function translateStatus(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes('loading tesseract core')) return 'Memuat mesin OCR...';
  if (lower.includes('initializing')) return 'Menyiapkan pengenal teks...';
  if (lower.includes('loading language')) return 'Mengunduh data bahasa OCR...';
  if (lower.includes('recognizing')) return 'Membaca teks dari gambar...';
  return 'Memproses OCR...';
}

export async function recognizeImageText(
  imageBlob: Blob,
  lang: OcrLanguage = 'ind+eng',
  onProgress?: (info: OcrProgressInfo) => void,
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, {
    logger: (message) => {
      if (typeof message.progress === 'number') {
        onProgress?.({
          page: 1,
          totalPages: 1,
          progress: message.progress,
          status: translateStatus(message.status ?? ''),
        });
      }
    },
  });

  try {
    const result = await worker.recognize(imageBlob);
    return result.data.text.trim();
  } finally {
    await worker.terminate();
  }
}

export async function recognizeMultiplePagesText(
  pages: ScannedPage[],
  lang: OcrLanguage = 'ind+eng',
  onProgress?: (info: OcrProgressInfo) => void,
): Promise<string> {
  if (pages.length === 0) {
    return '';
  }

  const ordered = [...pages].sort((a, b) => a.order - b.order);
  let activePage = 1;

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, {
    logger: (message) => {
      if (typeof message.progress === 'number') {
        onProgress?.({
          page: activePage,
          totalPages: ordered.length,
          progress: message.progress,
          status: translateStatus(message.status ?? ''),
        });
      }
    },
  });

  try {
    const sections: string[] = [];
    for (let i = 0; i < ordered.length; i += 1) {
      activePage = i + 1;
      const page = ordered[i];
      const sourceBlob = page.processedBlob ?? page.originalBlob;
      const result = await worker.recognize(sourceBlob);
      const text = result.data.text.trim();
      sections.push(
        ordered.length > 1
          ? `--- Halaman ${i + 1} ---\n${text || '(Tidak ada teks terdeteksi)'}`
          : text,
      );
    }
    return sections.join('\n\n').trim();
  } finally {
    await worker.terminate();
  }
}
