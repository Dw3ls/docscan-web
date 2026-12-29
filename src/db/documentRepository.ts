import Dexie from 'dexie';
import type { DocumentSummary, SavedSignature, StoredPage } from '../types/scanner';
import { generateId } from '../utils/fileName';
import { db } from './database';

export function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; inner?: { name?: string } };
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.inner?.name === 'QuotaExceededError'
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Abaikan jika browser menolak permintaan persistent storage.
  }
  return false;
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return {
        usage: estimate.usage ?? 0,
        quota: estimate.quota ?? 0,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  return db.documents.orderBy('updatedAt').reverse().toArray();
}

export async function createDocument(title = 'Dokumen Baru'): Promise<DocumentSummary> {
  const now = Date.now();
  const doc: DocumentSummary = {
    id: generateId(),
    title: title.trim() || 'Dokumen Baru',
    pageCount: 0,
    coverThumbnailBlob: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.documents.add(doc);
  return doc;
}

export async function getDocumentWithPages(
  documentId: string,
): Promise<{ summary: DocumentSummary; pages: StoredPage[] } | null> {
  const summary = await db.documents.get(documentId);
  if (!summary) return null;

  const pages = await db.pages
    .where('[documentId+order]')
    .between([documentId, Dexie.minKey], [documentId, Dexie.maxKey])
    .toArray();

  // Jaga konsistensi order berurutan.
  pages.sort((a, b) => a.order - b.order);
  return { summary, pages };
}

export async function renameDocument(documentId: string, title: string): Promise<DocumentSummary | null> {
  const cleanTitle = title.trim() || 'Dokumen Baru';
  const now = Date.now();
  return db.transaction('rw', db.documents, async () => {
    const existing = await db.documents.get(documentId);
    if (!existing) return null;
    const updated: DocumentSummary = {
      ...existing,
      title: cleanTitle,
      updatedAt: now,
    };
    await db.documents.put(updated);
    return updated;
  });
}

export async function duplicateDocument(documentId: string): Promise<DocumentSummary | null> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.documents.get(documentId);
    if (!existing) return null;

    const existingPages = await db.pages.where('documentId').equals(documentId).toArray();
    existingPages.sort((a, b) => a.order - b.order);

    const newDocId = generateId();
    const clonedPages: StoredPage[] = existingPages.map((page, idx) => ({
      ...page,
      id: generateId(),
      documentId: newDocId,
      order: idx,
      createdAt: now,
    }));

    const newDoc: DocumentSummary = {
      id: newDocId,
      title: `${existing.title} (Salinan)`,
      pageCount: clonedPages.length,
      coverThumbnailBlob: clonedPages.length > 0 ? clonedPages[0].thumbnailBlob : null,
      createdAt: now,
      updatedAt: now,
    };

    await db.documents.add(newDoc);
    if (clonedPages.length > 0) {
      await db.pages.bulkAdd(clonedPages);
    }
    return newDoc;
  });
}

export async function deleteDocumentCascade(documentId: string): Promise<void> {
  await db.transaction('rw', db.documents, db.pages, async () => {
    await db.pages.where('documentId').equals(documentId).delete();
    await db.documents.delete(documentId);
  });
}

async function syncDocumentMetadata(documentId: string, now: number): Promise<DocumentSummary> {
  const pages = await db.pages.where('documentId').equals(documentId).toArray();
  pages.sort((a, b) => a.order - b.order);
  const existingDoc = await db.documents.get(documentId);
  if (!existingDoc) {
    throw new Error('Dokumen tidak ditemukan di penyimpanan lokal.');
  }

  const updatedDoc: DocumentSummary = {
    ...existingDoc,
    pageCount: pages.length,
    coverThumbnailBlob: pages.length > 0 ? pages[0].thumbnailBlob : null,
    updatedAt: now,
  };
  await db.documents.put(updatedDoc);
  return updatedDoc;
}

export async function appendPagesToDocument(
  documentId: string,
  newPages: Array<Omit<StoredPage, 'order'>>,
): Promise<{ summary: DocumentSummary; pages: StoredPage[] }> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const current = await db.pages.where('documentId').equals(documentId).toArray();
    current.sort((a, b) => a.order - b.order);
    let nextOrder = current.length;

    const toInsert: StoredPage[] = newPages.map((page) => ({
      ...page,
      order: nextOrder++,
    }));

    if (toInsert.length > 0) {
      await db.pages.bulkAdd(toInsert);
    }

    const summary = await syncDocumentMetadata(documentId, now);
    const pages = [...current, ...toInsert].sort((a, b) => a.order - b.order);
    return { summary, pages };
  });
}

export async function updateStoredPage(
  documentId: string,
  pageId: string,
  updates: Pick<
    StoredPage,
    | 'processedBlob'
    | 'thumbnailBlob'
    | 'rotation'
    | 'filter'
    | 'cropQuad'
    | 'signatures'
    | 'brightness'
    | 'contrast'
  >,
): Promise<{ summary: DocumentSummary; page: StoredPage }> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.get(pageId);
    if (!existing || existing.documentId !== documentId) {
      throw new Error('Halaman tidak ditemukan di penyimpanan lokal.');
    }

    const updatedPage: StoredPage = {
      ...existing,
      ...updates,
    };
    await db.pages.put(updatedPage);
    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, page: updatedPage };
  });
}

export async function bulkUpdateDocumentPages(
  documentId: string,
  updatedPages: StoredPage[],
): Promise<{ summary: DocumentSummary; pages: StoredPage[] }> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    if (updatedPages.length > 0) {
      await db.pages.bulkPut(updatedPages);
    }
    const allPages = await db.pages.where('documentId').equals(documentId).toArray();
    allPages.sort((a, b) => a.order - b.order);
    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, pages: allPages };
  });
}

export async function reorderDocumentPages(
  documentId: string,
  orderedPageIds: string[],
): Promise<{ summary: DocumentSummary; pages: StoredPage[] }> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.where('documentId').equals(documentId).toArray();
    const byId = new Map(existing.map((p) => [p.id, p]));

    const reordered: StoredPage[] = [];
    orderedPageIds.forEach((id, idx) => {
      const found = byId.get(id);
      if (found) {
        reordered.push({ ...found, order: idx });
        byId.delete(id);
      }
    });

    // Pastikan tidak ada halaman tertinggal apabila ID kurang lengkap.
    for (const leftover of byId.values()) {
      reordered.push({ ...leftover, order: reordered.length });
    }

    await db.pages.bulkPut(reordered);
    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, pages: reordered };
  });
}

export async function deleteDocumentPage(
  documentId: string,
  pageId: string,
): Promise<{
  summary: DocumentSummary;
  deletedPage: StoredPage;
  remainingPages: StoredPage[];
}> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.where('documentId').equals(documentId).toArray();
    existing.sort((a, b) => a.order - b.order);

    const target = existing.find((p) => p.id === pageId);
    if (!target) {
      throw new Error('Halaman yang ingin dihapus tidak ditemukan.');
    }

    await db.pages.delete(pageId);
    const remaining = existing
      .filter((p) => p.id !== pageId)
      .map((p, idx) => ({ ...p, order: idx }));

    if (remaining.length > 0) {
      await db.pages.bulkPut(remaining);
    }

    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, deletedPage: target, remainingPages: remaining };
  });
}

export async function deleteMultipleDocumentPages(
  documentId: string,
  pageIds: string[],
): Promise<{ summary: DocumentSummary; remainingPages: StoredPage[] }> {
  const idSet = new Set(pageIds);
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.where('documentId').equals(documentId).toArray();
    existing.sort((a, b) => a.order - b.order);

    const toDelete = existing.filter((p) => idSet.has(p.id)).map((p) => p.id);
    if (toDelete.length > 0) {
      await db.pages.bulkDelete(toDelete);
    }

    const remaining = existing
      .filter((p) => !idSet.has(p.id))
      .map((p, idx) => ({ ...p, order: idx }));

    if (remaining.length > 0) {
      await db.pages.bulkPut(remaining);
    }

    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, remainingPages: remaining };
  });
}

export async function listSavedSignatures(): Promise<SavedSignature[]> {
  return db.signatures.orderBy('createdAt').reverse().toArray();
}

export async function saveSignatureItem(signature: SavedSignature): Promise<void> {
  await db.signatures.put(signature);
}

export async function deleteSignatureItem(signatureId: string): Promise<void> {
  await db.signatures.delete(signatureId);
}

export async function restoreDeletedPage(
  documentId: string,
  pageToRestore: StoredPage,
): Promise<{ summary: DocumentSummary; pages: StoredPage[] }> {
  const now = Date.now();
  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.where('documentId').equals(documentId).toArray();
    existing.sort((a, b) => a.order - b.order);

    const insertAt = Math.max(0, Math.min(pageToRestore.order, existing.length));
    const merged = [...existing];
    merged.splice(insertAt, 0, pageToRestore);

    const reindexed = merged.map((p, idx) => ({ ...p, order: idx }));
    await db.pages.bulkPut(reindexed);

    const summary = await syncDocumentMetadata(documentId, now);
    return { summary, pages: reindexed };
  });
}
