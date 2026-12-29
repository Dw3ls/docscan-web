import type { CropQuad, FilterMode, PageRotation } from '../types/scanner';
import type { OpenCvWorkerRequest, OpenCvWorkerResponse } from '../workers/opencvTypes';

export type OpenCvStatus = 'idle' | 'loading' | 'ready' | 'error';

type StatusListener = (status: OpenCvStatus) => void;

type PendingResolver = {
  resolve: (response: OpenCvWorkerResponse) => void;
  reject: (error: Error) => void;
  timeoutId: number;
};

const OPENCV_SCRIPT_PATH = '/opencv/opencv.js';
const WORKER_REQUEST_TIMEOUT_MS = 45_000;

let worker: Worker | null = null;
let initPromise: Promise<void> | null = null;
let nextRequestId = 1;
let queueChain: Promise<unknown> = Promise.resolve();
let currentStatus: OpenCvStatus = 'idle';
let workerSupportsBlobPipeline = false;

const pending = new Map<number, PendingResolver>();
const listeners = new Set<StatusListener>();

function setStatus(status: OpenCvStatus): void {
  if (currentStatus === status) return;
  currentStatus = status;
  for (const listener of listeners) {
    listener(status);
  }
}

export function getOpenCvStatus(): OpenCvStatus {
  return currentStatus;
}

export function subscribeOpenCvStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getOrCreateWorker(): Worker {
  if (worker) {
    return worker;
  }

  const instance = new Worker(new URL('../workers/opencv.worker.ts', import.meta.url), {
    type: 'module',
  });

  instance.onmessage = (event: MessageEvent<OpenCvWorkerResponse>) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (!entry) return;
    window.clearTimeout(entry.timeoutId);
    pending.delete(response.id);

    if (response.type === 'ERROR') {
      entry.reject(new Error(response.message));
      return;
    }
    entry.resolve(response);
  };

  instance.onerror = (event) => {
    const message = event.message || 'Web Worker OpenCV mengalami kegagalan.';
    setStatus('error');
    for (const [id, entry] of pending.entries()) {
      window.clearTimeout(entry.timeoutId);
      pending.delete(id);
      entry.reject(new Error(message));
    }
    worker?.terminate();
    worker = null;
    initPromise = null;
    workerSupportsBlobPipeline = false;
  };

  worker = instance;
  return instance;
}

function sendRequest(
  payload: OpenCvWorkerRequest,
  transfer: Transferable[] = [],
): Promise<OpenCvWorkerResponse> {
  return new Promise<OpenCvWorkerResponse>((resolve, reject) => {
    const activeWorker = getOrCreateWorker();
    const timeoutId = window.setTimeout(() => {
      if (!pending.has(payload.id)) return;
      pending.delete(payload.id);
      for (const [id, entry] of pending.entries()) {
        window.clearTimeout(entry.timeoutId);
        pending.delete(id);
        entry.reject(new Error('Mesin pemindai berhenti merespons dan telah direset.'));
      }
      worker?.terminate();
      worker = null;
      initPromise = null;
      workerSupportsBlobPipeline = false;
      setStatus('error');
      reject(
        new Error('Waktu pemrosesan mesin pemindai habis. Silakan coba kembali.'),
      );
    }, WORKER_REQUEST_TIMEOUT_MS);

    pending.set(payload.id, { resolve, reject, timeoutId });
    activeWorker.postMessage(payload, transfer);
  });
}

function enqueueSequential<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const runner = () => {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Proses dibatalkan.', 'AbortError'));
    }
    return task();
  };
  const next = queueChain.then(runner, runner);
  queueChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function ensureOpenCvReady(): Promise<void> {
  if (currentStatus === 'ready' && worker) {
    return Promise.resolve();
  }
  if (initPromise) {
    return initPromise;
  }

  setStatus('loading');
  const scriptUrl = new URL(OPENCV_SCRIPT_PATH, window.location.origin).toString();
  const id = nextRequestId++;

  initPromise = sendRequest({ id, type: 'INIT', scriptUrl })
    .then((response) => {
      if (response.type === 'INIT_OK') {
        workerSupportsBlobPipeline = response.supportsBlobPipeline;
      }
      setStatus('ready');
    })
    .catch((error) => {
      setStatus('error');
      initPromise = null;
      workerSupportsBlobPipeline = false;
      throw error;
    });

  return initPromise;
}

/**
 * Memanaskan worker OpenCV.js di belakang layar saat browser idle
 * sehingga klik pertama ke Crop, Filter Lanjutan, atau Live Camera instan.
 */
export function prewarmOpenCvInBackground(ignoreSaveData: boolean = false): void {
  if (typeof window === 'undefined' || currentStatus !== 'idle' || initPromise !== null) {
    return;
  }
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!ignoreSaveData && nav.connection?.saveData) {
    return;
  }

  const start = () => {
    if (currentStatus !== 'idle' || initPromise !== null) return;
    void ensureOpenCvReady().catch(() => undefined);
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(start, { timeout: 2500 });
  } else {
    window.setTimeout(start, 1200);
  }
}

async function decodeBlobToImageData(
  blob: Blob,
  maxSide?: number,
): Promise<{ width: number; height: number; pixels: ArrayBuffer }> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = maxSide && longest > maxSide ? maxSide / longest : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D untuk membaca piksel gambar.');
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
    canvas.width = 0;
    canvas.height = 0;
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi hasil pemindaian menjadi JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

async function encodePixelsToJpegBlobs(
  width: number,
  height: number,
  pixels: ArrayBuffer,
  quality: number,
  includeThumbnail: boolean = false,
  thumbnailMaxSide: number = 360,
): Promise<{ processedBlob: Blob; thumbnailBlob?: Blob }> {
  const canvas = document.createElement('canvas');
  const thumbCanvas = includeThumbnail ? document.createElement('canvas') : null;
  try {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D untuk menulis hasil pemindaian.');
    }
    const clamped = new Uint8ClampedArray(pixels);
    const imageData = new ImageData(clamped, width, height);
    ctx.putImageData(imageData, 0, 0);

    if (!thumbCanvas) {
      const processedBlob = await canvasToJpegBlob(canvas, quality);
      return { processedBlob };
    }

    const longest = Math.max(width, height);
    const scale = longest > thumbnailMaxSide ? thumbnailMaxSide / longest : 1;
    thumbCanvas.width = Math.max(1, Math.round(width * scale));
    thumbCanvas.height = Math.max(1, Math.round(height * scale));
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      const processedBlob = await canvasToJpegBlob(canvas, quality);
      return { processedBlob };
    }
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const [processedBlob, thumbnailBlob] = await Promise.all([
      canvasToJpegBlob(canvas, quality),
      canvasToJpegBlob(thumbCanvas, 0.7),
    ]);
    return { processedBlob, thumbnailBlob };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    if (thumbCanvas) {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }
  }
}

export async function detectQuadFromRgba(
  width: number,
  height: number,
  pixels: ArrayBuffer,
  fastMode: boolean = false,
): Promise<{ quad: CropQuad; detected: boolean }> {
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    const id = nextRequestId++;
    const response = await sendRequest(
      { id, type: 'DETECT_QUAD', width, height, pixels, fastMode },
      [pixels],
    );
    if (response.type !== 'DETECT_QUAD_OK') {
      throw new Error('Respons deteksi sudut dokumen tidak valid.');
    }
    return {
      quad: response.quad,
      detected: response.detected,
    };
  });
}

export async function detectDocumentQuad(
  sourceBlob: Blob,
): Promise<{ quad: CropQuad; detected: boolean }> {
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    const id = nextRequestId++;
    if (workerSupportsBlobPipeline) {
      const response = await sendRequest({
        id,
        type: 'DETECT_QUAD_BLOB',
        blob: sourceBlob,
        fastMode: false,
      });
      if (response.type !== 'DETECT_QUAD_OK') {
        throw new Error('Respons deteksi sudut dokumen tidak valid.');
      }
      return {
        quad: response.quad,
        detected: response.detected,
      };
    }

    const { width, height, pixels } = await decodeBlobToImageData(sourceBlob, 600);
    const response = await sendRequest(
      { id, type: 'DETECT_QUAD', width, height, pixels, fastMode: false },
      [pixels],
    );
    if (response.type !== 'DETECT_QUAD_OK') {
      throw new Error('Respons deteksi sudut dokumen tidak valid.');
    }
    return {
      quad: response.quad,
      detected: response.detected,
    };
  });
}

export interface WarpAndFilterOptions {
  cropQuad: CropQuad | null;
  rotation: PageRotation;
  filter: FilterMode;
  brightness?: number;
  contrast?: number;
  quality?: number;
  maxSide?: number;
  signal?: AbortSignal;
}

export async function warpAndFilterWithThumbnail(
  originalBlob: Blob,
  options: WarpAndFilterOptions,
): Promise<{ processedBlob: Blob; thumbnailBlob: Blob }> {
  const quality = options.quality ?? 0.88;
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    if (options.signal?.aborted) {
      throw new DOMException('Proses dibatalkan.', 'AbortError');
    }
    const id = nextRequestId++;
    if (workerSupportsBlobPipeline) {
      const response = await sendRequest({
        id,
        type: 'WARP_AND_FILTER_BLOB',
        blob: originalBlob,
        maxSide: options.maxSide,
        cropQuad: options.cropQuad,
        rotation: options.rotation,
        filter: options.filter,
        brightness: options.brightness ?? 0,
        contrast: options.contrast ?? 0,
        quality,
        includeThumbnail: true,
        thumbnailMaxSide: 360,
      });
      if (response.type !== 'WARP_AND_FILTER_BLOB_OK' || !response.thumbnailBlob) {
        throw new Error('Respons transformasi dokumen tidak valid.');
      }
      return {
        processedBlob: response.processedBlob,
        thumbnailBlob: response.thumbnailBlob,
      };
    }

    const { width, height, pixels } = await decodeBlobToImageData(originalBlob, options.maxSide);
    if (options.signal?.aborted) {
      throw new DOMException('Proses dibatalkan.', 'AbortError');
    }
    const response = await sendRequest(
      {
        id,
        type: 'WARP_AND_FILTER',
        width,
        height,
        pixels,
        cropQuad: options.cropQuad,
        rotation: options.rotation,
        filter: options.filter,
        brightness: options.brightness ?? 0,
        contrast: options.contrast ?? 0,
      },
      [pixels],
    );
    if (response.type !== 'WARP_AND_FILTER_OK') {
      throw new Error('Respons transformasi dokumen tidak valid.');
    }
    const encoded = await encodePixelsToJpegBlobs(
      response.width,
      response.height,
      response.pixels,
      quality,
      true,
      360,
    );
    return {
      processedBlob: encoded.processedBlob,
      thumbnailBlob: encoded.thumbnailBlob ?? encoded.processedBlob,
    };
  }, options.signal);
}

export async function warpAndFilterImage(
  originalBlob: Blob,
  options: WarpAndFilterOptions,
): Promise<Blob> {
  const quality = options.quality ?? 0.88;
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    if (options.signal?.aborted) {
      throw new DOMException('Proses dibatalkan.', 'AbortError');
    }
    const id = nextRequestId++;
    if (workerSupportsBlobPipeline) {
      const response = await sendRequest({
        id,
        type: 'WARP_AND_FILTER_BLOB',
        blob: originalBlob,
        maxSide: options.maxSide,
        cropQuad: options.cropQuad,
        rotation: options.rotation,
        filter: options.filter,
        brightness: options.brightness ?? 0,
        contrast: options.contrast ?? 0,
        quality,
        includeThumbnail: false,
      });
      if (response.type !== 'WARP_AND_FILTER_BLOB_OK') {
        throw new Error('Respons transformasi dokumen tidak valid.');
      }
      return response.processedBlob;
    }

    const { width, height, pixels } = await decodeBlobToImageData(originalBlob, options.maxSide);
    if (options.signal?.aborted) {
      throw new DOMException('Proses dibatalkan.', 'AbortError');
    }
    const response = await sendRequest(
      {
        id,
        type: 'WARP_AND_FILTER',
        width,
        height,
        pixels,
        cropQuad: options.cropQuad,
        rotation: options.rotation,
        filter: options.filter,
        brightness: options.brightness ?? 0,
        contrast: options.contrast ?? 0,
      },
      [pixels],
    );
    if (response.type !== 'WARP_AND_FILTER_OK') {
      throw new Error('Respons transformasi dokumen tidak valid.');
    }
    const encoded = await encodePixelsToJpegBlobs(
      response.width,
      response.height,
      response.pixels,
      quality,
      false,
    );
    return encoded.processedBlob;
  }, options.signal);
}
