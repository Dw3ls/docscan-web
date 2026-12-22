import { AlertCircle, Undo2, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { BottomActionBar } from './components/BottomActionBar';
import { DocumentLibraryView } from './components/DocumentLibraryView';
import { EmptyState } from './components/EmptyState';
import { ExportPdfModal } from './components/ExportPdfModal';
import { Header } from './components/Header';
import { ImageSourcePickerModal } from './components/ImageSourcePickerModal';
import { OfflineBanner } from './components/OfflineBanner';
import { PageEditorModal } from './components/PageEditorModal';
import { PageGrid } from './components/PageGrid';
import { useDocumentLibrary } from './hooks/useDocumentLibrary';
import { useDocumentStore } from './hooks/useDocumentStore';
import { usePwaStatus } from './hooks/usePwaStatus';

export function App() {
  const library = useDocumentLibrary();
  const store = useDocumentStore({
    onSummaryUpdated: library.syncSummary,
  });
  const pwa = usePwaStatus(library.refreshStorageEstimate);

  const [editorLaunch, setEditorLaunch] = useState<{
    pageId: string;
    initialTab: 'crop' | 'filter';
    autoDetect: boolean;
  } | null>(null);
  const [isAddPagePickerOpen, setIsAddPagePickerOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const {
    refreshDocuments,
    refreshStorageEstimate,
  } = library;
  const {
    addFiles: addFilesToStore,
    closeDocument: closeActiveDocument,
  } = store;
  const { checkOpenCvCached } = pwa;

  const handleFilesAdded = useCallback(
    async (files: FileList, source: 'camera' | 'gallery') => {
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

  const handleBackToLibrary = useCallback(() => {
    setEditorLaunch(null);
    setIsAddPagePickerOpen(false);
    closeActiveDocument();
    void refreshDocuments();
    void refreshStorageEstimate();
  }, [closeActiveDocument, refreshDocuments, refreshStorageEstimate]);

  const handleOpenCvUsed = useCallback(() => {
    void checkOpenCvCached();
    void refreshStorageEstimate();
  }, [checkOpenCvCached, refreshStorageEstimate]);

  const editingIndex = editorLaunch
    ? store.pages.findIndex((p) => p.id === editorLaunch.pageId)
    : -1;
  const editingPage = editingIndex >= 0 ? store.pages[editingIndex] : null;

  const activeError = store.errorMessage ?? library.errorMessage ?? pwa.pwaError;
  const dismissActiveError = () => {
    store.clearError();
    library.clearError();
    pwa.clearPwaError();
  };

  if (!store.activeDocument) {
    return (
      <div className="min-h-dvh bg-slate-100 text-slate-900">
        <OfflineBanner
          isOffline={pwa.isOffline}
          canInstall={pwa.canInstall}
          onInstall={() => void pwa.installApp()}
        />

        {activeError && (
          <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
              <button
                type="button"
                onClick={dismissActiveError}
                aria-label="Tutup pesan kesalahan"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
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
          isLoading={library.isLoading}
          storageEstimate={library.storageEstimate}
          isOpenCvCached={pwa.isOpenCvCached}
          isCachingOpenCv={pwa.isCachingOpenCv}
          onCacheOpenCv={() => void pwa.cacheOpenCvForOffline()}
          onQuickScanFiles={(files, source) => void handleFilesAdded(files, source)}
          onOpenDocument={(id) => void store.openDocument(id)}
          onRenameDocument={(id, title) => void library.renameDocument(id, title)}
          onDeleteDocument={(id) => void library.deleteDocument(id)}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100 text-slate-900">
      <Header
        title={store.activeDocument.title}
        pageCount={store.pages.length}
        onBack={handleBackToLibrary}
        onRename={(nextTitle) => void store.setDocumentTitle(nextTitle)}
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
            className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
            <button
              type="button"
              onClick={dismissActiveError}
              aria-label="Tutup pesan kesalahan"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {store.isLoadingDocument ? (
          <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm font-medium text-slate-600">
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
        onFilesSelected={(files, source) => void handleFilesAdded(files, source)}
        onOpenAddPage={() => setIsAddPagePickerOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
      />

      <ImageSourcePickerModal
        isOpen={isAddPagePickerOpen}
        title="Tambah Halaman"
        subtitle="Pilih sumber gambar halaman baru"
        onClose={() => setIsAddPagePickerOpen(false)}
        onSelectGallery={() => galleryInputRef.current?.click()}
        onSelectCamera={() => cameraInputRef.current?.click()}
      />

      {editingPage && editorLaunch && (
        <PageEditorModal
          key={editingPage.id}
          page={editingPage}
          pageNumber={editingIndex + 1}
          totalPages={store.pages.length}
          initialTab={editorLaunch.initialTab}
          autoDetectOnMount={editorLaunch.autoDetect}
          onClose={() => setEditorLaunch(null)}
          onOpenCvUsed={handleOpenCvUsed}
          onSave={(edits) => store.savePageEdits(editingPage.id, edits)}
          onApplyFilterToAll={(filter, currentEdits, onProgress) =>
            store.applyFilterToAllPages(
              filter,
              {
                pageId: editingPage.id,
                cropQuad: currentEdits.cropQuad,
                rotation: currentEdits.rotation,
                processedBlob: currentEdits.processedBlob,
              },
              onProgress,
            )
          }
        />
      )}

      {isExportOpen && (
        <ExportPdfModal
          pages={store.pages}
          documentTitle={store.activeDocument.title}
          onClose={() => setIsExportOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
