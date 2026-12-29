import type {
  CropQuad,
  FilterMode,
  PageRotation,
  SignaturePlacement,
} from '../types/scanner';
import type {
  BasicCanvasFilterType,
  PixelFilterRequest,
  PixelFilterResponse,
  PixelFilterType,
} from '../workers/pixelFilter.worker';
import { warpAndFilterImage, warpAndFilterWithThumbnail } from './opencvClient';

let pixelWorker: Worker | null = null;
let pixelWorkerSupportsOffscreen = typeof OffscreenCanvas !== 'undefined';
let pixelReqId = 1;
const pendingPixelReqs = new Map<
  number,
  { resolve: (response: PixelFilterResponse) => void; reject: (err: Error) => void }
>();

function sendPixelWorkerRequest(
  req: PixelFilterRequest,
  transfer: Transferable[] = [],
): Promise<PixelFilterResponse> {
  if (!pixelWorker) {
    pixelWorker = new Worker(new URL('../workers/pixelFilter.worker.ts', import.meta.url), {
      type: 'module',
    });
    pixelWorker.onmessage = (event: MessageEvent<PixelFilterResponse>) => {
      const response = event.data;
      const entry = pendingPixelReqs.get(response.id);
      if (!entry) return;
      pendingPixelReqs.delete(response.id);
      if (response.type === 'ERROR') {
        entry.reject(new Error(response.message));
        return;
      }
      entry.resolve(response);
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

  return new Promise<PixelFilterResponse>((resolve, reject) => {
    pendingPixelReqs.set(req.id, { resolve, reject });
    pixelWorker!.postMessage(req, transfer);
  });
}

async function runPixelFilterInWorker(
  pixels: ArrayBuffer,
  filter: PixelFilterType,
): Promise<ArrayBuffer> {
  if (typeof Worker === 'undefined') {
    const data = new Uint8ClampedArray(pixels);
    applyBasicPixelFilterInline(data, filter);
    return data.buffer;
  }

  const id = pixelReqId++;
  const response = await sendPixelWorkerRequest(
    { id, type: 'PIXEL_BUFFER', filter, pixels },
    [pixels],
  );
  if (response.type !== 'PIXEL_BUFFER_OK') {
    throw new Error('Respons filter piksel tidak valid.');
  }
  return response.pixels;
}

const MAX_NORMALIZED_SIDE = 2000;
const THUMBNAIL_MAX_SIDE = 360;
const DEFAULT_JPEG_QUALITY = 0.88;
const FAST_PATH_MAX_JPEG_BYTES = 380 * 1024;

type BasicCanvasFilter = BasicCanvasFilterType;

const HIGH_CONTRAST_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i += 1) {
  const stretched = (i - 128) * 1.55 + 128 + 16;
  HIGH_CONTRAST_LUT[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);
}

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

    const blob = await canvasToBlob(canvas, DEFAULT_JPEG_QUALITY);
    return { blob, width: targetW, height: targetH };
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Single-pass import: decode gambar sekali saja untuk menghasilkan
 * originalBlob (<= 2000 px) sekaligus thumbnailBlob (<= 360 px).
 */
export async function prepareImportedImage(
  file: File,
): Promise<{ originalBlob: Blob; thumbnailBlob: Blob; width: number; height: number }> {
  if (!isSupportedImageFile(file)) {
    throw new Error(`Format file "${file.name}" tidak didukung. Pilih gambar JPG, PNG, atau WebP.`);
  }

  const source = await decodeImageSource(file);
  const normCanvas = document.createElement('canvas');
  const thumbCanvas = document.createElement('canvas');
  try {
    const longest = Math.max(source.width, source.height);
    const scale = longest > MAX_NORMALIZED_SIDE ? MAX_NORMALIZED_SIDE / longest : 1;
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));

    normCanvas.width = targetW;
    normCanvas.height = targetH;
    const normCtx = normCanvas.getContext('2d');
    if (!normCtx) {
      throw new Error('Gagal membuat konteks kanvas 2D.');
    }

    normCtx.fillStyle = '#FFFFFF';
    normCtx.fillRect(0, 0, targetW, targetH);
    source.draw(normCtx, 0, 0, targetW, targetH);
    source.cleanup();

    const thumbLongest = Math.max(targetW, targetH);
    const thumbScale = thumbLongest > THUMBNAIL_MAX_SIDE ? THUMBNAIL_MAX_SIDE / thumbLongest : 1;
    const thumbW = Math.max(1, Math.round(targetW * thumbScale));
    const thumbH = Math.max(1, Math.round(targetH * thumbScale));

    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const originalBlob = await canvasToBlob(normCanvas, DEFAULT_JPEG_QUALITY);
      return { originalBlob, thumbnailBlob: originalBlob, width: targetW, height: targetH };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(normCanvas, 0, 0, thumbW, thumbH);

    const [originalBlob, thumbnailBlob] = await Promise.all([
      canvasToBlob(normCanvas, DEFAULT_JPEG_QUALITY),
      canvasToBlob(thumbCanvas, 0.7),
    ]);
    return { originalBlob, thumbnailBlob, width: targetW, height: targetH };
  } finally {
    source.cleanup();
    normCanvas.width = 0;
    normCanvas.height = 0;
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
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
      const lum = (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2] + 128) >> 8;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
    return;
  }

  for (let i = 0; i < data.length; i += 4) {
    const lum = (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2] + 128) >> 8;
    const mapped = HIGH_CONTRAST_LUT[lum];
    data[i] = mapped;
    data[i + 1] = mapped;
    data[i + 2] = mapped;
  }
}

function applyBrightnessContrastInline(
  data: Uint8ClampedArray,
  brightness: number,
  contrast: number,
): void {
  if (brightness === 0 && contrast === 0) return;
  const safeContrast = Math.max(-40, Math.min(40, contrast));
  const safeBrightness = Math.max(-40, Math.min(40, brightness));
  const alpha = 1 + safeContrast / 100;
  const beta = safeBrightness * 1.5;

  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v += 1) {
    const adjusted = Math.round((v - 128) * alpha + 128 + beta);
    lut[v] = adjusted < 0 ? 0 : adjusted > 255 ? 255 : adjusted;
  }

  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
}

async function renderPageCanvasFallback(
  originalBlob: Blob,
  rotation: PageRotation,
  filter: BasicCanvasFilter,
  quality: number,
  maxSide: number | undefined,
  includeThumbnail: boolean,
  brightness: number = 0,
  contrast: number = 0,
): Promise<{ processedBlob: Blob; thumbnailBlob?: Blob }> {
  const source = await decodeImageSource(originalBlob);
  const canvas = document.createElement('canvas');
  const thumbCanvas = includeThumbnail ? document.createElement('canvas') : null;
  try {
    const longestSrc = Math.max(source.width, source.height);
    const scale = maxSide && longestSrc > maxSide ? maxSide / longestSrc : 1;
    const drawW = Math.max(1, Math.round(source.width * scale));
    const drawH = Math.max(1, Math.round(source.height * scale));
    const swap = rotation === 90 || rotation === 270;
    const targetW = swap ? drawH : drawW;
    const targetH = swap ? drawW : drawH;
    const needsPixelPass = filter !== 'original' || brightness !== 0 || contrast !== 0;

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: needsPixelPass });
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    if (rotation === 0) {
      source.draw(ctx, 0, 0, drawW, drawH);
    } else {
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      source.draw(ctx, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    if (needsPixelPass) {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      if (filter !== 'original') {
        const filteredBuffer = await runPixelFilterInWorker(imageData.data.buffer, filter);
        const filteredBytes = new Uint8ClampedArray(filteredBuffer);
        if (brightness !== 0 || contrast !== 0) {
          applyBrightnessContrastInline(filteredBytes, brightness, contrast);
        }
        ctx.putImageData(new ImageData(filteredBytes, targetW, targetH), 0, 0);
      } else {
        applyBrightnessContrastInline(imageData.data, brightness, contrast);
        ctx.putImageData(imageData, 0, 0);
      }
    }

    if (!thumbCanvas) {
      const processedBlob = await canvasToBlob(canvas, quality);
      return { processedBlob };
    }

    const longestOut = Math.max(targetW, targetH);
    const thumbScale = longestOut > THUMBNAIL_MAX_SIDE ? THUMBNAIL_MAX_SIDE / longestOut : 1;
    thumbCanvas.width = Math.max(1, Math.round(targetW * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(targetH * thumbScale));
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const processedBlob = await canvasToBlob(canvas, quality);
      return { processedBlob };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const [processedBlob, thumbnailBlob] = await Promise.all([
      canvasToBlob(canvas, quality),
      canvasToBlob(thumbCanvas, 0.7),
    ]);
    return { processedBlob, thumbnailBlob };
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
    if (thumbCanvas) {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }
  }
}

/**
 * Jalur cepat Canvas 2D murni untuk filter dasar Fase 1 (berjalan di OffscreenCanvas Worker bila tersedia).
 */
export async function renderPageBlob(
  originalBlob: Blob,
  rotation: PageRotation,
  filter: BasicCanvasFilter,
  quality: number = DEFAULT_JPEG_QUALITY,
  maxSide?: number,
  brightness: number = 0,
  contrast: number = 0,
): Promise<Blob> {
  if (pixelWorkerSupportsOffscreen && typeof Worker !== 'undefined') {
    try {
      const id = pixelReqId++;
      const response = await sendPixelWorkerRequest({
        id,
        type: 'RENDER_PAGE_BLOB',
        blob: originalBlob,
        rotation,
        filter,
        quality,
        maxSide,
        brightness,
        contrast,
        includeThumbnail: false,
      });
      if (response.type === 'RENDER_PAGE_BLOB_OK') {
        return response.processedBlob;
      }
      if (response.type === 'UNSUPPORTED') {
        pixelWorkerSupportsOffscreen = false;
      }
    } catch {
      // Fallback ke kanvas main-thread jika worker OffscreenCanvas gagal di browser tertentu.
    }
  }

  const fallback = await renderPageCanvasFallback(
    originalBlob,
    rotation,
    filter,
    quality,
    maxSide,
    false,
    brightness,
    contrast,
  );
  return fallback.processedBlob;
}

export async function renderPageWithThumbnail(
  originalBlob: Blob,
  rotation: PageRotation,
  filter: BasicCanvasFilter,
  quality: number = DEFAULT_JPEG_QUALITY,
  maxSide?: number,
  brightness: number = 0,
  contrast: number = 0,
): Promise<{ processedBlob: Blob; thumbnailBlob: Blob }> {
  if (pixelWorkerSupportsOffscreen && typeof Worker !== 'undefined') {
    try {
      const id = pixelReqId++;
      const response = await sendPixelWorkerRequest({
        id,
        type: 'RENDER_PAGE_BLOB',
        blob: originalBlob,
        rotation,
        filter,
        quality,
        maxSide,
        brightness,
        contrast,
        includeThumbnail: true,
        thumbnailMaxSide: THUMBNAIL_MAX_SIDE,
      });
      if (response.type === 'RENDER_PAGE_BLOB_OK' && response.thumbnailBlob) {
        return {
          processedBlob: response.processedBlob,
          thumbnailBlob: response.thumbnailBlob,
        };
      }
      if (response.type === 'UNSUPPORTED') {
        pixelWorkerSupportsOffscreen = false;
      }
    } catch {
      // Fallback ke kanvas main-thread.
    }
  }

  const fallback = await renderPageCanvasFallback(
    originalBlob,
    rotation,
    filter,
    quality,
    maxSide,
    true,
    brightness,
    contrast,
  );
  return {
    processedBlob: fallback.processedBlob,
    thumbnailBlob: fallback.thumbnailBlob ?? fallback.processedBlob,
  };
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

async function compositeSignaturesWithThumbnail(
  baseBlob: Blob,
  signatures?: SignaturePlacement[],
  quality: number = DEFAULT_JPEG_QUALITY,
): Promise<{ processedBlob: Blob; thumbnailBlob: Blob } | null> {
  if (!signatures || signatures.length === 0) {
    return null;
  }

  const source = await decodeImageSource(baseBlob);
  const canvas = document.createElement('canvas');
  const thumbCanvas = document.createElement('canvas');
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

    const longest = Math.max(source.width, source.height);
    const scale = longest > THUMBNAIL_MAX_SIDE ? THUMBNAIL_MAX_SIDE / longest : 1;
    thumbCanvas.width = Math.max(1, Math.round(source.width * scale));
    thumbCanvas.height = Math.max(1, Math.round(source.height * scale));
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const processedBlob = await canvasToBlob(canvas, quality);
      return { processedBlob, thumbnailBlob: processedBlob };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const [processedBlob, thumbnailBlob] = await Promise.all([
      canvasToBlob(canvas, quality),
      canvasToBlob(thumbCanvas, 0.7),
    ]);
    return { processedBlob, thumbnailBlob };
  } finally {
    source.cleanup();
    canvas.width = 0;
    canvas.height = 0;
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
  }
}

export interface ProcessPageOptions {
  cropQuad: CropQuad | null;
  rotation: PageRotation;
  filter: FilterMode;
  brightness?: number;
  contrast?: number;
  signatures?: SignaturePlacement[];
  quality?: number;
  maxSide?: number;
  signal?: AbortSignal;
}

/**
 * Pipeline non-destructive (FR-11): selalu memproses ulang dari originalBlob.
 * Memuat OpenCV Web Worker secara lazy hanya ketika cropQuad diisi atau filter lanjutan dipilih.
 */
export async function processPageNonDestructive(
  originalBlob: Blob,
  options: ProcessPageOptions,
): Promise<Blob> {
  if (options.signal?.aborted) {
    throw new DOMException('Proses dibatalkan.', 'AbortError');
  }
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  const brightness = options.brightness ?? 0;
  const contrast = options.contrast ?? 0;
  let resultBlob: Blob;

  if (
    !options.cropQuad &&
    (options.filter === 'original' ||
      options.filter === 'grayscale' ||
      options.filter === 'high-contrast')
  ) {
    resultBlob = await renderPageBlob(
      originalBlob,
      options.rotation,
      options.filter,
      quality,
      options.maxSide,
      brightness,
      contrast,
    );
  } else {
    resultBlob = await warpAndFilterImage(originalBlob, {
      cropQuad: options.cropQuad,
      rotation: options.rotation,
      filter: options.filter,
      brightness,
      contrast,
      quality,
      maxSide: options.maxSide,
      signal: options.signal,
    });
  }

  if (options.signal?.aborted) {
    throw new DOMException('Proses dibatalkan.', 'AbortError');
  }
  return compositeSignaturesOnBlob(resultBlob, options.signatures, quality);
}

/**
 * Menghasilkan processedBlob dan thumbnailBlob sekaligus tanpa decode ulang JPEG.
 */
export async function processPageWithThumbnail(
  originalBlob: Blob,
  options: ProcessPageOptions,
): Promise<{ processedBlob: Blob; thumbnailBlob: Blob }> {
  if (options.signal?.aborted) {
    throw new DOMException('Proses dibatalkan.', 'AbortError');
  }
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  const brightness = options.brightness ?? 0;
  const contrast = options.contrast ?? 0;

  const isBasic =
    !options.cropQuad &&
    (options.filter === 'original' ||
      options.filter === 'grayscale' ||
      options.filter === 'high-contrast');

  const baseResult = isBasic
    ? await renderPageWithThumbnail(
        originalBlob,
        options.rotation,
        options.filter as BasicCanvasFilter,
        quality,
        options.maxSide,
        brightness,
        contrast,
      )
    : await warpAndFilterWithThumbnail(originalBlob, {
        cropQuad: options.cropQuad,
        rotation: options.rotation,
        filter: options.filter,
        brightness,
        contrast,
        quality,
        maxSide: options.maxSide,
        signal: options.signal,
      });

  if (options.signatures && options.signatures.length > 0) {
    const composited = await compositeSignaturesWithThumbnail(
      baseResult.processedBlob,
      options.signatures,
      quality,
    );
    if (composited) {
      return composited;
    }
  }

  return baseResult;
}

/**
 * Konversi Blob gambar ke JPEG dengan kualitas dan batas sisi terpanjang opsional untuk pdf-lib.
 * Menggunakan Zero-Reencode Fast Path untuk JPEG standar agar ekspor PDF 5-10x lebih cepat.
 */
export async function convertBlobToJpegBytes(
  sourceBlob: Blob,
  quality: number,
  maxSide?: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (
    sourceBlob.type === 'image/jpeg' &&
    maxSide === undefined &&
    (quality >= 0.88 || (quality >= 0.8 && sourceBlob.size <= FAST_PATH_MAX_JPEG_BYTES))
  ) {
    const buffer = await sourceBlob.arrayBuffer();
    return new Uint8Array(buffer);
  }

  if (pixelWorkerSupportsOffscreen && typeof Worker !== 'undefined') {
    try {
      const id = pixelReqId++;
      const response = await sendPixelWorkerRequest({
        id,
        type: 'ENCODE_JPEG_BLOB',
        blob: sourceBlob,
        quality,
        maxSide,
      });
      if (response.type === 'ENCODE_JPEG_BLOB_OK') {
        return new Uint8Array(response.bytes);
      }
      if (response.type === 'UNSUPPORTED') {
        pixelWorkerSupportsOffscreen = false;
      }
    } catch {
      // Fallback ke kanvas main-thread jika worker OffscreenCanvas gagal.
    }
  }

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
