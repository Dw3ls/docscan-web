import {
  Check,
  Contrast,
  Crop,
  Eye,
  FileText,
  Layers,
  Loader2,
  PenTool,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import {
  compositeSignaturesOnBlob,
  createThumbnailBlob,
  processPageNonDestructive,
} from '../services/imageProcessor';
import {
  detectDocumentQuad,
  getOpenCvStatus,
  subscribeOpenCvStatus,
  type OpenCvStatus,
} from '../services/opencvClient';
import {
  DEFAULT_INSET_QUAD,
  FULL_FRAME_QUAD,
  type CropQuad,
  type FilterMode,
  type PageRotation,
  type SignaturePlacement,
  type StoredPage,
} from '../types/scanner';
import { CropOverlay } from './CropOverlay';
import { FilterBar } from './FilterBar';
import { useSignatureTabPanel } from './SignatureTabPanel';

type EditorTab = 'crop' | 'filter' | 'signature';

const EDITOR_PREVIEW_MAX_SIDE = 960;
const EDITOR_PREVIEW_QUALITY = 0.82;

function areQuadsEqual(a: CropQuad | null, b: CropQuad | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const eps = 1e-4;
  return (
    Math.abs(a.topLeft.x - b.topLeft.x) < eps &&
    Math.abs(a.topLeft.y - b.topLeft.y) < eps &&
    Math.abs(a.topRight.x - b.topRight.x) < eps &&
    Math.abs(a.topRight.y - b.topRight.y) < eps &&
    Math.abs(a.bottomRight.x - b.bottomRight.x) < eps &&
    Math.abs(a.bottomRight.y - b.bottomRight.y) < eps &&
    Math.abs(a.bottomLeft.x - b.bottomLeft.x) < eps &&
    Math.abs(a.bottomLeft.y - b.bottomLeft.y) < eps
  );
}

function areSignaturesEqual(a: SignaturePlacement[], b: SignaturePlacement[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.signatureDataUrl !== y.signatureDataUrl ||
      Math.abs(x.x - y.x) > 1e-4 ||
      Math.abs(x.y - y.y) > 1e-4 ||
      Math.abs(x.width - y.width) > 1e-4
    ) {
      return false;
    }
  }
  return true;
}

interface PageEditorModalProps {
  page: StoredPage;
  pageNumber: number;
  totalPages: number;
  initialTab?: EditorTab;
  autoDetectOnMount?: boolean;
  onClose: () => void;
  onOpenOcr?: () => void;
  onSave: (edits: {
    cropQuad: CropQuad | null;
    rotation: PageRotation;
    filter: FilterMode;
    brightness: number;
    contrast: number;
    signatures: SignaturePlacement[];
    processedBlob: Blob | null;
  }) => Promise<boolean>;
  onApplyFilterToAll?: (
    filter: FilterMode,
    currentEdits: {
      cropQuad: CropQuad | null;
      rotation: PageRotation;
      brightness: number;
      contrast: number;
      signatures: SignaturePlacement[];
      processedBlob: Blob | null;
    },
    onProgress: (done: number, total: number) => void,
  ) => Promise<boolean>;
}

export function PageEditorModal({
  page,
  pageNumber,
  totalPages,
  initialTab = 'filter',
  autoDetectOnMount = false,
  onClose,
  onOpenOcr,
  onSave,
  onApplyFilterToAll,
}: PageEditorModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const renderCounterRef = useRef(0);
  const didAutoDetectRef = useRef(false);
  const isFullResPreviewRef = useRef(true);

  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [draftQuad, setDraftQuad] = useState<CropQuad>(page.cropQuad ?? DEFAULT_INSET_QUAD);
  const [hasCustomCrop, setHasCustomCrop] = useState<boolean>(page.cropQuad !== null);
  const [draftRotation, setDraftRotation] = useState<PageRotation>(page.rotation);
  const [draftFilter, setDraftFilter] = useState<FilterMode>(page.filter);
  const [draftBrightness, setDraftBrightness] = useState<number>(page.brightness ?? 0);
  const [draftContrast, setDraftContrast] = useState<number>(page.contrast ?? 0);
  const [draftSignatures, setDraftSignatures] = useState<SignaturePlacement[]>(
    page.signatures ?? [],
  );
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // Cache sumber pratinjau ukuran layar (maks 960 px) agar ganti filter/rotasi instan.
  const [previewSourceBlob, setPreviewSourceBlob] = useState<Blob | null>(null);

  // Blob dasar tanpa tanda tangan (untuk latar tab Tanda Tangan & pratinjau cepat).
  const [baseProcessedBlob, setBaseProcessedBlob] = useState<Blob | null>(page.processedBlob);
  const [finalPreviewBlob, setFinalPreviewBlob] = useState<Blob | null>(page.processedBlob);
  const [isRendering, setIsRendering] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isApplyingAll, setIsApplyingAll] = useState(false);
  const [applyAllProgress, setApplyAllProgress] = useState({ done: 0, total: totalPages });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openCvStatus, setOpenCvStatus] = useState<OpenCvStatus>(getOpenCvStatus());

  const previewUrl = useObjectUrl(finalPreviewBlob ?? page.originalBlob);
  const originalUrl = useObjectUrl(page.originalBlob);

  const signaturePanel = useSignatureTabPanel({
    basePreviewBlob: baseProcessedBlob ?? page.originalBlob,
    placements: draftSignatures,
    onChange: setDraftSignatures,
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return subscribeOpenCvStatus(setOpenCvStatus);
  }, []);

  // Buat cache resolusi layar sekali saat modal dibuka untuk mempercepat pratinjau filter ~4x.
  useEffect(() => {
    let cancelled = false;
    createThumbnailBlob(page.originalBlob, EDITOR_PREVIEW_MAX_SIDE, EDITOR_PREVIEW_QUALITY)
      .then((cached) => {
        if (!cancelled) {
          setPreviewSourceBlob(cached);
        }
      })
      .catch(() => {
        // Jika gagal membuat cache pratinjau, fallback memakai originalBlob dengan batas maxSide.
      });
    return () => {
      cancelled = true;
    };
  }, [page.originalBlob]);

  // Render pratinjau cepat (960 px) setiap kali parameter berubah; skip jika identik dengan data tersimpan.
  useEffect(() => {
    if (tab === 'crop') return;
    const activeQuad = hasCustomCrop ? draftQuad : null;
    const matchesSavedPage =
      areQuadsEqual(activeQuad, page.cropQuad) &&
      draftRotation === page.rotation &&
      draftFilter === page.filter &&
      draftBrightness === (page.brightness ?? 0) &&
      draftContrast === (page.contrast ?? 0) &&
      areSignaturesEqual(draftSignatures, page.signatures ?? []);

    if (matchesSavedPage) {
      setBaseProcessedBlob(page.processedBlob);
      setFinalPreviewBlob(page.processedBlob);
      isFullResPreviewRef.current = true;
      setIsRendering(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const reqId = ++renderCounterRef.current;
    isFullResPreviewRef.current = false;

    const sourceForPreview = previewSourceBlob ?? page.originalBlob;

    if (
      !activeQuad &&
      draftRotation === 0 &&
      draftFilter === 'original' &&
      draftBrightness === 0 &&
      draftContrast === 0
    ) {
      setBaseProcessedBlob(null);
      if (draftSignatures.length === 0) {
        setFinalPreviewBlob(null);
        isFullResPreviewRef.current = true;
        setIsRendering(false);
        return;
      }
      setIsRendering(true);
      compositeSignaturesOnBlob(sourceForPreview, draftSignatures, EDITOR_PREVIEW_QUALITY)
        .then((blob) => {
          if (!cancelled && reqId === renderCounterRef.current) {
            setFinalPreviewBlob(blob);
          }
        })
        .catch((error) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          if (!cancelled && reqId === renderCounterRef.current) {
            setErrorMessage(
              error instanceof Error ? error.message : 'Gagal menampilkan tanda tangan.',
            );
          }
        })
        .finally(() => {
          if (!cancelled && reqId === renderCounterRef.current) {
            setIsRendering(false);
          }
        });
      return () => {
        cancelled = true;
        controller.abort();
      };
    }

    setIsRendering(true);
    setErrorMessage(null);

    processPageNonDestructive(sourceForPreview, {
      cropQuad: activeQuad,
      rotation: draftRotation,
      filter: draftFilter,
      brightness: draftBrightness,
      contrast: draftContrast,
      maxSide: EDITOR_PREVIEW_MAX_SIDE,
      quality: EDITOR_PREVIEW_QUALITY,
      signal: controller.signal,
    })
      .then(async (baseBlob) => {
        if (cancelled || reqId !== renderCounterRef.current) return;
        setBaseProcessedBlob(baseBlob);
        if (tab === 'signature' || draftSignatures.length === 0) {
          setFinalPreviewBlob(baseBlob);
        } else {
          const composited = await compositeSignaturesOnBlob(
            baseBlob,
            draftSignatures,
            EDITOR_PREVIEW_QUALITY,
          );
          if (!cancelled && reqId === renderCounterRef.current) {
            setFinalPreviewBlob(composited);
          }
        }
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (!cancelled && reqId === renderCounterRef.current) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Gagal memproses tampilan halaman.',
          );
        }
      })
      .finally(() => {
        if (!cancelled && reqId === renderCounterRef.current) {
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    draftBrightness,
    draftContrast,
    draftFilter,
    draftQuad,
    draftRotation,
    draftSignatures,
    hasCustomCrop,
    page.brightness,
    page.contrast,
    page.cropQuad,
    page.filter,
    page.originalBlob,
    page.processedBlob,
    page.rotation,
    page.signatures,
    previewSourceBlob,
    tab,
  ]);

  const handleAutoDetect = useCallback(async () => {
    setIsDetecting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await detectDocumentQuad(page.originalBlob);
      setDraftQuad(result.quad);
      setHasCustomCrop(true);
      setStatusMessage(
        result.detected
          ? '4 sudut kertas berhasil terdeteksi. Geser titik bila perlu.'
          : 'Tepi kertas belum jelas. Menampilkan bingkai bantu 8%, silakan sesuaikan manual.',
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal mendeteksi sudut dokumen.',
      );
    } finally {
      setIsDetecting(false);
    }
  }, [page.originalBlob]);

  useEffect(() => {
    if (autoDetectOnMount && !didAutoDetectRef.current && page.cropQuad === null) {
      didAutoDetectRef.current = true;
      void handleAutoDetect();
    }
  }, [autoDetectOnMount, handleAutoDetect, page.cropQuad]);

  const handleApplyAll = async () => {
    if (!onApplyFilterToAll) return;
    setIsApplyingAll(true);
    setApplyAllProgress({ done: 0, total: totalPages });
    setErrorMessage(null);
    try {
      const activeQuad = hasCustomCrop ? draftQuad : null;
      const ok = await onApplyFilterToAll(
        draftFilter,
        {
          cropQuad: activeQuad,
          rotation: draftRotation,
          brightness: draftBrightness,
          contrast: draftContrast,
          signatures: draftSignatures,
          processedBlob: null,
        },
        (done, total) => setApplyAllProgress({ done, total }),
      );
      if (ok) {
        dialogRef.current?.close();
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menerapkan filter ke semua halaman.',
      );
    } finally {
      setIsApplyingAll(false);
    }
  };

  const handleResetFull = () => {
    setDraftQuad(FULL_FRAME_QUAD);
    setHasCustomCrop(false);
    setStatusMessage('Area crop dikembalikan ke gambar penuh.');
    setErrorMessage(null);
  };

  const handleRotate = (delta: 90 | 270) => {
    setDraftRotation((prev) => ((prev + delta) % 360) as PageRotation);
  };

  const handleSave = useCallback(async () => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const activeQuad = hasCustomCrop ? draftQuad : null;
      const matchesSavedPage =
        areQuadsEqual(activeQuad, page.cropQuad) &&
        draftRotation === page.rotation &&
        draftFilter === page.filter &&
        draftBrightness === (page.brightness ?? 0) &&
        draftContrast === (page.contrast ?? 0) &&
        areSignaturesEqual(draftSignatures, page.signatures ?? []);

      if (matchesSavedPage) {
        dialogRef.current?.close();
        return;
      }

      const needsProcessing =
        activeQuad !== null ||
        draftRotation !== 0 ||
        draftFilter !== 'original' ||
        draftBrightness !== 0 ||
        draftContrast !== 0 ||
        draftSignatures.length > 0;

      // Jika pratinjau masih resolusi layar (960 px), biarkan store merender resolusi penuh 2000 px sekaligus thumbnail.
      const reusableBlob =
        needsProcessing && isFullResPreviewRef.current && !isRendering ? finalPreviewBlob : null;

      const ok = await onSave({
        cropQuad: activeQuad,
        rotation: draftRotation,
        filter: draftFilter,
        brightness: draftBrightness,
        contrast: draftContrast,
        signatures: draftSignatures,
        processedBlob: reusableBlob,
      });
      if (ok) {
        dialogRef.current?.close();
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menyimpan hasil penyuntingan.',
      );
    } finally {
      setIsSaving(false);
    }
  }, [
    draftBrightness,
    draftContrast,
    draftFilter,
    draftQuad,
    draftRotation,
    draftSignatures,
    finalPreviewBlob,
    hasCustomCrop,
    isRendering,
    onSave,
    page.brightness,
    page.contrast,
    page.cropQuad,
    page.filter,
    page.rotation,
    page.signatures,
  ]);

  // Pintasan keyboard desktop: Ctrl+S untuk simpan, R / Shift+R untuk putar.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isFormField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!isSaving && !isDetecting && !isApplyingAll) {
          void handleSave();
        }
        return;
      }

      if (isFormField || tab !== 'filter' || isSaving || isApplyingAll) return;
      if (event.key === 'r') {
        handleRotate(90);
      } else if (event.key === 'R') {
        handleRotate(270);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, isApplyingAll, isDetecting, isSaving, tab]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="editor-modal-title"
      onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-slate-950 p-0 text-white open:flex"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2 sm:px-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isSaving}
            aria-label="Tutup editor tanpa menyimpan"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <h1 id="editor-modal-title" className="truncate font-mono text-sm font-semibold tabular-nums sm:text-base">
            Hal. {String(pageNumber).padStart(2, '0')}
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="Mode editor halaman"
          className="order-3 flex w-full justify-center rounded-lg bg-slate-800 p-0.5 sm:order-2 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'crop'}
            onClick={() => setTab('crop')}
            className={[
              'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition sm:flex-initial sm:text-sm',
              tab === 'crop' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white',
            ].join(' ')}
          >
            <Crop className="h-4 w-4" aria-hidden="true" />
            Crop
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'filter'}
            onClick={() => setTab('filter')}
            className={[
              'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition sm:flex-initial sm:text-sm',
              tab === 'filter' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white',
            ].join(' ')}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signature'}
            onClick={() => setTab('signature')}
            className={[
              'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition sm:flex-initial sm:text-sm',
              tab === 'signature'
                ? 'bg-teal-600 text-white'
                : 'text-slate-300 hover:text-white',
            ].join(' ')}
          >
            <PenTool className="h-4 w-4" aria-hidden="true" />
            TTD
          </button>
        </div>

        <div className="order-2 flex items-center gap-1.5 sm:order-3">
          {onOpenOcr && (
            <button
              type="button"
              onClick={onOpenOcr}
              disabled={isSaving}
              aria-label="Ekstrak teks OCR halaman ini"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 sm:text-sm"
            >
              <FileText className="h-4 w-4 text-teal-400" aria-hidden="true" />
              <span className="hidden sm:inline">OCR</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isDetecting || isApplyingAll}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-sm font-semibold text-white transition hover:bg-teal-500 active:bg-teal-700 disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Simpan</span>
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-slate-950">
        {errorMessage && (
          <div
            role="alert"
            className="mx-3 mt-3 max-w-xl rounded-lg border border-red-400 bg-red-950/90 px-3.5 py-2 text-xs font-medium text-red-100"
          >
            {errorMessage}
          </div>
        )}

        {statusMessage && !errorMessage && tab === 'crop' && (
          <div
            role="status"
            aria-live="polite"
            className="mx-3 mt-3 max-w-xl rounded-lg border border-teal-500/60 bg-teal-950/80 px-3.5 py-2 text-xs font-medium text-teal-100"
          >
            {statusMessage}
          </div>
        )}

        {tab === 'crop' ? (
          <CropOverlay
            originalBlob={page.originalBlob}
            quad={draftQuad}
            disabled={isDetecting || isSaving}
            onChange={(nextQuad) => {
              setDraftQuad(nextQuad);
              setHasCustomCrop(true);
              setStatusMessage(null);
            }}
          />
        ) : tab === 'signature' ? (
          signaturePanel.preview
        ) : (
          <div className="relative h-full w-full overflow-auto">
            <div className="pointer-events-auto sticky top-2 right-2 z-10 flex justify-end gap-1.5 px-3 pt-2">
              <button
                type="button"
                aria-label="Tahan untuk membandingkan dengan foto asli"
                onPointerDown={() => setIsComparingOriginal(true)}
                onPointerUp={() => setIsComparingOriginal(false)}
                onPointerLeave={() => setIsComparingOriginal(false)}
                onPointerCancel={() => setIsComparingOriginal(false)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-3 text-xs font-semibold text-white shadow hover:bg-slate-800"
              >
                <Eye className="h-4 w-4 text-teal-400" aria-hidden="true" />
                <span>{isComparingOriginal ? 'Foto Asli' : 'Bandingkan'}</span>
              </button>
              <button
                type="button"
                aria-pressed={isZoomed}
                aria-label={isZoomed ? 'Perkecil tampilan' : 'Perbesar tampilan 2x'}
                onClick={() => setIsZoomed((prev) => !prev)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-white shadow hover:bg-slate-800"
              >
                {isZoomed ? (
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div
              className={
                isZoomed
                  ? 'flex min-h-full min-w-full items-start justify-center p-3'
                  : 'flex min-h-[calc(100%-3.5rem)] w-full items-center justify-center p-3 sm:p-5'
              }
            >
              {(isComparingOriginal ? originalUrl : previewUrl) ? (
                <img
                  src={(isComparingOriginal ? originalUrl : previewUrl) ?? ''}
                  alt={`Pratinjau filter halaman ${pageNumber}`}
                  className={
                    isZoomed
                      ? 'w-[180%] max-w-none rounded-sm object-contain shadow-lg sm:w-[150%]'
                      : 'max-h-[52vh] max-w-full rounded-sm object-contain shadow-lg sm:max-h-[60vh]'
                  }
                />
              ) : (
                <div className="h-64 w-48 animate-pulse rounded bg-slate-800" />
              )}
            </div>

            {isRendering && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/60"
              >
                <Loader2 className="h-8 w-8 animate-spin text-teal-400" aria-hidden="true" />
                <span className="text-sm font-medium text-white">
                  {openCvStatus === 'loading'
                    ? 'Menyiapkan mesin pemindai...'
                    : 'Menerapkan filter...'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-line bg-surface px-3 pt-3 text-ink pb-safe sm:px-5">
        <div className="mx-auto max-w-4xl space-y-2.5">
          {tab === 'crop' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleAutoDetect()}
                  disabled={isDetecting || isSaving}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60"
                >
                  {isDetecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isDetecting && openCvStatus === 'loading'
                    ? 'Menyiapkan mesin...'
                    : 'Deteksi Otomatis'}
                </button>

                <button
                  type="button"
                  onClick={handleResetFull}
                  disabled={isDetecting || isSaving}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition hover:bg-mat disabled:opacity-60"
                >
                  Reset Penuh
                </button>
              </div>

              <button
                type="button"
                onClick={() => setTab('filter')}
                disabled={isDetecting || isSaving}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-accent bg-accent-soft px-4 text-sm font-semibold text-accent-ink hover:opacity-90"
              >
                Lihat Hasil Warp
              </button>
            </div>
          ) : tab === 'signature' ? (
            signaturePanel.controls
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-ink-muted">
                    Preset Filter
                  </span>
                  {totalPages > 1 && onApplyFilterToAll && (
                    <button
                      type="button"
                      onClick={() => void handleApplyAll()}
                      disabled={isRendering || isSaving || isApplyingAll}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-mat disabled:opacity-50"
                    >
                      {isApplyingAll ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          Menerapkan {applyAllProgress.done}/{applyAllProgress.total}...
                        </>
                      ) : (
                        <>
                          <Layers className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                          Terapkan ke Semua ({totalPages} Hal.)
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRotate(270)}
                    disabled={isSaving || isApplyingAll}
                    aria-label="Putar 90 derajat ke kiri"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink transition hover:bg-mat disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotate(90)}
                    disabled={isSaving || isApplyingAll}
                    aria-label="Putar 90 derajat ke kanan"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink transition hover:bg-mat disabled:opacity-50"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-mat px-3 py-2">
                <div className="grid min-w-[14rem] flex-1 grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    <span className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1">
                        <Sun className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                        Kecerahan
                      </span>
                      <span className="font-mono tabular-nums text-ink-muted">
                        {draftBrightness > 0 ? `+${draftBrightness}` : draftBrightness}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={draftBrightness}
                      disabled={isSaving || isApplyingAll}
                      onChange={(e) => setDraftBrightness(Number(e.target.value))}
                      className="accent-accent"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                    <span className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1">
                        <Contrast className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                        Kontras
                      </span>
                      <span className="font-mono tabular-nums text-ink-muted">
                        {draftContrast > 0 ? `+${draftContrast}` : draftContrast}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={draftContrast}
                      disabled={isSaving || isApplyingAll}
                      onChange={(e) => setDraftContrast(Number(e.target.value))}
                      className="accent-accent"
                    />
                  </label>
                </div>

                {(draftBrightness !== 0 || draftContrast !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftBrightness(0);
                      setDraftContrast(0);
                    }}
                    className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-desk"
                  >
                    Reset
                  </button>
                )}
              </div>

              <FilterBar
                activeFilter={draftFilter}
                onSelectFilter={setDraftFilter}
                isProcessing={isSaving || isApplyingAll}
                openCvStatus={openCvStatus}
              />
            </>
          )}
        </div>
      </footer>
    </dialog>
  );
}
