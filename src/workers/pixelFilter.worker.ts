/// <reference lib="webworker" />

import type { PageRotation } from '../types/scanner';

export type PixelFilterType = 'grayscale' | 'high-contrast';
export type BasicCanvasFilterType = 'original' | PixelFilterType;

export type PixelFilterRequest =
  | {
      id: number;
      type: 'PIXEL_BUFFER';
      filter: PixelFilterType;
      pixels: ArrayBuffer;
      brightness?: number;
      contrast?: number;
    }
  | {
      id: number;
      type: 'RENDER_PAGE_BLOB';
      blob: Blob;
      rotation: PageRotation;
      filter: BasicCanvasFilterType;
      quality: number;
      maxSide?: number;
      brightness?: number;
      contrast?: number;
      includeThumbnail?: boolean;
      thumbnailMaxSide?: number;
    }
  | {
      id: number;
      type: 'ENCODE_JPEG_BLOB';
      blob: Blob;
      quality: number;
      maxSide?: number;
    };

export type PixelFilterResponse =
  | {
      id: number;
      type: 'PIXEL_BUFFER_OK';
      pixels: ArrayBuffer;
    }
  | {
      id: number;
      type: 'RENDER_PAGE_BLOB_OK';
      processedBlob: Blob;
      thumbnailBlob?: Blob;
    }
  | {
      id: number;
      type: 'ENCODE_JPEG_BLOB_OK';
      bytes: ArrayBuffer;
    }
  | {
      id: number;
      type: 'UNSUPPORTED';
    }
  | {
      id: number;
      type: 'ERROR';
      message: string;
    };

// Precomputed LUT untuk high-contrast (contrast 1.55, bias 16) agar bebas operasi float per piksel.
const HIGH_CONTRAST_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i += 1) {
  const stretched = (i - 128) * 1.55 + 128 + 16;
  HIGH_CONTRAST_LUT[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);
}

function applyPixelFilter(data: Uint8ClampedArray, filter: PixelFilterType): void {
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

function applyBrightnessContrastPixels(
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

function supportsOffscreen(): boolean {
  return typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function';
}

async function decodeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(blob);
  }
}

async function handleRenderPageBlob(
  req: Extract<PixelFilterRequest, { type: 'RENDER_PAGE_BLOB' }>,
): Promise<PixelFilterResponse> {
  if (!supportsOffscreen()) {
    return { id: req.id, type: 'UNSUPPORTED' };
  }

  const bitmap = await decodeBitmap(req.blob);
  let canvas: OffscreenCanvas | null = null;
  let thumbCanvas: OffscreenCanvas | null = null;
  try {
    const longestSrc = Math.max(bitmap.width, bitmap.height);
    const scale = req.maxSide && longestSrc > req.maxSide ? req.maxSide / longestSrc : 1;
    const drawW = Math.max(1, Math.round(bitmap.width * scale));
    const drawH = Math.max(1, Math.round(bitmap.height * scale));
    const swap = req.rotation === 90 || req.rotation === 270;
    const targetW = swap ? drawH : drawW;
    const targetH = swap ? drawW : drawH;

    const brightness = req.brightness ?? 0;
    const contrast = req.contrast ?? 0;
    const needsPixelPass = req.filter !== 'original' || brightness !== 0 || contrast !== 0;

    canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d', { willReadFrequently: needsPixelPass });
    if (!ctx) {
      throw new Error('Gagal membuat konteks OffscreenCanvas 2D.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    if (req.rotation === 0) {
      ctx.drawImage(bitmap, 0, 0, drawW, drawH);
    } else {
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate((req.rotation * Math.PI) / 180);
      ctx.drawImage(bitmap, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    if (needsPixelPass) {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      if (req.filter !== 'original') {
        applyPixelFilter(imageData.data, req.filter);
      }
      if (brightness !== 0 || contrast !== 0) {
        applyBrightnessContrastPixels(imageData.data, brightness, contrast);
      }
      ctx.putImageData(imageData, 0, 0);
    }

    if (!req.includeThumbnail) {
      const processedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: req.quality });
      return { id: req.id, type: 'RENDER_PAGE_BLOB_OK', processedBlob };
    }

    const thumbMax = req.thumbnailMaxSide ?? 360;
    const longestOut = Math.max(targetW, targetH);
    const thumbScale = longestOut > thumbMax ? thumbMax / longestOut : 1;
    const thumbW = Math.max(1, Math.round(targetW * thumbScale));
    const thumbH = Math.max(1, Math.round(targetH * thumbScale));

    thumbCanvas = new OffscreenCanvas(thumbW, thumbH);
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const processedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: req.quality });
      return { id: req.id, type: 'RENDER_PAGE_BLOB_OK', processedBlob };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);

    const [processedBlob, thumbnailBlob] = await Promise.all([
      canvas.convertToBlob({ type: 'image/jpeg', quality: req.quality }),
      thumbCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 }),
    ]);
    return {
      id: req.id,
      type: 'RENDER_PAGE_BLOB_OK',
      processedBlob,
      thumbnailBlob,
    };
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (thumbCanvas) {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }
  }
}

async function handleEncodeJpegBlob(
  req: Extract<PixelFilterRequest, { type: 'ENCODE_JPEG_BLOB' }>,
): Promise<PixelFilterResponse> {
  if (!supportsOffscreen()) {
    return { id: req.id, type: 'UNSUPPORTED' };
  }

  const bitmap = await decodeBitmap(req.blob);
  let canvas: OffscreenCanvas | null = null;
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = req.maxSide && longest > req.maxSide ? req.maxSide / longest : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks OffscreenCanvas untuk kompresi JPEG.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const jpegBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: req.quality });
    const bytes = await jpegBlob.arrayBuffer();
    return { id: req.id, type: 'ENCODE_JPEG_BLOB_OK', bytes };
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

self.onmessage = async (event: MessageEvent<PixelFilterRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'PIXEL_BUFFER') {
      const data = new Uint8ClampedArray(req.pixels);
      applyPixelFilter(data, req.filter);
      if (req.brightness || req.contrast) {
        applyBrightnessContrastPixels(data, req.brightness ?? 0, req.contrast ?? 0);
      }
      const response: PixelFilterResponse = {
        id: req.id,
        type: 'PIXEL_BUFFER_OK',
        pixels: data.buffer,
      };
      self.postMessage(response, [response.pixels]);
      return;
    }

    if (req.type === 'RENDER_PAGE_BLOB') {
      const response = await handleRenderPageBlob(req);
      self.postMessage(response);
      return;
    }

    if (req.type === 'ENCODE_JPEG_BLOB') {
      const response = await handleEncodeJpegBlob(req);
      if (response.type === 'ENCODE_JPEG_BLOB_OK') {
        self.postMessage(response, [response.bytes]);
      } else {
        self.postMessage(response);
      }
    }
  } catch (error) {
    const response: PixelFilterResponse = {
      id: req.id,
      type: 'ERROR',
      message:
        error instanceof Error
          ? error.message
          : 'Gagal memproses gambar di Web Worker.',
    };
    self.postMessage(response);
  }
};
