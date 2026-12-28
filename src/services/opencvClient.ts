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
      setStatus('error');
      reject(
        new Error('Waktu pemrosesan mesin pemindai habis. Silakan coba kembali.'),
      );
    }, WORKER_REQUEST_TIMEOUT_MS);

    pending.set(payload.id, { resolve, reject, timeoutId });
    activeWorker.postMessage(payload, transfer);
  });
}

function enqueueSequential<T>(task: () => Promise<T>): Promise<T> {
  const next = queueChain.then(task, task);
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
    .then(() => {
      setStatus('ready');
    })
    .catch((error) => {
      setStatus('error');
      initPromise = null;
      throw error;
    });

  return initPromise;
}

async function decodeBlobToImageData(
  blob: Blob,
): Promise<{ width: number; height: number; pixels: ArrayBuffer }> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Gagal membuat konteks kanvas 2D untuk membaca piksel gambar.');
    }
    ctx.drawImage(bitmap, 0, 0);
    const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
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

async function encodePixelsToJpegBlob(
  width: number,
  height: number,
  pixels: ArrayBuffer,
  quality: number,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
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
    return await canvasToJpegBlob(canvas, quality);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function detectQuadFromRgba(
  width: number,
  height: number,
  pixels: ArrayBuffer,
): Promise<{ quad: CropQuad; detected: boolean }> {
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    const id = nextRequestId++;
    const response = await sendRequest(
      { id, type: 'DETECT_QUAD', width, height, pixels },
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
    const { width, height, pixels } = await decodeBlobToImageData(sourceBlob);
    const id = nextRequestId++;
    const response = await sendRequest(
      { id, type: 'DETECT_QUAD', width, height, pixels },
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
  quality?: number;
}

export async function warpAndFilterImage(
  originalBlob: Blob,
  options: WarpAndFilterOptions,
): Promise<Blob> {
  const quality = options.quality ?? 0.9;
  return enqueueSequential(async () => {
    await ensureOpenCvReady();
    const { width, height, pixels } = await decodeBlobToImageData(originalBlob);
    const id = nextRequestId++;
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
      },
      [pixels],
    );
    if (response.type !== 'WARP_AND_FILTER_OK') {
      throw new Error('Respons transformasi dokumen tidak valid.');
    }
    return encodePixelsToJpegBlob(response.width, response.height, response.pixels, quality);
  });
}
