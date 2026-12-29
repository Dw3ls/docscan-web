import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/database';
import {
  appendPagesToDocument,
  bulkUpdateDocumentPages,
  createDocument,
  deleteDocumentCascade,
  deleteDocumentPage,
  deleteMultipleDocumentPages,
  deleteSignatureItem,
  duplicateDocument,
  getDocumentWithPages,
  listDocuments,
  listSavedSignatures,
  reorderDocumentPages,
  restoreDeletedPage,
  saveSignatureItem,
} from '../db/documentRepository';
import type { StoredPage } from '../types/scanner';

function makePageInput(documentId: string, id: string, label: string): Omit<StoredPage, 'order'> {
  return {
    id,
    documentId,
    originalBlob: new Blob([`orig-${label}`], { type: 'image/jpeg' }),
    processedBlob: null,
    thumbnailBlob: new Blob([`thumb-${label}`], { type: 'image/jpeg' }),
    rotation: 0,
    filter: 'original',
    cropQuad: null,
    createdAt: Date.now(),
  };
}

describe('documentRepository (IndexedDB)', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.documents, db.pages, async () => {
      await db.pages.clear();
      await db.documents.clear();
    });
  });

  it('creates documents, appends pages, and tracks cover metadata', async () => {
    const doc = await createDocument('Berkas Tes');
    expect(doc.pageCount).toBe(0);
    expect(doc.coverThumbnailBlob).toBeNull();

    const p1 = makePageInput(doc.id, 'p1', 'one');
    const p2 = makePageInput(doc.id, 'p2', 'two');
    const result = await appendPagesToDocument(doc.id, [p1, p2]);

    expect(result.summary.pageCount).toBe(2);
    expect(result.pages.map((p) => [p.id, p.order])).toEqual([
      ['p1', 0],
      ['p2', 1],
    ]);
    expect(result.summary.coverThumbnailBlob).not.toBeNull();

    const docs = await listDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe('Berkas Tes');
    expect(docs[0].pageCount).toBe(2);
  });

  it('reorders pages and updates order indices atomically', async () => {
    const doc = await createDocument('Urutan');
    await appendPagesToDocument(doc.id, [
      makePageInput(doc.id, 'p1', 'one'),
      makePageInput(doc.id, 'p2', 'two'),
      makePageInput(doc.id, 'p3', 'three'),
    ]);

    const reordered = await reorderDocumentPages(doc.id, ['p3', 'p1', 'p2']);
    expect(reordered.pages.map((p) => [p.id, p.order])).toEqual([
      ['p3', 0],
      ['p1', 1],
      ['p2', 2],
    ]);
    expect(reordered.summary.pageCount).toBe(3);
  });

  it('deletes and restores a page (Undo) preserving order', async () => {
    const doc = await createDocument('Undo Test');
    await appendPagesToDocument(doc.id, [
      makePageInput(doc.id, 'p1', 'one'),
      makePageInput(doc.id, 'p2', 'two'),
      makePageInput(doc.id, 'p3', 'three'),
    ]);

    const deleted = await deleteDocumentPage(doc.id, 'p2');
    expect(deleted.remainingPages.map((p) => [p.id, p.order])).toEqual([
      ['p1', 0],
      ['p3', 1],
    ]);
    expect(deleted.summary.pageCount).toBe(2);

    const restored = await restoreDeletedPage(doc.id, deleted.deletedPage);
    expect(restored.pages.map((p) => [p.id, p.order])).toEqual([
      ['p1', 0],
      ['p2', 1],
      ['p3', 2],
    ]);
    expect(restored.summary.pageCount).toBe(3);
  });

  it('bulk updates pages and cascades deletes without orphan rows', async () => {
    const doc = await createDocument('Batch Filter');
    const added = await appendPagesToDocument(doc.id, [
      makePageInput(doc.id, 'p1', 'one'),
      makePageInput(doc.id, 'p2', 'two'),
    ]);

    const updated = added.pages.map((p) => ({
      ...p,
      filter: 'bw-clean' as const,
      processedBlob: new Blob([`proc-${p.id}`], { type: 'image/jpeg' }),
    }));
    const batchResult = await bulkUpdateDocumentPages(doc.id, updated);
    expect(batchResult.pages.every((p) => p.filter === 'bw-clean')).toBe(true);

    await deleteDocumentCascade(doc.id);
    expect(await getDocumentWithPages(doc.id)).toBeNull();
    expect(await db.pages.where('documentId').equals(doc.id).count()).toBe(0);
  });

  it('deletes multiple selected pages and reindexes remaining pages', async () => {
    const doc = await createDocument('Multi Select');
    await appendPagesToDocument(doc.id, [
      makePageInput(doc.id, 'p1', 'one'),
      makePageInput(doc.id, 'p2', 'two'),
      makePageInput(doc.id, 'p3', 'three'),
      makePageInput(doc.id, 'p4', 'four'),
    ]);

    const res = await deleteMultipleDocumentPages(doc.id, ['p1', 'p3']);
    expect(res.remainingPages.map((p) => [p.id, p.order])).toEqual([
      ['p2', 0],
      ['p4', 1],
    ]);
    expect(res.summary.pageCount).toBe(2);
  });

  it('saves, lists, and deletes signature templates', async () => {
    await saveSignatureItem({
      id: 's1',
      name: 'Paraf',
      dataUrl: 'data:image/png;base64,AAA=',
      aspectRatio: 2,
      createdAt: 100,
    });
    expect(await listSavedSignatures()).toHaveLength(1);
    await deleteSignatureItem('s1');
    expect(await listSavedSignatures()).toHaveLength(0);
  });

  it('duplicates a document and all its pages with independent IDs', async () => {
    const doc = await createDocument('Asli');
    await appendPagesToDocument(doc.id, [
      { ...makePageInput(doc.id, 'o1', 'one'), filter: 'magic-color', brightness: 12, contrast: 8 },
      { ...makePageInput(doc.id, 'o2', 'two'), filter: 'grayscale' },
    ]);

    const cloned = await duplicateDocument(doc.id);
    expect(cloned).not.toBeNull();
    expect(cloned!.id).not.toBe(doc.id);
    expect(cloned!.title).toBe('Asli (Salinan)');
    expect(cloned!.pageCount).toBe(2);

    const clonedData = await getDocumentWithPages(cloned!.id);
    expect(clonedData!.pages).toHaveLength(2);
    expect(clonedData!.pages[0].id).not.toBe('o1');
    expect(clonedData!.pages[0].brightness).toBe(12);
    expect(clonedData!.pages[0].contrast).toBe(8);
    expect(clonedData!.pages[1].filter).toBe('grayscale');

    await deleteDocumentCascade(cloned!.id);
    const originalStillThere = await getDocumentWithPages(doc.id);
    expect(originalStillThere!.pages).toHaveLength(2);
  });
});
