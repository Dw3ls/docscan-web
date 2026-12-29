import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createDocument,
  deleteDocumentCascade,
  duplicateDocument,
  getStorageEstimate,
  isQuotaExceededError,
  listDocuments,
  renameDocument,
  requestPersistentStorage,
} from '../db/documentRepository';
import type { DocumentSummary } from '../types/scanner';

export type DocumentSortBy = 'updated-desc' | 'updated-asc' | 'title-asc' | 'pages-desc';

export function useDocumentLibrary() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DocumentSortBy>('updated-desc');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{ usage: number; quota: number } | null>(
    null,
  );

  const refreshStorageEstimate = useCallback(async () => {
    const estimate = await getStorageEstimate();
    setStorageEstimate(estimate);
  }, []);

  const refreshDocuments = useCallback(async () => {
    try {
      const items = await listDocuments();
      setDocuments(items);
    } catch (error) {
      setErrorMessage(
        isQuotaExceededError(error)
          ? 'Ruang penyimpanan lokal penuh. Hapus dokumen lama untuk melanjutkan.'
          : 'Gagal membaca daftar dokumen dari penyimpanan lokal.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void requestPersistentStorage();
    void refreshDocuments();
    void refreshStorageEstimate();
  }, [refreshDocuments, refreshStorageEstimate]);

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = query
      ? documents.filter((doc) => doc.title.toLowerCase().includes(query))
      : [...documents];
    list.sort((a, b) => {
      if (sortBy === 'updated-asc') return a.updatedAt - b.updatedAt;
      if (sortBy === 'title-asc') return a.title.localeCompare(b.title, 'id');
      if (sortBy === 'pages-desc') return b.pageCount - a.pageCount || b.updatedAt - a.updatedAt;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }, [documents, searchQuery, sortBy]);

  const handleCreateDocument = useCallback(
    async (title?: string): Promise<DocumentSummary | null> => {
      setErrorMessage(null);
      try {
        const created = await createDocument(title);
        setDocuments((prev) => [created, ...prev]);
        void refreshStorageEstimate();
        return created;
      } catch (error) {
        setErrorMessage(
          isQuotaExceededError(error)
            ? 'Ruang penyimpanan perangkat penuh. Tidak dapat membuat dokumen baru.'
            : 'Gagal membuat dokumen baru.',
        );
        return null;
      }
    },
    [refreshStorageEstimate],
  );

  const handleRenameDocument = useCallback(async (documentId: string, newTitle: string) => {
    setErrorMessage(null);
    try {
      const updated = await renameDocument(documentId, newTitle);
      if (updated) {
        setDocuments((prev) =>
          prev
            .map((doc) => (doc.id === documentId ? updated : doc))
            .sort((a, b) => b.updatedAt - a.updatedAt),
        );
      }
    } catch (error) {
      setErrorMessage(
        isQuotaExceededError(error)
          ? 'Ruang penyimpanan lokal penuh.'
          : 'Gagal mengubah judul dokumen.',
      );
    }
  }, []);

  const handleDuplicateDocument = useCallback(
    async (documentId: string) => {
      setErrorMessage(null);
      try {
        const cloned = await duplicateDocument(documentId);
        if (cloned) {
          setDocuments((prev) => [cloned, ...prev]);
          void refreshStorageEstimate();
        }
      } catch (error) {
        setErrorMessage(
          isQuotaExceededError(error)
            ? 'Ruang penyimpanan lokal penuh. Tidak dapat menduplikasi dokumen.'
            : 'Gagal menduplikasi dokumen.',
        );
      }
    },
    [refreshStorageEstimate],
  );

  const handleDeleteDocument = useCallback(
    async (documentId: string) => {
      setErrorMessage(null);
      try {
        await deleteDocumentCascade(documentId);
        setDocuments((prev) => prev.filter((doc) => doc.id !== documentId));
        void refreshStorageEstimate();
      } catch {
        setErrorMessage('Gagal menghapus dokumen dari penyimpanan lokal.');
      }
    },
    [refreshStorageEstimate],
  );

  const syncSummary = useCallback(
    (summary: DocumentSummary) => {
      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === summary.id);
        const next = exists
          ? prev.map((d) => (d.id === summary.id ? summary : d))
          : [summary, ...prev];
        return next.sort((a, b) => b.updatedAt - a.updatedAt);
      });
      void refreshStorageEstimate();
    },
    [refreshStorageEstimate],
  );

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    documents,
    filteredDocuments,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    isLoading,
    errorMessage,
    clearError,
    storageEstimate,
    refreshStorageEstimate,
    refreshDocuments,
    createDocument: handleCreateDocument,
    renameDocument: handleRenameDocument,
    duplicateDocument: handleDuplicateDocument,
    deleteDocument: handleDeleteDocument,
    syncSummary,
  };
}
