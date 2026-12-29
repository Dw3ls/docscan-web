import { AlertCircle, Loader2, Undo2, Upload, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BottomActionBar } from './components/BottomActionBar';
import { DocumentLibraryView } from './components/DocumentLibraryView';
import { EmptyState } from './components/EmptyState';
import { Header } from './components/Header';
import { ImageSourcePickerModal } from './components/ImageSourcePickerModal';
import { OfflineBanner } from './components/OfflineBanner';
import { PageGrid } from './components/PageGrid';
import { useDocumentLibrary } from './hooks/useDocumentLibrary';
import { useDocumentStore } from './hooks/useDocumentStore';
import { usePwaStatus } from './hooks/usePwaStatus';
import { useTheme } from './hooks/useTheme';
import { prewarmOpenCvInBackground } from './services/opencvClient';
import { consumeSharedInboxFiles } from './services/shareTargetService';
import type { CropQuad } from './types/scanner';

// Code-splitting modal berat agar muatan awal tetap ringan di jaringan seluler.
const PageEditorModal = lazy(() =>
  import('./components/PageEditorModal').then((m) => ({ default: m.PageEditorModal })),
);
const ExportPdfModal = lazy(() =>
  import('./components/ExportPdfModal').then((m) => ({ default: m.ExportPdfModal })),
);
const LiveCameraModal = lazy(() =>
  import('./components/LiveCameraModal').then((m) => ({ default: m.LiveCameraModal })),
);
const OcrModal = lazy(() =>
  import('./components/OcrModal').then((m) => ({ default: m.OcrModal })),
);

function ModalLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60"
    >
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-ink shadow-lg">
        <Loader2 className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
        <span>Memuat...</span>
      </div>
    </div>
  );
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const library = useDocumentLibrary();
  const store = useDocumentStore({
    onSummaryUpdated: library.syncSummary,
  });
  const pwa = usePwaStatus();

  const [editorLaunch, setEditorLaunch] = useState<{
    pageId: string;
    initialTab: 'crop' | 'filter' | 'signature';
    autoDetect: boolean;
  } | null>(null);
  const [isAddPagePickerOpen, setIsAddPagePickerOpen] = useState(false);
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [ocrConfig, setOcrConfig] = useState<{
    scope: 'single' | 'all';
    singlePageIndex: number;
  } | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const handledShareRef = useRef(false);
  const dragDepthRef = useRef(0);
  const pushedDocHistoryRef = useRef(false);

  const { refreshDocuments } = library;
  const {
    addFiles: addFilesToStore,
    addCapturedCameraItems,
    closeDocument: closeActiveDocument,
  } = store;
  const activeDocId = store.activeDocument?.id ?? null;

  // Panaskan OpenCV.js di belakang layar saat idle agar pemindaian pertama instan.
  useEffect(() => {
    prewarmOpenCvInBackground();
  }, []);

  // Sinkronkan tombol Back browser / Android agar keluar dari dokumen ke daftar dokumen.
  useEffect(() => {
    if (activeDocId && !pushedDocHistoryRef.current) {
      window.history.pushState({ docscanDocId: activeDocId }, '');
      pushedDocHistoryRef.current = true;
    }
  }, [activeDocId]);

  useEffect(() => {
    const onPopState = () => {
      if (!activeDocId) return;
      pushedDocHistoryRef.current = false;
      setEditorLaunch(null);
      setIsAddPagePickerOpen(false);
      setIsExportOpen(false);
      setIsLiveCameraOpen(false);
      setOcrConfig(null);
      closeActiveDocument();
      void refreshDocuments();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeDocId, closeActiveDocument, refreshDocuments]);

  // Drag-and-drop file global & paste Ctrl+V gambar/PDF di seluruh aplikasi.
  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Boolean(event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files'));

    const isSupportedIncomingFile = (file: File) =>
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(jpe?g|png|webp|bmp|heic|heif|pdf)$/i.test(file.name);

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFiles(true);
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingFiles(false);
      }
    };

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      const dropped = event.dataTransfer?.files
        ? Array.from(event.dataTransfer.files).filter(isSupportedIncomingFile)
        : [];
      if (dropped.length > 0) {
        void addFilesToStore(dropped);
      }
    };

    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      const items = event.clipboardData?.files
        ? Array.from(event.clipboardData.files).filter(isSupportedIncomingFile)
        : [];
      if (items.length > 0) {
        event.preventDefault();
        void addFilesToStore(items);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [addFilesToStore]);

  // Terima gambar/PDF dari menu "Bagikan" OS melalui PWA Web Share Target (?shared=1).
  useEffect(() => {
    if (handledShareRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('shared')) return;
    handledShareRef.current = true;
    window.history.replaceState({}, '', window.location.pathname);

    void consumeSharedInboxFiles().then((files) => {
      if (files.length > 0) {
        void addFilesToStore(files);
      }
    });
  }, [addFilesToStore]);

  const handleFilesAdded = useCallback(
    async (files: FileList, source: 'camera' | 'gallery' | 'pdf') => {
      const addedPages = await addFilesToStore(files);
      if (source === 'camera' && addedPages.length > 0) {
        setEditorLaunch({
          pageId: addedPages[addedPages.length - 1].id,
          initialTab: 'crop',
          autoDetect: true,
        });
      }
    },
    [addFilesToStore],
  );

  const handleLiveCameraFinish = useCallback(
    async (items: Array<{ blob: Blob; detectedQuad: CropQuad | null }>) => {
      setIsLiveCameraOpen(false);
      if (items.length > 0) {
        await addCapturedCameraItems(items);
      }
    },
    [addCapturedCameraItems],
  );

  const handleTrySample = useCallback(async () => {
    setIsLoadingSample(true);
    setSampleError(null);
    try {
      const response = await fetch('/samples/sample-invoice.png');
      if (!response.ok) {
        throw new Error('Gagal memuat dokumen sampel.');
      }
      const blob = await response.blob();
      const sampleFile = new File([blob], 'Contoh_Faktur_Miring.png', {
        type: blob.type || 'image/png',
      });
      const added = await addFilesToStore(
        [sampleFile],
        undefined,
        'Contoh Faktur (Sampel)',
      );
      if (added.length > 0) {
        setEditorLaunch({
          pageId: added[0].id,
          initialTab: 'crop',
          autoDetect: true,
        });
      }
    } catch (error) {
      setSampleError(
        error instanceof Error ? error.message : 'Gagal membuka dokumen sampel.',
      );
    } finally {
      setIsLoadingSample(false);
    }
  }, [addFilesToStore]);

  const handleBackToLibrary = useCallback(() => {
    setEditorLaunch(null);
    setIsAddPagePickerOpen(false);
    setOcrConfig(null);
    closeActiveDocument();
    void refreshDocuments();
    if (pushedDocHistoryRef.current) {
      pushedDocHistoryRef.current = false;
      window.history.back();
    }
  }, [closeActiveDocument, refreshDocuments]);

  const editingIndex = editorLaunch
    ? store.pages.findIndex((p) => p.id === editorLaunch.pageId)
    : -1;
  const editingPage = editingIndex >= 0 ? store.pages[editingIndex] : null;

  const activeError = sampleError ?? store.errorMessage ?? library.errorMessage;
  const dismissActiveError = () => {
    setSampleError(null);
    store.clearError();
    library.clearError();
  };

  if (!store.activeDocument) {
    return (
      <div className="min-h-dvh bg-desk text-ink">
        <OfflineBanner
          isOffline={pwa.isOffline}
          canInstall={pwa.canInstall}
          onInstall={() => void pwa.installApp()}
        />

        {activeError && (
          <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-ink"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
              <button
                type="button"
                onClick={dismissActiveError}
                aria-label="Tutup pesan kesalahan"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-danger/15"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <DocumentLibraryView
          documents={library.filteredDocuments}
          totalDocuments={library.documents.length}
          searchQuery={library.searchQuery}
          onSearchChange={library.setSearchQuery}
          sortBy={library.sortBy}
          onSortChange={library.setSortBy}
          isLoading={library.isLoading}
          theme={theme}
          onToggleTheme={toggleTheme}
          onTrySample={() => void handleTrySample()}
          isLoadingSample={isLoadingSample}
          onOpenLiveCamera={() => setIsLiveCameraOpen(true)}
          onQuickScanFiles={(files, source) => void handleFilesAdded(files, source)}
          onOpenDocument={(id) => void store.openDocument(id)}
          onRenameDocument={(id, title) => void library.renameDocument(id, title)}
          onDuplicateDocument={(id) => void library.duplicateDocument(id)}
          onDeleteDocument={(id) => void library.deleteDocument(id)}
          onDocumentsRestored={() => void library.refreshDocuments()}
        />

        {isDraggingFiles && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
          >
            <div className="optical-frame flex max-w-sm flex-col items-center gap-3 rounded-2xl bg-surface px-8 py-10 text-center shadow-2xl">
              <Upload className="h-9 w-9 text-accent" />
              <p className="text-base font-bold text-ink">
                Lepaskan gambar atau PDF untuk memindai
              </p>
              <p className="text-xs text-ink-muted">
                Mendukung JPG, PNG, WebP, dan file PDF
              </p>
            </div>
          </div>
        )}

        {isLiveCameraOpen && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <LiveCameraModal
              onClose={() => setIsLiveCameraOpen(false)}
              onFinish={(items) => void handleLiveCameraFinish(items)}
              onFallbackNativeCamera={() => {
                const tempInput = document.createElement('input');
                tempInput.type = 'file';
                tempInput.accept = 'image/*';
                tempInput.capture = 'environment';
                tempInput.onchange = () => {
                  if (tempInput.files && tempInput.files.length > 0) {
                    void handleFilesAdded(tempInput.files, 'camera');
                  }
                };
                tempInput.click();
              }}
            />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-desk text-ink">
      <Header
        title={store.activeDocument.title}
        pageCount={store.pages.length}
        theme={theme}
        onToggleTheme={toggleTheme}
        onBack={handleBackToLibrary}
        onRename={(nextTitle) => void store.setDocumentTitle(nextTitle)}
        onOpenOcr={() => setOcrConfig({ scope: 'all', singlePageIndex: 0 })}
      />

      <OfflineBanner
        isOffline={pwa.isOffline}
        canInstall={pwa.canInstall}
        onInstall={() => void pwa.installApp()}
      />

      {activeError && (
        <div className="mx-auto w-full max-w-6xl px-3 pt-3 sm:px-6">
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-ink"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
            <button
              type="button"
              onClick={dismissActiveError}
              aria-label="Tutup pesan kesalahan"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-danger/15"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {store.isLoadingDocument ? (
          <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm font-medium text-ink-muted">
            Memuat halaman dokumen...
          </div>
        ) : store.pages.length === 0 && !store.isImporting ? (
          <EmptyState
            disabled={store.isImporting}
            onAddPage={() => setIsAddPagePickerOpen(true)}
          />
        ) : (
          <PageGrid
            pages={store.pages}
            busyPageId={store.busyPageId}
            isImporting={store.isImporting}
            importProgress={store.importProgress}
            onEditPage={(pageId) =>
              setEditorLaunch({ pageId, initialTab: 'filter', autoDetect: false })
            }
            onMovePrev={(id) => void store.movePage(id, 'prev')}
            onMoveNext={(id) => void store.movePage(id, 'next')}
            onReorder={(from, to) => void store.reorderPages(from, to)}
            onRotatePage={(id) => void store.rotatePageQuick(id, 'cw')}
            onDeletePage={(id) => void store.deletePage(id)}
            onDeleteSelected={(ids) => store.deleteSelectedPages(ids)}
            onRotateSelected={(ids) => store.rotateSelectedPages(ids, 'cw')}
            onApplyFilterSelected={(ids, filter) => store.applyFilterToSelectedPages(ids, filter)}
            onAddMore={() => setIsAddPagePickerOpen(true)}
          />
        )}
      </main>

      {store.deletedBackup && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 z-30 flex w-[min(92vw,26rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg"
        >
          <span>Halaman dihapus.</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void store.undoDelete()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-500"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              Urungkan
            </button>
            <button
              type="button"
              onClick={store.dismissUndo}
              aria-label="Tutup pemberitahuan hapus"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <BottomActionBar
        pageCount={store.pages.length}
        isBusy={store.isImporting || Boolean(store.busyPageId)}
        cameraInputRef={cameraInputRef}
        galleryInputRef={galleryInputRef}
        pdfInputRef={pdfInputRef}
        onFilesSelected={(files, source) => void handleFilesAdded(files, source)}
        onOpenAddPage={() => setIsAddPagePickerOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
      />

      <ImageSourcePickerModal
        isOpen={isAddPagePickerOpen}
        title="Tambah Halaman"
        subtitle="Pilih sumber gambar halaman baru"
        onClose={() => setIsAddPagePickerOpen(false)}
        onSelectLiveCamera={() => setIsLiveCameraOpen(true)}
        onSelectGallery={() => galleryInputRef.current?.click()}
        onSelectPdfImport={() => pdfInputRef.current?.click()}
        onSelectNativeCamera={() => cameraInputRef.current?.click()}
      />

      {isLiveCameraOpen && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <LiveCameraModal
            onClose={() => setIsLiveCameraOpen(false)}
            onFinish={(items) => void handleLiveCameraFinish(items)}
            onFallbackNativeCamera={() => cameraInputRef.current?.click()}
          />
        </Suspense>
      )}

      {editingPage && editorLaunch && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <PageEditorModal
            key={editingPage.id}
            page={editingPage}
            pageNumber={editingIndex + 1}
            totalPages={store.pages.length}
            initialTab={editorLaunch.initialTab}
            autoDetectOnMount={editorLaunch.autoDetect}
            onClose={() => setEditorLaunch(null)}
            onOpenOcr={() =>
              setOcrConfig({ scope: 'single', singlePageIndex: editingIndex })
            }
            onSave={(edits) => store.savePageEdits(editingPage.id, edits)}
            onApplyFilterToAll={(filter, currentEdits, onProgress) =>
              store.applyFilterToAllPages(
                filter,
                {
                  pageId: editingPage.id,
                  cropQuad: currentEdits.cropQuad,
                  rotation: currentEdits.rotation,
                  brightness: currentEdits.brightness,
                  contrast: currentEdits.contrast,
                  signatures: currentEdits.signatures,
                  processedBlob: currentEdits.processedBlob,
                },
                onProgress,
              )
            }
          />
        </Suspense>
      )}

      {isExportOpen && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <ExportPdfModal
            pages={store.pages}
            documentTitle={store.activeDocument.title}
            onClose={() => setIsExportOpen(false)}
          />
        </Suspense>
      )}

      {ocrConfig && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <OcrModal
            pages={store.pages}
            documentTitle={store.activeDocument.title}
            initialScope={ocrConfig.scope}
            singlePageIndex={ocrConfig.singlePageIndex}
            onClose={() => setOcrConfig(null)}
          />
        </Suspense>
      )}

      {isDraggingFiles && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
        >
          <div className="optical-frame flex max-w-sm flex-col items-center gap-3 rounded-2xl bg-surface px-8 py-10 text-center shadow-2xl">
            <Upload className="h-9 w-9 text-accent" />
            <p className="text-base font-bold text-ink">
              Lepaskan gambar atau PDF untuk menambah halaman
            </p>
            <p className="text-xs text-ink-muted">
              Mendukung JPG, PNG, WebP, dan file PDF
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
