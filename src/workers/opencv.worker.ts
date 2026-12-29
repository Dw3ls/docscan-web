/// <reference lib="webworker" />

import type { CropQuad, FilterMode, PageRotation, Point } from '../types/scanner';
import { clamp01, euclideanDistance, orderQuadPoints } from '../utils/quadGeometry';
import type { OpenCvWorkerRequest, OpenCvWorkerResponse } from './opencvTypes';

interface Deletable {
  delete(): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CvModule = any;

/**
 * Pelacak siklus hidup objek WASM OpenCV (cv.Mat, cv.MatVector, dll.)
 * agar selalu dibersihkan secara LIFO di dalam blok finally.
 */
class MatScope {
  private readonly items: Deletable[] = [];

  track<T extends Deletable>(item: T): T {
    this.items.push(item);
    return item;
  }

  dispose(): void {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i];
      if (item && typeof item.delete === 'function') {
        try {
          item.delete();
        } catch {
          // Abaikan error ganda apabila objek sudah dibebaskan oleh WASM.
        }
      }
    }
    this.items.length = 0;
  }
}

const DEFAULT_INSET_QUAD: CropQuad = {
  topLeft: { x: 0.08, y: 0.08 },
  topRight: { x: 0.92, y: 0.08 },
  bottomRight: { x: 0.92, y: 0.92 },
  bottomLeft: { x: 0.08, y: 0.92 },
};

let cvInstance: CvModule | null = null;
let cvInitPromise: Promise<void> | null = null;

/**
 * Emscripten menambahkan Module["then"] yang mengembalikan dirinya sendiri,
 * sehingga melakukan await/return pada objek cv memicu microtask spinlock tak berujung.
 */
function stripEmscriptenThen(mod: CvModule): void {
  if (mod && (typeof mod === 'object' || typeof mod === 'function') && 'then' in mod) {
    try {
      delete mod.then;
    } catch {
      mod.then = undefined;
    }
  }
}

function waitForCvReady(candidate: CvModule): Promise<void> {
  if (!candidate) {
    return Promise.reject(new Error('Objek runtime OpenCV tidak ditemukan.'));
  }

  if (candidate.calledRun && typeof candidate.Mat === 'function') {
    stripEmscriptenThen(candidate);
    cvInstance = candidate;
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanupTimers = (timeoutId: number, pollId: number) => {
      self.clearTimeout(timeoutId);
      self.clearInterval(pollId);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanupTimers(timeoutId, pollId);
      stripEmscriptenThen(candidate);
      cvInstance = candidate;
      resolve();
    };

    const timeoutId = self.setTimeout(() => {
      if (settled) return;
      settled = true;
      self.clearInterval(pollId);
      reject(new Error('Waktu inisialisasi OpenCV.js habis.'));
    }, 30000);

    const pollId = self.setInterval(() => {
      if (candidate.calledRun && typeof candidate.Mat === 'function') {
        finish();
      }
    }, 40);

    const prevCallback = candidate.onRuntimeInitialized;
    candidate.onRuntimeInitialized = () => {
      if (typeof prevCallback === 'function') {
        prevCallback();
      }
      finish();
    };
  });
}

async function ensureOpenCv(scriptUrl: string): Promise<void> {
  if (cvInstance) {
    return;
  }
  if (cvInitPromise) {
    return cvInitPromise;
  }

  cvInitPromise = (async () => {
    const response = await fetch(scriptUrl);
    if (!response.ok) {
      throw new Error(`Gagal memuat aset OpenCV.js (HTTP ${response.status}).`);
    }
    const scriptText = await response.text();
    const workerGlobal = self as unknown as Record<string, unknown>;
    workerGlobal.Module = {};

    // Evaluasi non-strict dengan this === self agar wrapper UMD OpenCV 4.10 berjalan di ES Module Worker.
    const evaluator = new Function(scriptText);
    evaluator.call(self);

    const candidate = workerGlobal.cv ?? workerGlobal.Module;
    await waitForCvReady(candidate);
  })();

  try {
    await cvInitPromise;
  } catch (error) {
    cvInitPromise = null;
    throw error;
  }
}

function findBestQuadFromEdgeMap(
  cv: CvModule,
  edgeMat: CvModule,
  imgArea: number,
  workW: number,
  workH: number,
): { quad: CropQuad; area: number } | null {
  const scope = new MatScope();
  try {
    const contours = scope.track(new cv.MatVector());
    const hierarchy = scope.track(new cv.Mat());
    cv.findContours(edgeMat, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    let bestArea = 0;
    let bestPoints: Point[] | null = null;
    const minArea = imgArea * 0.1;
    const maxArea = imgArea * 0.985;
    const epsMultipliers = [0.02, 0.03, 0.04];

    for (let i = 0; i < contours.size(); i += 1) {
      const contour = scope.track(contours.get(i));
      const area = cv.contourArea(contour, false);
      if (area < minArea || area > maxArea || area <= bestArea) {
        continue;
      }

      const peri = cv.arcLength(contour, true);
      if (peri <= 0) {
        continue;
      }

      for (const epsFactor of epsMultipliers) {
        const approx = scope.track(new cv.Mat());
        cv.approxPolyDP(contour, approx, epsFactor * peri, true);
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          const data32S = approx.data32S;
          const pts: Point[] = [];
          for (let p = 0; p < 4; p += 1) {
            pts.push({
              x: data32S[p * 2] / workW,
              y: data32S[p * 2 + 1] / workH,
            });
          }
          bestArea = area;
          bestPoints = pts;
          break;
        }
      }
    }

    if (!bestPoints) {
      return null;
    }

    return { quad: orderQuadPoints(bestPoints), area: bestArea };
  } finally {
    scope.dispose();
  }
}

function supportsOffscreenWorker(): boolean {
  return typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function';
}

async function decodeBitmapInWorker(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(blob);
  }
}

async function decodeBlobToRgbaInWorker(
  blob: Blob,
  maxSide?: number,
): Promise<{ width: number; height: number; pixels: ArrayBuffer }> {
  const bitmap = await decodeBitmapInWorker(blob);
  let canvas: OffscreenCanvas | null = null;
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = maxSide && longest > maxSide ? maxSide / longest : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));
    canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Gagal membuat konteks OffscreenCanvas di worker.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    return {
      width: imageData.width,
      height: imageData.height,
      pixels: imageData.data.buffer,
    };
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

async function encodeRgbaToBlobsInWorker(
  width: number,
  height: number,
  pixels: ArrayBuffer,
  quality: number,
  includeThumbnail: boolean = false,
  thumbnailMaxSide: number = 360,
): Promise<{ processedBlob: Blob; thumbnailBlob?: Blob }> {
  const outCanvas = new OffscreenCanvas(width, height);
  let thumbCanvas: OffscreenCanvas | null = null;
  try {
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      throw new Error('Gagal membuat konteks OffscreenCanvas untuk menulis hasil.');
    }
    const imageData = new ImageData(new Uint8ClampedArray(pixels), width, height);
    outCtx.putImageData(imageData, 0, 0);

    if (!includeThumbnail) {
      const processedBlob = await outCanvas.convertToBlob({ type: 'image/jpeg', quality });
      return { processedBlob };
    }

    const longest = Math.max(width, height);
    const scale = longest > thumbnailMaxSide ? thumbnailMaxSide / longest : 1;
    const thumbW = Math.max(1, Math.round(width * scale));
    const thumbH = Math.max(1, Math.round(height * scale));
    thumbCanvas = new OffscreenCanvas(thumbW, thumbH);
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const processedBlob = await outCanvas.convertToBlob({ type: 'image/jpeg', quality });
      return { processedBlob };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(outCanvas, 0, 0, thumbW, thumbH);

    const [processedBlob, thumbnailBlob] = await Promise.all([
      outCanvas.convertToBlob({ type: 'image/jpeg', quality }),
      thumbCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 }),
    ]);
    return { processedBlob, thumbnailBlob };
  } finally {
    outCanvas.width = 0;
    outCanvas.height = 0;
    if (thumbCanvas) {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }
  }
}

function detectQuad(
  cv: CvModule,
  width: number,
  height: number,
  pixels: ArrayBuffer,
  fastMode: boolean = false,
): { quad: CropQuad; detected: boolean } {
  const scope = new MatScope();
  try {
    const raw = new Uint8ClampedArray(pixels);
    const src = scope.track(cv.matFromArray(height, width, cv.CV_8UC4, raw));

    const maxSide = fastMode ? 256 : 600;
    const scale = Math.max(width, height) > maxSide ? maxSide / Math.max(width, height) : 1;
    const workW = Math.max(32, Math.round(width * scale));
    const workH = Math.max(32, Math.round(height * scale));

    const resized = scope.track(new cv.Mat());
    if (scale < 1) {
      cv.resize(src, resized, new cv.Size(workW, workH), 0, 0, cv.INTER_AREA);
    } else {
      src.copyTo(resized);
    }

    const gray = scope.track(new cv.Mat());
    cv.cvtColor(resized, gray, cv.COLOR_RGBA2GRAY);

    const blurred = scope.track(new cv.Mat());
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);

    const kernel = scope.track(cv.Mat.ones(3, 3, cv.CV_8U));
    const imgArea = workW * workH;

    // Pass 1: Canny standar
    const edges1 = scope.track(new cv.Mat());
    const dilated1 = scope.track(new cv.Mat());
    cv.Canny(blurred, edges1, fastMode ? 45 : 50, fastMode ? 135 : 150);
    cv.dilate(edges1, dilated1, kernel);
    const result1 = findBestQuadFromEdgeMap(cv, dilated1, imgArea, workW, workH);
    if (result1) {
      return { quad: result1.quad, detected: true };
    }

    // Pass 2: Canny lebih sensitif untuk kertas dengan kontras tepi rendah
    const edges2 = scope.track(new cv.Mat());
    const dilated2 = scope.track(new cv.Mat());
    cv.Canny(blurred, edges2, 25, 85);
    cv.dilate(edges2, dilated2, kernel);
    const result2 = findBestQuadFromEdgeMap(cv, dilated2, imgArea, workW, workH);
    if (result2) {
      return { quad: result2.quad, detected: true };
    }

    if (fastMode) {
      return { quad: DEFAULT_INSET_QUAD, detected: false };
    }

    // Pass 3: Threshold Otsu sebelum Canny sebagai fallback terakhir
    const otsu = scope.track(new cv.Mat());
    const edges3 = scope.track(new cv.Mat());
    const dilated3 = scope.track(new cv.Mat());
    cv.threshold(blurred, otsu, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
    cv.Canny(otsu, edges3, 30, 90);
    cv.dilate(edges3, dilated3, kernel);
    const result3 = findBestQuadFromEdgeMap(cv, dilated3, imgArea, workW, workH);
    if (result3) {
      return { quad: result3.quad, detected: true };
    }

    return { quad: DEFAULT_INSET_QUAD, detected: false };
  } finally {
    scope.dispose();
  }
}

function applyRotation(cv: CvModule, src: CvModule, rotation: PageRotation, scope: MatScope): CvModule {
  if (rotation === 0) {
    return src;
  }
  const rotated = scope.track(new cv.Mat());
  if (rotation === 90) {
    cv.rotate(src, rotated, cv.ROTATE_90_CLOCKWISE);
  } else if (rotation === 180) {
    cv.rotate(src, rotated, cv.ROTATE_180);
  } else {
    cv.rotate(src, rotated, cv.ROTATE_90_COUNTERCLOCKWISE);
  }
  return rotated;
}

function applyFilter(cv: CvModule, rgba: CvModule, filter: FilterMode, scope: MatScope): CvModule {
  if (filter === 'original') {
    return rgba;
  }

  if (filter === 'grayscale') {
    const gray = scope.track(new cv.Mat());
    const out = scope.track(new cv.Mat());
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    cv.cvtColor(gray, out, cv.COLOR_GRAY2RGBA);
    return out;
  }

  if (filter === 'high-contrast') {
    const gray = scope.track(new cv.Mat());
    const enhanced = scope.track(new cv.Mat());
    const out = scope.track(new cv.Mat());
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    cv.convertScaleAbs(gray, enhanced, 1.45, -35);
    cv.cvtColor(enhanced, out, cv.COLOR_GRAY2RGBA);
    return out;
  }

  if (filter === 'bw-clean') {
    const gray = scope.track(new cv.Mat());
    const smoothed = scope.track(new cv.Mat());
    const binary = scope.track(new cv.Mat());
    const out = scope.track(new cv.Mat());
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, smoothed, new cv.Size(3, 3), 0);

    const minDim = Math.min(rgba.cols, rgba.rows);
    let blockSize = Math.round(minDim / 28);
    if (blockSize < 21) blockSize = 21;
    if (blockSize > 61) blockSize = 61;
    if (blockSize % 2 === 0) blockSize += 1;

    cv.adaptiveThreshold(
      smoothed,
      binary,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY,
      blockSize,
      11,
    );
    cv.cvtColor(binary, out, cv.COLOR_GRAY2RGBA);
    return out;
  }

  // magic-color: normalisasi iluminasi latar agar kertas cerah sambil mempertahankan warna tinta/stempel.
  const rgb = scope.track(new cv.Mat());
  cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);

  const bgScale = Math.max(0.2, Math.min(0.35, 320 / Math.max(rgba.cols, rgba.rows)));
  const bgW = Math.max(24, Math.round(rgba.cols * bgScale));
  const bgH = Math.max(24, Math.round(rgba.rows * bgScale));

  const small = scope.track(new cv.Mat());
  const dilated = scope.track(new cv.Mat());
  const blurredBg = scope.track(new cv.Mat());
  const bg = scope.track(new cv.Mat());
  const kernel = scope.track(cv.Mat.ones(7, 7, cv.CV_8U));

  cv.resize(rgb, small, new cv.Size(bgW, bgH), 0, 0, cv.INTER_AREA);
  cv.dilate(small, dilated, kernel);
  cv.GaussianBlur(dilated, blurredBg, new cv.Size(21, 21), 0);
  cv.resize(blurredBg, bg, new cv.Size(rgba.cols, rgba.rows), 0, 0, cv.INTER_LINEAR);

  // Hindari pembagian dengan nol pada area sangat gelap.
  const safeBg = scope.track(new cv.Mat());
  const floorMat = scope.track(new cv.Mat(bg.rows, bg.cols, bg.type(), new cv.Scalar(40, 40, 40)));
  cv.max(bg, floorMat, safeBg);

  const normalized = scope.track(new cv.Mat());
  cv.divide(rgb, safeBg, normalized, 255);

  const boosted = scope.track(new cv.Mat());
  cv.convertScaleAbs(normalized, boosted, 1.18, -22);

  const out = scope.track(new cv.Mat());
  cv.cvtColor(boosted, out, cv.COLOR_RGB2RGBA);
  return out;
}

function applyBrightnessContrast(
  cv: CvModule,
  rgba: CvModule,
  brightness: number,
  contrast: number,
  scope: MatScope,
): CvModule {
  if (brightness === 0 && contrast === 0) {
    return rgba;
  }
  const safeContrast = Math.max(-40, Math.min(40, contrast));
  const safeBrightness = Math.max(-40, Math.min(40, brightness));
  const alpha = 1 + safeContrast / 100;
  const beta = 128 * (1 - alpha) + safeBrightness * 1.5;

  const rgb = scope.track(new cv.Mat());
  const adjusted = scope.track(new cv.Mat());
  const out = scope.track(new cv.Mat());
  cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
  cv.convertScaleAbs(rgb, adjusted, alpha, beta);
  cv.cvtColor(adjusted, out, cv.COLOR_RGB2RGBA);
  return out;
}

function warpAndFilter(
  cv: CvModule,
  width: number,
  height: number,
  pixels: ArrayBuffer,
  cropQuad: CropQuad | null,
  rotation: PageRotation,
  filter: FilterMode,
  brightness: number = 0,
  contrast: number = 0,
): { width: number; height: number; pixels: ArrayBuffer } {
  const scope = new MatScope();
  try {
    const raw = new Uint8ClampedArray(pixels);
    const src = scope.track(cv.matFromArray(height, width, cv.CV_8UC4, raw));

    let working = src;
    if (cropQuad) {
      const tl: Point = { x: clamp01(cropQuad.topLeft.x) * width, y: clamp01(cropQuad.topLeft.y) * height };
      const tr: Point = { x: clamp01(cropQuad.topRight.x) * width, y: clamp01(cropQuad.topRight.y) * height };
      const br: Point = { x: clamp01(cropQuad.bottomRight.x) * width, y: clamp01(cropQuad.bottomRight.y) * height };
      const bl: Point = { x: clamp01(cropQuad.bottomLeft.x) * width, y: clamp01(cropQuad.bottomLeft.y) * height };

      const maxWidth = Math.max(euclideanDistance(tl, tr), euclideanDistance(bl, br));
      const maxHeight = Math.max(euclideanDistance(tl, bl), euclideanDistance(tr, br));
      const outW = Math.max(16, Math.min(2400, Math.round(maxWidth)));
      const outH = Math.max(16, Math.min(2400, Math.round(maxHeight)));

      const srcTri = scope.track(
        cv.matFromArray(4, 1, cv.CV_32FC2, [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y]),
      );
      const dstTri = scope.track(
        cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outW - 1, 0, outW - 1, outH - 1, 0, outH - 1]),
      );

      const transform = scope.track(cv.getPerspectiveTransform(srcTri, dstTri));
      const warped = scope.track(new cv.Mat());
      cv.warpPerspective(
        src,
        warped,
        transform,
        new cv.Size(outW, outH),
        cv.INTER_LINEAR,
        cv.BORDER_REPLICATE,
      );
      working = warped;
    }

    const rotated = applyRotation(cv, working, rotation, scope);
    const filtered = applyFilter(cv, rotated, filter, scope);
    const adjusted = applyBrightnessContrast(cv, filtered, brightness, contrast, scope);

    const outputCopy = new Uint8ClampedArray(adjusted.data);
    return {
      width: adjusted.cols,
      height: adjusted.rows,
      pixels: outputCopy.buffer,
    };
  } finally {
    scope.dispose();
  }
}

self.onmessage = async (event: MessageEvent<OpenCvWorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'INIT') {
      await ensureOpenCv(message.scriptUrl);
      const response: OpenCvWorkerResponse = {
        id: message.id,
        type: 'INIT_OK',
        supportsBlobPipeline: supportsOffscreenWorker(),
      };
      self.postMessage(response);
      return;
    }

    if (!cvInstance) {
      throw new Error('Mesin pemindai OpenCV belum diinisialisasi.');
    }

    if (message.type === 'DETECT_QUAD') {
      const { quad, detected } = detectQuad(
        cvInstance,
        message.width,
        message.height,
        message.pixels,
        Boolean(message.fastMode),
      );
      const response: OpenCvWorkerResponse = {
        id: message.id,
        type: 'DETECT_QUAD_OK',
        quad,
        detected,
      };
      self.postMessage(response);
      return;
    }

    if (message.type === 'DETECT_QUAD_BLOB') {
      const maxSide = message.fastMode ? 256 : 600;
      const decoded = await decodeBlobToRgbaInWorker(message.blob, maxSide);
      const { quad, detected } = detectQuad(
        cvInstance,
        decoded.width,
        decoded.height,
        decoded.pixels,
        Boolean(message.fastMode),
      );
      const response: OpenCvWorkerResponse = {
        id: message.id,
        type: 'DETECT_QUAD_OK',
        quad,
        detected,
      };
      self.postMessage(response);
      return;
    }

    if (message.type === 'WARP_AND_FILTER') {
      const result = warpAndFilter(
        cvInstance,
        message.width,
        message.height,
        message.pixels,
        message.cropQuad,
        message.rotation,
        message.filter,
        message.brightness ?? 0,
        message.contrast ?? 0,
      );
      const response: OpenCvWorkerResponse = {
        id: message.id,
        type: 'WARP_AND_FILTER_OK',
        width: result.width,
        height: result.height,
        pixels: result.pixels,
      };
      self.postMessage(response, [result.pixels]);
      return;
    }

    if (message.type === 'WARP_AND_FILTER_BLOB') {
      const decoded = await decodeBlobToRgbaInWorker(message.blob, message.maxSide);
      const result = warpAndFilter(
        cvInstance,
        decoded.width,
        decoded.height,
        decoded.pixels,
        message.cropQuad,
        message.rotation,
        message.filter,
        message.brightness ?? 0,
        message.contrast ?? 0,
      );
      const encoded = await encodeRgbaToBlobsInWorker(
        result.width,
        result.height,
        result.pixels,
        message.quality,
        Boolean(message.includeThumbnail),
        message.thumbnailMaxSide ?? 360,
      );
      const response: OpenCvWorkerResponse = {
        id: message.id,
        type: 'WARP_AND_FILTER_BLOB_OK',
        width: result.width,
        height: result.height,
        processedBlob: encoded.processedBlob,
        thumbnailBlob: encoded.thumbnailBlob,
      };
      self.postMessage(response);
    }
  } catch (error) {
    const response: OpenCvWorkerResponse = {
      id: message.id,
      type: 'ERROR',
      message: error instanceof Error ? error.message : 'Terjadi kesalahan pada mesin pemindai OpenCV.',
    };
    self.postMessage(response);
  }
};
