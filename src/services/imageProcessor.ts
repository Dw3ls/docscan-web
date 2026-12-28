import type {
  CropQuad,
  FilterMode,
  PageRotation,
  SignaturePlacement,
} from '../types/scanner';
import type {
  PixelFilterRequest,
  PixelFilterResponse,
  PixelFilterType,
} from '../workers/pixelFilter.worker';
import { warpAndFilterImage } from './opencvClient';

let pixelWorker: Worker | null = null;
let pixelReqId = 1;
const pendingPixelReqs = new Map<
  number,
  { resolve: (pixels: ArrayBuffer) => void; reject: (err: Error) => void }
>();

function runPixelFilterInWorker(
  pixels: ArrayBuffer,
  filter: PixelFilterType,
): Promise<ArrayBuffer> {
  if (typeof Worker === 'undefined') {
    const data = new Uint8ClampedArray(pixels);
    applyBasicPixelFilterInline(data, filter);
    return Promise.resolve(data.buffer);
  }

  if (!pixelWorker) {
    pixelWorker = new Worker(new URL('../workers/pixelFilter.worker.ts', import.meta.url), {
      type: 'module',
    });
    pixelWorker.onmessage = (event: MessageEvent<PixelFilterResponse>) => {
      const entry = pendingPixelReqs.get(event.data.id);
      if (!entry) return;
      pendingPixelReqs.delete(event.data.id);
      entry.resolve(event.data.pixels);
    };
    pixelWorker.onerror = (event) => {
      const err = new Error(event.message || 'Gagal menjalankan filter gambar di Web Worker.');
      for (const [id, entry] of pendingPixelReqs.entries()) {
        pendingPixelReqs.delete(id);
        entry.reject(err);
      }
      pixelWorker?.terminate();
      pixelWorker = null;
    };
  }

  const id = pixelReqId++;
  return new Promise<ArrayBuffer>((resolve, reject) => {
    pendingPixelReqs.set(id, { resolve, reject });
    const req: PixelFilterRequest = { id, filter, pixels };
    pixelWorker!.postMessage(req, [pixels]);
  });
}

const MAX_NORMALIZED_SIDE = 2000;
const THUMBNAIL_MAX_SIDE = 360;

type BasicCanvasFilter = 'original' | 'grayscale' | 'high-contrast';

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal menyimpan hasil kanvas menjadi gambar JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

async function decodeImageSource(
  input: Blob | File,
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(input, { imageOrientation: 'from-image' });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(bitmap, dx, dy, dw, dh),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback ke HTMLImageElement pada browser yang menolak opsi imageOrientation.
    }
  }

  const objectUrl = URL.createObjectURL(input);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
      element.src = objectUrl;
    });

    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(img, dx, dy, dw, dh),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  return /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(file.name);
}

/**
 * Normalisasi gambar masuk: hormati orientasi EXIF, beri latar putih untuk transparansi,
 * dan kecilkan sisi terpanjang maksimal 2000 px agar memori browser HP tetap aman (FR-03).
 */
export async function normalizeImage(
  file: File,
): Promise<{ blob: Blob; width: number; height: number }> {
  if (!isSupportedImageFile(file)) {
    throw new Error(`Format file "${file.name}" tidak didukung. Pilih gambar JPG, PNG, atau WebP.`);
  }

  const source = await decodeImageSource(file);
  const canvas = document.createElement('canvas');
  try {
    const longest = Math.max(source.width, source.height);
    const scale = longest > MAX_NORMALIZED_SIDE ? MAX_NORMALIZED_SIDE / longest : 1;
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    source.draw(ctx, 0, 0, targetW, targetH);

    const blob = await canvasToBlob(canvas, 0.92);
    return { blob, width: targetW, height: targetH };
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Membuat thumbnail ringan (maks 360 px, JPEG 0.7) agar daftar dokumen dan grid cepat dirender.
 */
export async function createThumbnailBlob(
  sourceBlob: Blob,
  maxSide: number = THUMBNAIL_MAX_SIDE,
  quality: number = 0.7,
): Promise<Blob> {
  const source = await decodeImageSource(sourceBlob);
  const canvas = document.createElement('canvas');
  try {
    const longest = Math.max(source.width, source.height);
    const scale = longest > maxSide ? maxSide / longest : 1;
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D untuk thumbnail.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    source.draw(ctx, 0, 0, targetW, targetH);
    return await canvasToBlob(canvas, quality);
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function applyBasicPixelFilterInline(data: Uint8ClampedArray, filter: PixelFilterType): void {
  if (filter === 'grayscale') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
    return;
  }

  const contrast = 1.55;
  const bias = 16;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const stretched = (lum - 128) * contrast + 128 + bias;
    const clamped = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
}

/**
 * Jalur cepat Canvas 2D murni untuk filter dasar Fase 1 (tanpa memuat OpenCV.js).
 */
export async function renderPageBlob(
  originalBlob: Blob,
  rotation: PageRotation,
  filter: BasicCanvasFilter,
  quality: number = 0.9,
): Promise<Blob> {
  const source = await decodeImageSource(originalBlob);
  const canvas = document.createElement('canvas');
  try {
    const swap = rotation === 90 || rotation === 270;
    const targetW = swap ? source.height : source.width;
    const targetH = swap ? source.width : source.height;

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: filter !== 'original' });
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    if (rotation === 0) {
      source.draw(ctx, 0, 0, targetW, targetH);
    } else {
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      source.draw(ctx, -source.width / 2, -source.height / 2, source.width, source.height);
      ctx.restore();
    }

    if (filter !== 'original') {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const filteredBuffer = await runPixelFilterInWorker(imageData.data.buffer, filter);
      const filteredData = new ImageData(new Uint8ClampedArray(filteredBuffer), targetW, targetH);
      ctx.putImageData(filteredData, 0, 0);
    }

    return await canvasToBlob(canvas, quality);
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar tanda tangan.'));
    img.src = src;
  });
}

/**
 * Menggabungkan overlay tanda tangan lokal ke atas hasil pemindaian halaman.
 */
export async function compositeSignaturesOnBlob(
  baseBlob: Blob,
  signatures?: SignaturePlacement[],
  quality: number = 0.9,
): Promise<Blob> {
  if (!signatures || signatures.length === 0) {
    return baseBlob;
  }

  const source = await decodeImageSource(baseBlob);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas untuk tanda tangan.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, source.width, source.height);
    source.draw(ctx, 0, 0, source.width, source.height);

    for (const sig of signatures) {
      const sigImg = await loadImageElement(sig.signatureDataUrl);
      const drawW = Math.max(24, sig.width * source.width);
      const safeRatio = sig.aspectRatio > 0.1 ? sig.aspectRatio : 2.5;
      const drawH = drawW / safeRatio;
      const x = sig.x * source.width - drawW / 2;
      const y = sig.y * source.height - drawH / 2;
      ctx.drawImage(sigImg, x, y, drawW, drawH);
    }

    return await canvasToBlob(canvas, quality);
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export interface ProcessPageOptions {
  cropQuad: CropQuad | null;
  rotation: PageRotation;
  filter: FilterMode;
  signatures?: SignaturePlacement[];
  quality?: number;
}

/**
 * Pipeline non-destructive (FR-11): selalu memproses ulang dari originalBlob.
 * Memuat OpenCV Web Worker secara lazy hanya ketika cropQuad diisi atau filter lanjutan dipilih.
 */
export async function processPageNonDestructive(
  originalBlob: Blob,
  options: ProcessPageOptions,
): Promise<Blob> {
  const quality = options.quality ?? 0.9;
  let resultBlob: Blob;

  if (
    !options.cropQuad &&
    (options.filter === 'original' ||
      options.filter === 'grayscale' ||
      options.filter === 'high-contrast')
  ) {
    resultBlob = await renderPageBlob(originalBlob, options.rotation, options.filter, quality);
  } else {
    resultBlob = await warpAndFilterImage(originalBlob, {
      cropQuad: options.cropQuad,
      rotation: options.rotation,
      filter: options.filter,
      quality,
    });
  }

  return compositeSignaturesOnBlob(resultBlob, options.signatures, quality);
}

/**
 * Konversi Blob gambar ke JPEG dengan kualitas dan batas sisi terpanjang opsional untuk pdf-lib.
 */
export async function convertBlobToJpegBytes(
  sourceBlob: Blob,
  quality: number,
  maxSide?: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const source = await decodeImageSource(sourceBlob);
  const canvas = document.createElement('canvas');
  try {
    const longest = Math.max(source.width, source.height);
    const scale = maxSide && longest > maxSide ? maxSide / longest : 1;
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas untuk ekspor JPEG.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    source.draw(ctx, 0, 0, targetW, targetH);

    const jpegBlob = await canvasToBlob(canvas, quality);
    const buffer = await jpegBlob.arrayBuffer();
    return new Uint8Array(buffer);
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}
