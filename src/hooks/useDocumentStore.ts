import { useCallback, useEffect, useState } from 'react';
import {
  appendPagesToDocument,
  bulkUpdateDocumentPages,
  createDocument,
  deleteDocumentPage,
  getDocumentWithPages,
  isQuotaExceededError,
  renameDocument,
  reorderDocumentPages,
  restoreDeletedPage,
  updateStoredPage,
} from '../db/documentRepository';
import {
  createThumbnailBlob,
  normalizeImage,
  processPageNonDestructive,
} from '../services/imageProcessor';
import type {
  CropQuad,
  DocumentSummary,
  FilterMode,
  PageRotation,
  StoredPage,
} from '../types/scanner';
import { generateId } from '../utils/fileName';

export interface DeletedPageBackup {
  documentId: string;
  page: StoredPage;
}

interface UseDocumentStoreOptions {
  onSummaryUpdated?: (summary: DocumentSummary) => void;
}

export function useDocumentStore(options: UseDocumentStoreOptions = {}) {
  const { onSummaryUpdated } = options;
  const [activeDocument, setActiveDocument] = useState<DocumentSummary | null>(null);
  const [pages, setPages] = useState<StoredPage[]>([]);
  const [isLoadingDocument, setIsLoadingDocument] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });
  const [busyPageId, setBusyPageId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deletedBackup, setDeletedBackup] = useState<DeletedPageBackup | null>(null);

  // Bersihkan toast undo otomatis setelah 7 detik.
  useEffect(() => {
    if (!deletedBackup) return;
    const timer = window.setTimeout(() => {
      setDeletedBackup(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [deletedBackup]);

  const reportError = useCallback((error: unknown, fallbackMessage: string) => {
    if (isQuotaExceededError(error)) {
      setErrorMessage(
        'Ruang penyimpanan lokal penuh. Hapus dokumen lama atau ekspor PDF sekarang.',
      );
      return;
    }
    setErrorMessage(error instanceof Error ? error.message : fallbackMessage);
  }, []);

  const openDocument = useCallback(
    async (documentId: string) => {
      setIsLoadingDocument(true);
      setErrorMessage(null);
      setDeletedBackup(null);
      try {
        const result = await getDocumentWithPages(documentId);
        if (!result) {
          setErrorMessage('Dokumen tidak ditemukan.');
          setActiveDocument(null);
          setPages([]);
          return false;
        }
        setActiveDocument(result.summary);
        setPages(result.pages);
        return true;
      } catch (error) {
        reportError(error, 'Gagal membuka dokumen dari penyimpanan lokal.');
        return false;
      } finally {
        setIsLoadingDocument(false);
      }
    },
    [reportError],
  );

  const closeDocument = useCallback(() => {
    setActiveDocument(null);
    setPages([]);
    setDeletedBackup(null);
    setErrorMessage(null);
  }, []);

  const addFiles = useCallback(
    async (fileList: FileList | File[], targetDocumentId?: string): Promise<StoredPage[]> => {
      const files = Array.from(fileList);
      if (files.length === 0) return [];

      setErrorMessage(null);
      setIsImporting(true);
      setImportProgress({ current: 0, total: files.length });

      try {
        let docId = targetDocumentId ?? activeDocument?.id ?? null;
        if (!docId) {
          const created = await createDocument('Dokumen Baru');
          docId = created.id;
          setActiveDocument(created);
          setPages([]);
          onSummaryUpdated?.(created);
        }

        const prepared: Array<Omit<StoredPage, 'order'>> = [];
        const skippedErrors: string[] = [];

        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          setImportProgress({ current: i + 1, total: files.length });
          try {
            const { blob: originalBlob } = await normalizeImage(file);
            const thumbnailBlob = await createThumbnailBlob(originalBlob);
            prepared.push({
              id: generateId(),
              documentId: docId,
              originalBlob,
              processedBlob: null,
              thumbnailBlob,
              rotation: 0,
              filter: 'original',
              cropQuad: null,
              createdAt: Date.now(),
            });
          } catch (err) {
            skippedErrors.push(
              err instanceof Error ? err.message : `Gagal memproses "${file.name}".`,
            );
          }
        }

        let addedPages: StoredPage[] = [];
        if (prepared.length > 0) {
          const addedIds = new Set(prepared.map((p) => p.id));
          const result = await appendPagesToDocument(docId, prepared);
          setActiveDocument(result.summary);
          setPages(result.pages);
          onSummaryUpdated?.(result.summary);
          addedPages = result.pages.filter((p) => addedIds.has(p.id));
        }

        if (skippedErrors.length > 0) {
          setErrorMessage(skippedErrors[0]);
        }
        return addedPages;
      } catch (error) {
        reportError(error, 'Gagal menambahkan gambar ke dokumen.');
        return [];
      } finally {
        setIsImporting(false);
        setImportProgress({ current: 0, total: 0 });
      }
    },
    [activeDocument?.id, onSummaryUpdated, reportError],
  );

  const setDocumentTitle = useCallback(
    async (nextTitle: string) => {
      if (!activeDocument) return;
      setErrorMessage(null);
      try {
        const updated = await renameDocument(activeDocument.id, nextTitle);
        if (updated) {
          setActiveDocument(updated);
          onSummaryUpdated?.(updated);
        }
      } catch (error) {
        reportError(error, 'Gagal menyimpan judul dokumen.');
      }
    },
    [activeDocument, onSummaryUpdated, reportError],
  );

  const rotatePageQuick = useCallback(
    async (pageId: string, direction: 'cw' | 'ccw' = 'cw') => {
      if (!activeDocument) return;
      const target = pages.find((p) => p.id === pageId);
      if (!target) return;

      const delta = direction === 'cw' ? 90 : 270;
      const nextRotation = ((target.rotation + delta) % 360) as PageRotation;

      setBusyPageId(pageId);
      setErrorMessage(null);
      try {
        const processedBlob = await processPageNonDestructive(target.originalBlob, {
          cropQuad: target.cropQuad,
          rotation: nextRotation,
          filter: target.filter,
        });
        const thumbnailBlob = await createThumbnailBlob(processedBlob);

        const result = await updateStoredPage(activeDocument.id, pageId, {
          processedBlob,
          thumbnailBlob,
          rotation: nextRotation,
          filter: target.filter,
          cropQuad: target.cropQuad,
        });

        setPages((prev) => prev.map((p) => (p.id === pageId ? result.page : p)));
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal memutar halaman.');
      } finally {
        setBusyPageId(null);
      }
    },
    [activeDocument, onSummaryUpdated, pages, reportError],
  );

  const savePageEdits = useCallback(
    async (
      pageId: string,
      edits: {
        cropQuad: CropQuad | null;
        rotation: PageRotation;
        filter: FilterMode;
        processedBlob: Blob | null;
      },
    ) => {
      if (!activeDocument) return false;
      const target = pages.find((p) => p.id === pageId);
      if (!target) return false;

      setBusyPageId(pageId);
      setErrorMessage(null);
      try {
        const finalProcessedBlob =
          edits.processedBlob ??
          (edits.cropQuad || edits.rotation !== 0 || edits.filter !== 'original'
            ? await processPageNonDestructive(target.originalBlob, {
                cropQuad: edits.cropQuad,
                rotation: edits.rotation,
                filter: edits.filter,
              })
            : null);

        const thumbnailSource = finalProcessedBlob ?? target.originalBlob;
        const thumbnailBlob = await createThumbnailBlob(thumbnailSource);

        const result = await updateStoredPage(activeDocument.id, pageId, {
          processedBlob: finalProcessedBlob,
          thumbnailBlob,
          rotation: edits.rotation,
          filter: edits.filter,
          cropQuad: edits.cropQuad,
        });

        setPages((prev) => prev.map((p) => (p.id === pageId ? result.page : p)));
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
        return true;
      } catch (error) {
        reportError(error, 'Gagal menyimpan perubahan halaman.');
        return false;
      } finally {
        setBusyPageId(null);
      }
    },
    [activeDocument, onSummaryUpdated, pages, reportError],
  );

  const reorderPages = useCallback(
    async (fromIndex: number, toIndex: number) => {
      if (!activeDocument) return;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= pages.length ||
        toIndex >= pages.length
      ) {
        return;
      }

      const next = [...pages];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      const orderedIds = next.map((p) => p.id);

      setErrorMessage(null);
      try {
        const result = await reorderDocumentPages(activeDocument.id, orderedIds);
        setPages(result.pages);
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal mengubah urutan halaman.');
      }
    },
    [activeDocument, onSummaryUpdated, pages, reportError],
  );

  const movePage = useCallback(
    async (pageId: string, direction: 'prev' | 'next') => {
      const idx = pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
      await reorderPages(idx, targetIdx);
    },
    [pages, reorderPages],
  );

  const deletePage = useCallback(
    async (pageId: string) => {
      if (!activeDocument) return;
      setErrorMessage(null);
      try {
        const result = await deleteDocumentPage(activeDocument.id, pageId);
        setPages(result.remainingPages);
        setActiveDocument(result.summary);
        setDeletedBackup({ documentId: activeDocument.id, page: result.deletedPage });
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal menghapus halaman.');
      }
    },
    [activeDocument, onSummaryUpdated, reportError],
  );

  const undoDelete = useCallback(async () => {
    if (!deletedBackup || !activeDocument || deletedBackup.documentId !== activeDocument.id) {
      return;
    }
    const backup = deletedBackup;
    setDeletedBackup(null);
    setErrorMessage(null);
    try {
      const result = await restoreDeletedPage(backup.documentId, backup.page);
      setPages(result.pages);
      setActiveDocument(result.summary);
      onSummaryUpdated?.(result.summary);
    } catch (error) {
      reportError(error, 'Gagal memulihkan halaman yang dihapus.');
    }
  }, [activeDocument, deletedBackup, onSummaryUpdated, reportError]);

  const applyFilterToAllPages = useCallback(
    async (
      filter: FilterMode,
      currentPageOverride?: {
        pageId: string;
        cropQuad: CropQuad | null;
        rotation: PageRotation;
        processedBlob: Blob | null;
      },
      onProgress?: (done: number, total: number) => void,
    ): Promise<boolean> => {
      if (!activeDocument || pages.length === 0) return false;

      setErrorMessage(null);
      try {
        const updatedPages: StoredPage[] = [];
        for (let i = 0; i < pages.length; i += 1) {
          const page = pages[i];
          const isOverride = currentPageOverride?.pageId === page.id;
          const cropQuad = isOverride ? currentPageOverride.cropQuad : page.cropQuad;
          const rotation = isOverride ? currentPageOverride.rotation : page.rotation;
          const needsProcessing = cropQuad !== null || rotation !== 0 || filter !== 'original';

          let processedBlob: Blob | null = null;
          if (needsProcessing) {
            if (isOverride && currentPageOverride.processedBlob) {
              processedBlob = currentPageOverride.processedBlob;
            } else {
              processedBlob = await processPageNonDestructive(page.originalBlob, {
                cropQuad,
                rotation,
                filter,
                quality: 0.9,
              });
            }
          }

          const thumbnailBlob = await createThumbnailBlob(processedBlob ?? page.originalBlob);
          updatedPages.push({
            ...page,
            cropQuad,
            rotation,
            filter,
            processedBlob,
            thumbnailBlob,
          });
          onProgress?.(i + 1, pages.length);
        }

        const result = await bulkUpdateDocumentPages(activeDocument.id, updatedPages);
        setPages(result.pages);
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
        return true;
      } catch (error) {
        reportError(error, 'Gagal menerapkan filter ke semua halaman.');
        return false;
      }
    },
    [activeDocument, onSummaryUpdated, pages, reportError],
  );

  const dismissUndo = useCallback(() => setDeletedBackup(null), []);
  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    activeDocument,
    pages,
    isLoadingDocument,
    isImporting,
    importProgress,
    busyPageId,
    errorMessage,
    clearError,
    deletedBackup,
    dismissUndo,
    openDocument,
    closeDocument,
    addFiles,
    setDocumentTitle,
    rotatePageQuick,
    savePageEdits,
    applyFilterToAllPages,
    reorderPages,
    movePage,
    deletePage,
    undoDelete,
  };
}
