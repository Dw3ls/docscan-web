import {
  Camera,
  Check,
  Flashlight,
  FlashlightOff,
  Loader2,
  RefreshCw,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import {
  detectQuadFromRgba,
  ensureOpenCvReady,
  getOpenCvStatus,
  subscribeOpenCvStatus,
  type OpenCvStatus,
} from '../services/opencvClient';
import type { CropQuad, Point } from '../types/scanner';

export interface CapturedCameraItem {
  id: string;
  blob: Blob;
  detectedQuad: CropQuad | null;
}

interface LiveCameraModalProps {
  onClose: () => void;
  onFinish: (items: Array<{ blob: Blob; detectedQuad: CropQuad | null }>) => void;
  onFallbackNativeCamera: () => void;
}

const MAX_CAPTURE_SIDE = 2000;
const DETECT_MAX_SIDE = 256;
const DETECT_INTERVAL_MS = 240;
const STEADY_THRESHOLD = 0.025;
const STEADY_TICKS_REQUIRED = 5;
const EMA_ALPHA = 0.45;

function smoothQuad(prev: CropQuad, next: CropQuad): CropQuad {
  const blend = (a: Point, b: Point): Point => ({
    x: a.x * (1 - EMA_ALPHA) + b.x * EMA_ALPHA,
    y: a.y * (1 - EMA_ALPHA) + b.y * EMA_ALPHA,
  });
  return {
    topLeft: blend(prev.topLeft, next.topLeft),
    topRight: blend(prev.topRight, next.topRight),
    bottomRight: blend(prev.bottomRight, next.bottomRight),
    bottomLeft: blend(prev.bottomLeft, next.bottomLeft),
  };
}

function maxCornerMovement(a: CropQuad, b: CropQuad): number {
  return Math.max(
    Math.hypot(a.topLeft.x - b.topLeft.x, a.topLeft.y - b.topLeft.y),
    Math.hypot(a.topRight.x - b.topRight.x, a.topRight.y - b.topRight.y),
    Math.hypot(a.bottomRight.x - b.bottomRight.x, a.bottomRight.y - b.bottomRight.y),
    Math.hypot(a.bottomLeft.x - b.bottomLeft.x, a.bottomLeft.y - b.bottomLeft.y),
  );
}

function LastCaptureThumb({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob);
  if (!url) return null;
  return (
    <img
      src={url}
      alt="Hasil tangkapan terakhir"
      width={48}
      height={48}
      className="h-12 w-12 rounded-lg border border-white/60 object-cover"
    />
  );
}

export function LiveCameraModal({
  onClose,
  onFinish,
  onFallbackNativeCamera,
}: LiveCameraModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastQuadRef = useRef<CropQuad | null>(null);
  const isDetectingRef = useRef(false);
  const steadyTicksRef = useRef(0);
  const autoShutterCooldownRef = useRef(false);
  const mountedRef = useRef(true);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [autoShutter, setAutoShutter] = useState(false);
  const [openCvStatus, setOpenCvStatus] = useState<OpenCvStatus>(getOpenCvStatus());

  const [detectedQuad, setDetectedQuad] = useState<CropQuad | null>(null);
  const [steadyProgress, setSteadyProgress] = useState(0);
  const [videoRect, setVideoRect] = useState({ width: 0, height: 0, left: 0, top: 0 });
  const [capturedItems, setCapturedItems] = useState<CapturedCameraItem[]>([]);
  const [flashActive, setFlashActive] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setIsStreamReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const unsub = subscribeOpenCvStatus(setOpenCvStatus);
    void ensureOpenCvReady().catch(() => undefined);

    return () => {
      mountedRef.current = false;
      unsub();
      stopStream();
      if (detectCanvasRef.current) {
        detectCanvasRef.current.width = 0;
        detectCanvasRef.current.height = 0;
        detectCanvasRef.current = null;
      }
    };
  }, [stopStream]);

  // Buka kamera live sesuai facingMode aktif.
  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      stopStream();
      setStreamError(null);
      setDetectedQuad(null);
      lastQuadRef.current = null;

      if (!navigator.mediaDevices?.getUserMedia) {
        setStreamError(
          'Browser atau koneksi ini tidak mendukung akses kamera langsung (memerlukan HTTPS).',
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled || !mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setIsStreamReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            setStreamError(
              'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser atau gunakan Kamera Bawaan HP.',
            );
          } else {
            setStreamError(
              'Kamera langsung tidak dapat dibuka. Gunakan Kamera Bawaan HP sebagai alternatif.',
            );
          }
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
    };
  }, [facingMode, stopStream]);

  // Hitung kotak video asli yang tampil di layar (memperhitungkan rasio aspek object-contain).
  useEffect(() => {
    const updateVideoBox = () => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;
      const box = video.getBoundingClientRect();
      const videoRatio = video.videoWidth / video.videoHeight;
      const boxRatio = box.width / box.height;

      let width = box.width;
      let height = box.height;
      let left = 0;
      let top = 0;

      if (videoRatio > boxRatio) {
        height = box.width / videoRatio;
        top = (box.height - height) / 2;
      } else {
        width = box.height * videoRatio;
        left = (box.width - width) / 2;
      }

      setVideoRect({ width, height, left, top });
    };

    const observer = new ResizeObserver(updateVideoBox);
    if (videoRef.current) {
      observer.observe(videoRef.current);
    }
    const timer = window.setInterval(updateVideoBox, 500);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [isStreamReady]);

  const captureFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight || isCapturing) return;

    setIsCapturing(true);
    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 160);

    const canvas = document.createElement('canvas');
    try {
      const longest = Math.max(video.videoWidth, video.videoHeight);
      const scale = longest > MAX_CAPTURE_SIDE ? MAX_CAPTURE_SIDE / longest : 1;
      const targetW = Math.max(1, Math.round(video.videoWidth * scale));
      const targetH = Math.max(1, Math.round(video.videoHeight * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, targetW, targetH);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92),
      );
      if (!blob) return;

      const snapshotQuad = lastQuadRef.current;
      setCapturedItems((prev) => [
        ...prev,
        {
          id: `${Date.now()}_${prev.length}`,
          blob,
          detectedQuad: snapshotQuad,
        },
      ]);
      steadyTicksRef.current = 0;
      setSteadyProgress(0);
      autoShutterCooldownRef.current = true;
      window.setTimeout(() => {
        autoShutterCooldownRef.current = false;
      }, 2200);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      setIsCapturing(false);
    }
  }, [isCapturing]);

  // Loop deteksi tepi kertas real-time via OpenCV Worker.
  useEffect(() => {
    if (!isStreamReady || streamError) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (
        !video ||
        !video.videoWidth ||
        !video.videoHeight ||
        isDetectingRef.current ||
        getOpenCvStatus() !== 'ready'
      ) {
        return;
      }

      if (!detectCanvasRef.current) {
        detectCanvasRef.current = document.createElement('canvas');
      }
      const canvas = detectCanvasRef.current;
      const longest = Math.max(video.videoWidth, video.videoHeight);
      const scale = longest > DETECT_MAX_SIDE ? DETECT_MAX_SIDE / longest : 1;
      const workW = Math.max(32, Math.round(video.videoWidth * scale));
      const workH = Math.max(32, Math.round(video.videoHeight * scale));
      canvas.width = workW;
      canvas.height = workH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, workW, workH);
      const imageData = ctx.getImageData(0, 0, workW, workH);
      const buffer = imageData.data.buffer;

      isDetectingRef.current = true;
      detectQuadFromRgba(workW, workH, buffer, true)
        .then((result) => {
          if (!mountedRef.current) return;
          if (!result.detected) {
            lastQuadRef.current = null;
            setDetectedQuad(null);
            steadyTicksRef.current = 0;
            setSteadyProgress(0);
            return;
          }

          const prev = lastQuadRef.current;
          const smoothed = prev ? smoothQuad(prev, result.quad) : result.quad;
          lastQuadRef.current = smoothed;
          setDetectedQuad(smoothed);

          if (autoShutter && !autoShutterCooldownRef.current) {
            if (prev && maxCornerMovement(prev, result.quad) < STEADY_THRESHOLD) {
              steadyTicksRef.current += 1;
              setSteadyProgress(Math.min(1, steadyTicksRef.current / STEADY_TICKS_REQUIRED));
              if (steadyTicksRef.current >= STEADY_TICKS_REQUIRED) {
                void captureFrame();
              }
            } else {
              steadyTicksRef.current = 0;
              setSteadyProgress(0);
            }
          } else {
            steadyTicksRef.current = 0;
            setSteadyProgress(0);
          }
        })
        .catch(() => {
          // Abaikan error frame tunggal agar loop deteksi tetap lancar.
        })
        .finally(() => {
          isDetectingRef.current = false;
        });
    }, DETECT_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [autoShutter, captureFrame, isStreamReady, streamError]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Abaikan jika browser menolak kontrol torch.
    }
  };

  const polygonPoints = useMemo(() => {
    if (!detectedQuad || videoRect.width <= 0 || videoRect.height <= 0) return '';
    return [
      detectedQuad.topLeft,
      detectedQuad.topRight,
      detectedQuad.bottomRight,
      detectedQuad.bottomLeft,
    ]
      .map((p) => `${(p.x * videoRect.width).toFixed(1)},${(p.y * videoRect.height).toFixed(1)}`)
      .join(' ');
  }, [detectedQuad, videoRect.height, videoRect.width]);

  const handleFinish = () => {
    const payload = capturedItems.map((item) => ({
      blob: item.blob,
      detectedQuad: item.detectedQuad,
    }));
    stopStream();
    dialogRef.current?.close();
    onFinish(payload);
  };

  const lastItem = capturedItems[capturedItems.length - 1] ?? null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Kamera pemindai dokumen langsung"
      onClose={() => {
        stopStream();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-slate-950 p-0 text-white open:flex"
    >
      {/* Bar atas */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-2 bg-slate-950/90 px-3 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup kamera"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800/90 text-white hover:bg-slate-700"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoShutter((prev) => !prev)}
            aria-pressed={autoShutter}
            className={[
              'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition',
              autoShutter
                ? 'border-teal-400 bg-teal-600 text-white'
                : 'border-slate-600 bg-slate-800/90 text-slate-200 hover:bg-slate-700',
            ].join(' ')}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            Auto {autoShutter ? 'ON' : 'OFF'}
          </button>

          {torchSupported && (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              aria-label={torchOn ? 'Matikan lampu kilat' : 'Nyalakan lampu kilat'}
              aria-pressed={torchOn}
              className={[
                'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border transition',
                torchOn
                  ? 'border-amber-300 bg-amber-500 text-slate-950'
                  : 'border-slate-600 bg-slate-800/90 text-white hover:bg-slate-700',
              ].join(' ')}
            >
              {torchOn ? (
                <Flashlight className="h-5 w-5" aria-hidden="true" />
              ) : (
                <FlashlightOff className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
            aria-label="Ganti kamera depan atau belakang"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800/90 text-white hover:bg-slate-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Area viewfinder */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        {streamError ? (
          <div className="mx-6 max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
            <Camera className="mx-auto h-10 w-10 text-teal-400" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-slate-200">{streamError}</p>
            <button
              type="button"
              onClick={() => {
                stopStream();
                dialogRef.current?.close();
                onFallbackNativeCamera();
              }}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-500"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
              Gunakan Kamera Bawaan HP
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-contain"
            />

            {detectedQuad && videoRect.width > 0 && videoRect.height > 0 && (
              <svg
                style={{
                  left: videoRect.left,
                  top: videoRect.top,
                  width: videoRect.width,
                  height: videoRect.height,
                }}
                viewBox={`0 0 ${videoRect.width} ${videoRect.height}`}
                className="pointer-events-none absolute"
                aria-hidden="true"
              >
                <polygon
                  points={polygonPoints}
                  fill="rgba(20, 184, 166, 0.2)"
                  stroke="#2dd4bf"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {[
                  detectedQuad.topLeft,
                  detectedQuad.topRight,
                  detectedQuad.bottomRight,
                  detectedQuad.bottomLeft,
                ].map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x * videoRect.width}
                    cy={pt.y * videoRect.height}
                    r="6"
                    fill="#ffffff"
                    stroke="#0f766e"
                    strokeWidth="2.5"
                  />
                ))}
              </svg>
            )}

            {flashActive && (
              <div className="pointer-events-none absolute inset-0 bg-white/80" aria-hidden="true" />
            )}

            {/* Status indikator di atas shutter */}
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2">
              <div className="inline-flex items-center gap-2 rounded-full bg-slate-950/80 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
                {openCvStatus === 'loading' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" aria-hidden="true" />
                    <span>Menyiapkan deteksi tepi...</span>
                  </>
                ) : detectedQuad ? (
                  <span className="text-teal-300">
                    {autoShutter && steadyProgress > 0
                      ? `Tahan stabil... ${Math.round(steadyProgress * 100)}%`
                      : 'Dokumen terdeteksi, siap potret'}
                  </span>
                ) : (
                  <span className="text-slate-200">Arahkan kamera ke dokumen datar</span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Kontrol shutter & antrean multi-halaman */}
      {!streamError && (
        <footer className="z-20 flex shrink-0 items-center justify-between gap-3 bg-slate-950 px-5 pt-4 pb-safe">
          <div className="flex min-w-24 items-center gap-2">
            {lastItem ? (
              <>
                <LastCaptureThumb blob={lastItem.blob} />
                <button
                  type="button"
                  onClick={() => setCapturedItems((prev) => prev.slice(0, -1))}
                  aria-label="Hapus tangkapan terakhir"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-slate-800 text-red-400 hover:bg-slate-700"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-400">0 hal.</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void captureFrame()}
            disabled={!isStreamReady || isCapturing}
            aria-label="Ambil foto halaman"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 border-white bg-teal-600 transition hover:bg-teal-500 active:scale-95 disabled:opacity-50"
          >
            <span className="h-12 w-12 rounded-full border-2 border-white/60" />
          </button>

          <div className="flex min-w-24 justify-end">
            <button
              type="button"
              onClick={handleFinish}
              disabled={capturedItems.length === 0}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:bg-slate-800 disabled:text-slate-500"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              Selesai ({capturedItems.length})
            </button>
          </div>
        </footer>
      )}
    </dialog>
  );
}
