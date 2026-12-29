import { db } from '../db/database';
import type {
  CropQuad,
  DocumentSummary,
  FilterMode,
  PageRotation,
  SavedSignature,
  SignaturePlacement,
  StoredPage,
} from '../types/scanner';
import { generateId } from '../utils/fileName';

interface BackupPageMeta {
  id: string;
  documentId: string;
  order: number;
  rotation: PageRotation;
  filter: FilterMode;
  cropQuad: CropQuad | null;
  signatures?: SignaturePlacement[];
  brightness?: number;
  contrast?: number;
  createdAt: number;
  originalPath: string;
  processedPath: string | null;
  thumbnailPath: string;
}

interface BackupDocumentMeta {
  id: string;
  title: string;
  pageCount: number;
  createdAt: number;
  updatedAt: number;
  coverThumbnailPath: string | null;
}

interface BackupManifest {
  version: 1;
  exportedAt: number;
  documents: BackupDocumentMeta[];
  pages: BackupPageMeta[];
  signatures: SavedSignature[];
}

export interface BackupResult {
  blob: Blob;
  docCount: number;
  pageCount: number;
}

export interface RestoreResult {
  importedDocs: number;
  importedPages: number;
}

async function blobToU8(blob: Blob): Promise<Uint8Array> {
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

export async function createBackupArchive(): Promise<BackupResult> {
  const { zipSync, strToU8 } = await import('fflate');
  const [documents, pages, signatures] = await Promise.all([
    db.documents.toArray(),
    db.pages.toArray(),
    db.signatures.toArray(),
  ]);

  const files: Record<string, Uint8Array> = {};
  const pageMetas: BackupPageMeta[] = [];
  const pageThumbPathByDocFirst = new Map<string, string>();

  const pagesByDoc = new Map<string, StoredPage[]>();
  for (const page of pages) {
    const list = pagesByDoc.get(page.documentId) ?? [];
    list.push(page);
    pagesByDoc.set(page.documentId, list);
  }

  for (const [docId, docPages] of pagesByDoc.entries()) {
    docPages.sort((a, b) => a.order - b.order);
    for (const page of docPages) {
      const originalPath = `blobs/${page.id}_orig.jpg`;
      files[originalPath] = await blobToU8(page.originalBlob);

      let processedPath: string | null = null;
      if (page.processedBlob) {
        processedPath = `blobs/${page.id}_proc.jpg`;
        files[processedPath] = await blobToU8(page.processedBlob);
      }

      const thumbnailPath = `blobs/${page.id}_thumb.jpg`;
      files[thumbnailPath] = await blobToU8(page.thumbnailBlob);

      if (!pageThumbPathByDocFirst.has(docId)) {
        pageThumbPathByDocFirst.set(docId, thumbnailPath);
      }

      pageMetas.push({
        id: page.id,
        documentId: page.documentId,
        order: page.order,
        rotation: page.rotation,
        filter: page.filter,
        cropQuad: page.cropQuad,
        signatures: page.signatures,
        brightness: page.brightness,
        contrast: page.contrast,
        createdAt: page.createdAt,
        originalPath,
        processedPath,
        thumbnailPath,
      });
    }
  }

  const documentMetas: BackupDocumentMeta[] = documents.map((doc) => ({
    id: doc.id,
    title: doc.title,
    pageCount: doc.pageCount,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    coverThumbnailPath: pageThumbPathByDocFirst.get(doc.id) ?? null,
  }));

  const manifest: BackupManifest = {
    version: 1,
    exportedAt: Date.now(),
    documents: documentMetas,
    pages: pageMetas,
    signatures,
  };

  files['manifest.json'] = strToU8(JSON.stringify(manifest));
  const zipped = zipSync(files, { level: 1 });
  return {
    blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
    docCount: documents.length,
    pageCount: pages.length,
  };
}

export async function restoreBackupArchive(file: File | Blob): Promise<RestoreResult> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const archive = unzipSync(rawBuffer);

  const manifestBytes = archive['manifest.json'];
  if (!manifestBytes) {
    throw new Error('File cadangan tidak valid: manifest.json tidak ditemukan.');
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  } catch {
    throw new Error('File cadangan rusak atau format JSON tidak valid.');
  }

  if (manifest.version !== 1 || !Array.isArray(manifest.documents) || !Array.isArray(manifest.pages)) {
    throw new Error('Versi format file cadangan tidak didukung.');
  }

  const existingDocIds = new Set(await db.documents.toCollection().primaryKeys());
  const existingPageIds = new Set(await db.pages.toCollection().primaryKeys());

  const docIdMap = new Map<string, string>();
  const pageThumbMap = new Map<string, Blob>();
  const pagesToInsert: StoredPage[] = [];
  const docsToInsert: DocumentSummary[] = [];

  for (const docMeta of manifest.documents) {
    const mappedDocId = existingDocIds.has(docMeta.id) ? generateId() : docMeta.id;
    docIdMap.set(docMeta.id, mappedDocId);
  }

  for (const pageMeta of manifest.pages) {
    const mappedDocId = docIdMap.get(pageMeta.documentId);
    if (!mappedDocId) continue;

    const origBytes = archive[pageMeta.originalPath];
    const thumbBytes = archive[pageMeta.thumbnailPath];
    if (!origBytes || !thumbBytes) continue;

    const mappedPageId = existingPageIds.has(pageMeta.id) ? generateId() : pageMeta.id;
    const originalBlob = new Blob([new Uint8Array(origBytes)], { type: 'image/jpeg' });
    const thumbnailBlob = new Blob([new Uint8Array(thumbBytes)], { type: 'image/jpeg' });
    const procBytes = pageMeta.processedPath ? archive[pageMeta.processedPath] : null;
    const processedBlob = procBytes
      ? new Blob([new Uint8Array(procBytes)], { type: 'image/jpeg' })
      : null;

    if (pageMeta.order === 0 || !pageThumbMap.has(mappedDocId)) {
      pageThumbMap.set(mappedDocId, thumbnailBlob);
    }

    pagesToInsert.push({
      id: mappedPageId,
      documentId: mappedDocId,
      order: pageMeta.order,
      originalBlob,
      processedBlob,
      thumbnailBlob,
      rotation: pageMeta.rotation,
      filter: pageMeta.filter,
      cropQuad: pageMeta.cropQuad,
      signatures: pageMeta.signatures,
      brightness: pageMeta.brightness,
      contrast: pageMeta.contrast,
      createdAt: pageMeta.createdAt,
    });
  }

  const pageCountByDoc = new Map<string, number>();
  for (const p of pagesToInsert) {
    pageCountByDoc.set(p.documentId, (pageCountByDoc.get(p.documentId) ?? 0) + 1);
  }

  for (const docMeta of manifest.documents) {
    const mappedDocId = docIdMap.get(docMeta.id);
    if (!mappedDocId) continue;
    const coverBlob =
      (docMeta.coverThumbnailPath && archive[docMeta.coverThumbnailPath]
        ? new Blob([new Uint8Array(archive[docMeta.coverThumbnailPath])], { type: 'image/jpeg' })
        : null) ??
      pageThumbMap.get(mappedDocId) ??
      null;

    docsToInsert.push({
      id: mappedDocId,
      title: docMeta.title,
      pageCount: pageCountByDoc.get(mappedDocId) ?? 0,
      coverThumbnailBlob: coverBlob,
      createdAt: docMeta.createdAt,
      updatedAt: docMeta.updatedAt,
    });
  }

  const sigsToInsert = Array.isArray(manifest.signatures) ? manifest.signatures : [];

  await db.transaction('rw', db.documents, db.pages, db.signatures, async () => {
    if (docsToInsert.length > 0) {
      await db.documents.bulkPut(docsToInsert);
    }
    if (pagesToInsert.length > 0) {
      await db.pages.bulkPut(pagesToInsert);
    }
    if (sigsToInsert.length > 0) {
      await db.signatures.bulkPut(sigsToInsert);
    }
  });

  return {
    importedDocs: docsToInsert.length,
    importedPages: pagesToInsert.length,
  };
}
