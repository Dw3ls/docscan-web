import Dexie, { type Table } from 'dexie';
import type { DocumentSummary, SavedSignature, StoredPage } from '../types/scanner';

export class DocScanDatabase extends Dexie {
  documents!: Table<DocumentSummary, string>;
  pages!: Table<StoredPage, string>;
  signatures!: Table<SavedSignature, string>;

  constructor() {
    super('docscan-web-db');
    this.version(1).stores({
      documents: 'id, updatedAt, createdAt',
      pages: 'id, documentId, [documentId+order]',
    });
    this.version(2).stores({
      documents: 'id, updatedAt, createdAt',
      pages: 'id, documentId, [documentId+order]',
      signatures: 'id, createdAt',
    });
  }
}

export const db = new DocScanDatabase();
