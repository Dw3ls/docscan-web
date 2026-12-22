import Dexie, { type Table } from 'dexie';
import type { DocumentSummary, StoredPage } from '../types/scanner';

export class DocScanDatabase extends Dexie {
  documents!: Table<DocumentSummary, string>;
  pages!: Table<StoredPage, string>;

  constructor() {
    super('docscan-web-db');
    this.version(1).stores({
      documents: 'id, updatedAt, createdAt',
      pages: 'id, documentId, [documentId+order]',
    });
  }
}

export const db = new DocScanDatabase();
