import { useCallback, useEffect, useState } from 'react';
import {
  appendPagesToDocument,
  bulkUpdateDocumentPages,
  createDocument,
  deleteDocumentPage,
  deleteMultipleDocumentPages,
  getDocumentWithPages,
  isQuotaExceededError,
  renameDocument,
  reorderDocumentPages,
  restoreDeletedPage,
  updateStoredPage,
} from '../db/documentRepository';
import {
  createThumbnailBlob,
  prepareImportedImage,
  processPageWithThumbnail,
} from '../services/imageProcessor';
import { prewarmOpenCvInBackground } from '../services/opencvClient';
import { extractPagesFromPdfFile } from '../services/pdfImportService';
import type {
  CropQuad,
  DocumentSummary,
  FilterMode,
  PageRotation,
  SignaturePlacement,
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
        prewarmOpenCvInBackground(true);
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
    async (
      fileList: FileList | File[],
      targetDocumentId?: string,
      initialTitle?: string,
    ): Promise<StoredPage[]> => {
      const files = Array.from(fileList);
      if (files.length === 0) return [];

      setErrorMessage(null);
      setIsImporting(true);
      setImportProgress({ current: 0, total: files.length });

      try {
        let docId = targetDocumentId ?? activeDocument?.id ?? null;
        if (!docId) {
          const created = await createDocument(initialTitle ?? 'Dokumen Baru');
          docId = created.id;
          setActiveDocument(created);
          setPages([]);
          onSummaryUpdated?.(created);
        }

        const preparedSlots: Array<Array<Omit<StoredPage, 'order'>>> = new Array(files.length);
        const skippedErrors: string[] = [];
        let completedFiles = 0;

        // Proses maksimal 2 gambar sekaligus dengan single-pass decode+thumbnail agar impor jauh lebih cepat.
        const imageTasks: Array<{ index: number; file: File }> = [];
        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
          if (isPdf) {
            try {
              const extractedBlobs = await extractPagesFromPdfFile(file, (pg, totalPg) => {
                setImportProgress({ current: pg, total: totalPg });
              });
              const pdfPages: Array<Omit<StoredPage, 'order'>> = [];
              for (const originalBlob of extractedBlobs) {
                const thumbnailBlob = await createThumbnailBlob(originalBlob);
                pdfPages.push({
                  id: generateId(),
                  documentId: docId,
                  originalBlob,
                  processedBlob: null,
                  thumbnailBlob,
                  rotation: 0,
                  filter: 'original',
                  cropQuad: null,
                  signatures: [],
                  createdAt: Date.now(),
                });
              }
              preparedSlots[i] = pdfPages;
            } catch (err) {
              skippedErrors.push(
                err instanceof Error ? err.message : `Gagal memproses "${file.name}".`,
              );
            }
            completedFiles += 1;
            setImportProgress({ current: completedFiles, total: files.length });
          } else {
            imageTasks.push({ index: i, file });
          }
        }

        const IMPORT_CONCURRENCY = 2;
        for (let start = 0; start < imageTasks.length; start += IMPORT_CONCURRENCY) {
          const chunk = imageTasks.slice(start, start + IMPORT_CONCURRENCY);
          await Promise.all(
            chunk.map(async ({ index, file }) => {
              try {
                const { originalBlob, thumbnailBlob } = await prepareImportedImage(file);
                preparedSlots[index] = [
                  {
                    id: generateId(),
                    documentId: docId,
                    originalBlob,
                    processedBlob: null,
                    thumbnailBlob,
                    rotation: 0,
                    filter: 'original',
                    cropQuad: null,
                    signatures: [],
                    createdAt: Date.now(),
                  },
                ];
              } catch (err) {
                skippedErrors.push(
                  err instanceof Error ? err.message : `Gagal memproses "${file.name}".`,
                );
              } finally {
                completedFiles += 1;
                setImportProgress({ current: completedFiles, total: files.length });
              }
            }),
          );
        }

        const prepared = preparedSlots.flat().filter(Boolean);

        let addedPages: StoredPage[] = [];
        if (prepared.length > 0) {
          const addedIds = new Set(prepared.map((p) => p.id));
          const result = await appendPagesToDocument(docId, prepared);
          setActiveDocument(result.summary);
          setPages(result.pages);
          onSummaryUpdated?.(result.summary);
          addedPages = result.pages.filter((p) => addedIds.has(p.id));
          prewarmOpenCvInBackground(true);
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

  const addCapturedCameraItems = useCallback(
    async (
      items: Array<{ blob: Blob; detectedQuad: CropQuad | null }>,
      targetDocumentId?: string,
    ): Promise<StoredPage[]> => {
      if (items.length === 0) return [];
      setErrorMessage(null);
      setIsImporting(true);
      setImportProgress({ current: 0, total: items.length });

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
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          setImportProgress({ current: i + 1, total: items.length });
          const hasQuad = item.detectedQuad !== null;
          let processedBlob: Blob | null = null;
          let thumbnailBlob: Blob | null = null;
          const filter: FilterMode = hasQuad ? 'magic-color' : 'original';

          if (hasQuad) {
            try {
              const rendered = await processPageWithThumbnail(item.blob, {
                cropQuad: item.detectedQuad,
                rotation: 0,
                filter,
                quality: 0.88,
              });
              processedBlob = rendered.processedBlob;
              thumbnailBlob = rendered.thumbnailBlob;
            } catch {
              processedBlob = null;
              thumbnailBlob = null;
            }
          }

          if (!thumbnailBlob) {
            thumbnailBlob = await createThumbnailBlob(processedBlob ?? item.blob);
          }
          prepared.push({
            id: generateId(),
            documentId: docId,
            originalBlob: item.blob,
            processedBlob,
            thumbnailBlob,
            rotation: 0,
            filter: processedBlob ? filter : 'original',
            cropQuad: processedBlob ? item.detectedQuad : null,
            signatures: [],
            createdAt: Date.now(),
          });
        }

        const addedIds = new Set(prepared.map((p) => p.id));
        const result = await appendPagesToDocument(docId, prepared);
        setActiveDocument(result.summary);
        setPages(result.pages);
        onSummaryUpdated?.(result.summary);
        return result.pages.filter((p) => addedIds.has(p.id));
      } catch (error) {
        reportError(error, 'Gagal menyimpan hasil jepretan kamera.');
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
        const { processedBlob, thumbnailBlob } = await processPageWithThumbnail(
          target.originalBlob,
          {
            cropQuad: target.cropQuad,
            rotation: nextRotation,
            filter: target.filter,
            brightness: target.brightness ?? 0,
            contrast: target.contrast ?? 0,
            signatures: target.signatures,
          },
        );

        const result = await updateStoredPage(activeDocument.id, pageId, {
          processedBlob,
          thumbnailBlob,
          rotation: nextRotation,
          filter: target.filter,
          cropQuad: target.cropQuad,
          signatures: target.signatures,
          brightness: target.brightness ?? 0,
          contrast: target.contrast ?? 0,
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
        brightness?: number;
        contrast?: number;
        signatures?: SignaturePlacement[];
        processedBlob: Blob | null;
      },
    ) => {
      if (!activeDocument) return false;
      const target = pages.find((p) => p.id === pageId);
      if (!target) return false;

      const finalSignatures = edits.signatures ?? target.signatures ?? [];
      const finalBrightness = edits.brightness ?? target.brightness ?? 0;
      const finalContrast = edits.contrast ?? target.contrast ?? 0;

      setBusyPageId(pageId);
      setErrorMessage(null);
      try {
        const needsProcessing =
          edits.cropQuad !== null ||
          edits.rotation !== 0 ||
          edits.filter !== 'original' ||
          finalBrightness !== 0 ||
          finalContrast !== 0 ||
          finalSignatures.length > 0;

        let finalProcessedBlob: Blob | null = edits.processedBlob;
        let thumbnailBlob: Blob;
        if (!finalProcessedBlob && needsProcessing) {
          const rendered = await processPageWithThumbnail(target.originalBlob, {
            cropQuad: edits.cropQuad,
            rotation: edits.rotation,
            filter: edits.filter,
            brightness: finalBrightness,
            contrast: finalContrast,
            signatures: finalSignatures,
          });
          finalProcessedBlob = rendered.processedBlob;
          thumbnailBlob = rendered.thumbnailBlob;
        } else {
          const thumbnailSource = finalProcessedBlob ?? target.originalBlob;
          thumbnailBlob = await createThumbnailBlob(thumbnailSource);
        }

        const result = await updateStoredPage(activeDocument.id, pageId, {
          processedBlob: finalProcessedBlob,
          thumbnailBlob,
          rotation: edits.rotation,
          filter: edits.filter,
          cropQuad: edits.cropQuad,
          signatures: finalSignatures,
          brightness: finalBrightness,
          contrast: finalContrast,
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
        brightness?: number;
        contrast?: number;
        signatures?: SignaturePlacement[];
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
          const brightness = isOverride
            ? (currentPageOverride.brightness ?? page.brightness ?? 0)
            : (page.brightness ?? 0);
          const contrast = isOverride
            ? (currentPageOverride.contrast ?? page.contrast ?? 0)
            : (page.contrast ?? 0);
          const signatures = isOverride
            ? (currentPageOverride.signatures ?? page.signatures ?? [])
            : (page.signatures ?? []);
          const needsProcessing =
            cropQuad !== null ||
            rotation !== 0 ||
            filter !== 'original' ||
            brightness !== 0 ||
            contrast !== 0 ||
            signatures.length > 0;

          let processedBlob: Blob | null = null;
          let thumbnailBlob: Blob;
          if (needsProcessing) {
            if (isOverride && currentPageOverride.processedBlob) {
              processedBlob = currentPageOverride.processedBlob;
              thumbnailBlob = await createThumbnailBlob(processedBlob);
            } else {
              const rendered = await processPageWithThumbnail(page.originalBlob, {
                cropQuad,
                rotation,
                filter,
                brightness,
                contrast,
                signatures,
                quality: 0.88,
              });
              processedBlob = rendered.processedBlob;
              thumbnailBlob = rendered.thumbnailBlob;
            }
          } else {
            thumbnailBlob = await createThumbnailBlob(page.originalBlob);
          }
          updatedPages.push({
            ...page,
            cropQuad,
            rotation,
            filter,
            brightness,
            contrast,
            signatures,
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

  const deleteSelectedPages = useCallback(
    async (pageIds: string[]) => {
      if (!activeDocument || pageIds.length === 0) return;
      setErrorMessage(null);
      try {
        const result = await deleteMultipleDocumentPages(activeDocument.id, pageIds);
        setPages(result.remainingPages);
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal menghapus halaman terpilih.');
      }
    },
    [activeDocument, onSummaryUpdated, reportError],
  );

  const rotateSelectedPages = useCallback(
    async (pageIds: string[], direction: 'cw' | 'ccw' = 'cw') => {
      if (!activeDocument || pageIds.length === 0) return;
      const idSet = new Set(pageIds);
      const delta = direction === 'cw' ? 90 : 270;
      setErrorMessage(null);
      try {
        const updatedPages: StoredPage[] = [];
        for (const page of pages) {
          if (!idSet.has(page.id)) continue;
          const nextRotation = ((page.rotation + delta) % 360) as PageRotation;
          const { processedBlob, thumbnailBlob } = await processPageWithThumbnail(
            page.originalBlob,
            {
              cropQuad: page.cropQuad,
              rotation: nextRotation,
              filter: page.filter,
              brightness: page.brightness ?? 0,
              contrast: page.contrast ?? 0,
              signatures: page.signatures,
            },
          );
          updatedPages.push({
            ...page,
            rotation: nextRotation,
            processedBlob,
            thumbnailBlob,
          });
        }
        const result = await bulkUpdateDocumentPages(activeDocument.id, updatedPages);
        setPages(result.pages);
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal memutar halaman terpilih.');
      }
    },
    [activeDocument, onSummaryUpdated, pages, reportError],
  );

  const applyFilterToSelectedPages = useCallback(
    async (pageIds: string[], filter: FilterMode) => {
      if (!activeDocument || pageIds.length === 0) return;
      const idSet = new Set(pageIds);
      setErrorMessage(null);
      try {
        const updatedPages: StoredPage[] = [];
        for (const page of pages) {
          if (!idSet.has(page.id)) continue;
          const signatures = page.signatures ?? [];
          const brightness = page.brightness ?? 0;
          const contrast = page.contrast ?? 0;
          const needsProcessing =
            page.cropQuad !== null ||
            page.rotation !== 0 ||
            filter !== 'original' ||
            brightness !== 0 ||
            contrast !== 0 ||
            signatures.length > 0;
          let processedBlob: Blob | null = null;
          let thumbnailBlob: Blob;
          if (needsProcessing) {
            const rendered = await processPageWithThumbnail(page.originalBlob, {
              cropQuad: page.cropQuad,
              rotation: page.rotation,
              filter,
              brightness,
              contrast,
              signatures,
              quality: 0.88,
            });
            processedBlob = rendered.processedBlob;
            thumbnailBlob = rendered.thumbnailBlob;
          } else {
            thumbnailBlob = await createThumbnailBlob(page.originalBlob);
          }
          updatedPages.push({
            ...page,
            filter,
            processedBlob,
            thumbnailBlob,
          });
        }
        const result = await bulkUpdateDocumentPages(activeDocument.id, updatedPages);
        setPages(result.pages);
        setActiveDocument(result.summary);
        onSummaryUpdated?.(result.summary);
      } catch (error) {
        reportError(error, 'Gagal menerapkan filter ke halaman terpilih.');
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
    addCapturedCameraItems,
    setDocumentTitle,
    rotatePageQuick,
    savePageEdits,
    applyFilterToAllPages,
    deleteSelectedPages,
    rotateSelectedPages,
    applyFilterToSelectedPages,
    reorderPages,
    movePage,
    deletePage,
    undoDelete,
  };
}
