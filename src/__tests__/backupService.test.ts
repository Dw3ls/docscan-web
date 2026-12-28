import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/database';
import {
  appendPagesToDocument,
  createDocument,
  listDocuments,
  listSavedSignatures,
  saveSignatureItem,
} from '../db/documentRepository';
import { createBackupArchive, restoreBackupArchive } from '../services/backupService';

describe('backupService (ZIP export & restore)', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.documents, db.pages, db.signatures, async () => {
      await db.pages.clear();
      await db.documents.clear();
      await db.signatures.clear();
    });
  });

  it('round-trips documents, pages, and saved signatures across a cleared database', async () => {
    const doc = await createDocument('Ijazah Backup');
    await appendPagesToDocument(doc.id, [
      {
        id: 'pg-1',
        documentId: doc.id,
        originalBlob: new Blob(['orig-data-1'], { type: 'image/jpeg' }),
        processedBlob: new Blob(['proc-data-1'], { type: 'image/jpeg' }),
        thumbnailBlob: new Blob(['thumb-data-1'], { type: 'image/jpeg' }),
        rotation: 90,
        filter: 'magic-color',
        cropQuad: null,
        signatures: [],
        createdAt: 1000,
      },
    ]);
    await saveSignatureItem({
      id: 'sig-1',
      name: 'TTD Utama',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      aspectRatio: 2.5,
      createdAt: 2000,
    });

    const backup = await createBackupArchive();
    expect(backup.docCount).toBe(1);
    expect(backup.pageCount).toBe(1);

    await db.transaction('rw', db.documents, db.pages, db.signatures, async () => {
      await db.pages.clear();
      await db.documents.clear();
      await db.signatures.clear();
    });

    const restored = await restoreBackupArchive(backup.blob);
    expect(restored.importedDocs).toBe(1);
    expect(restored.importedPages).toBe(1);

    const docs = await listDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe('Ijazah Backup');
    expect(docs[0].pageCount).toBe(1);

    const sigs = await listSavedSignatures();
    expect(sigs).toHaveLength(1);
    expect(sigs[0].name).toBe('TTD Utama');
  });

  it('restores additively by remapping colliding document IDs', async () => {
    const doc = await createDocument('Asli');
    await appendPagesToDocument(doc.id, [
      {
        id: 'pg-dup',
        documentId: doc.id,
        originalBlob: new Blob(['orig'], { type: 'image/jpeg' }),
        processedBlob: null,
        thumbnailBlob: new Blob(['thumb'], { type: 'image/jpeg' }),
        rotation: 0,
        filter: 'original',
        cropQuad: null,
        signatures: [],
        createdAt: 1000,
      },
    ]);

    const backup = await createBackupArchive();
    const restored = await restoreBackupArchive(backup.blob);
    expect(restored.importedDocs).toBe(1);

    const docs = await listDocuments();
    expect(docs).toHaveLength(2);
    const totalPages = await db.pages.count();
    expect(totalPages).toBe(2);
  });
});
