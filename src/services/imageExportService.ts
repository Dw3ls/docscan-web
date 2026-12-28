import type { ScannedPage } from '../types/scanner';
import { convertBlobToJpegBytes } from './imageProcessor';

export function downloadBlobFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

function stripExtension(name: string): string {
  const cleaned = name
    .replace(/\.(pdf|zip|jpe?g)$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .trim();
  return cleaned || 'Scan';
}

export async function exportSinglePageJpg(
  page: ScannedPage,
  quality: number = 0.85,
): Promise<Blob> {
  const sourceBlob = page.processedBlob ?? page.originalBlob;
  const bytes = await convertBlobToJpegBytes(sourceBlob, quality);
  return new Blob([bytes], { type: 'image/jpeg' });
}

export async function exportPagesZip(
  pages: ScannedPage[],
  baseName: string,
  quality: number = 0.85,
  onProgress?: (completed: number, total: number) => void,
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('Tambahkan minimal satu halaman sebelum mengekspor gambar.');
  }

  const { zipSync } = await import('fflate');
  const ordered = [...pages].sort((a, b) => a.order - b.order);
  const prefix = stripExtension(baseName);
  const files: Record<string, Uint8Array> = {};

  for (let i = 0; i < ordered.length; i += 1) {
    const page = ordered[i];
    const sourceBlob = page.processedBlob ?? page.originalBlob;
    const jpegBytes = await convertBlobToJpegBytes(sourceBlob, quality);
    const fileName = `${prefix}_${String(i + 1).padStart(2, '0')}.jpg`;
    files[fileName] = jpegBytes;
    onProgress?.(i + 1, ordered.length);
  }

  // level: 0 karena JPEG sudah terkompresi sehingga jauh lebih cepat dan hemat CPU di HP.
  const zipped = zipSync(files, { level: 0 });
  return new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
}
