import {
  Copy,
  Download,
  FilePlus2,
  FileText,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DocumentSortBy } from '../hooks/useDocumentLibrary';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { createBackupArchive, restoreBackupArchive } from '../services/backupService';
import { downloadBlobFile } from '../services/imageExportService';
import type { DocumentSummary } from '../types/scanner';
import { formatRelativeDate } from '../utils/fileName';
import { ImageSourcePickerModal } from './ImageSourcePickerModal';

interface DocumentLibraryCardProps {
  doc: DocumentSummary;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onRequestDelete: (doc: DocumentSummary) => void;
}

function DocumentLibraryCard({
  doc,
  onOpen,
  onRename,
  onDuplicate,
  onRequestDelete,
}: DocumentLibraryCardProps) {
  const coverUrl = useObjectUrl(doc.coverThumbnailBlob);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(doc.title);

  useEffect(() => {
    setDraftTitle(doc.title);
  }, [doc.title]);

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    setIsRenaming(false);
    if (trimmed && trimmed !== doc.title) {
      onRename(doc.id, trimmed);
    } else {
      setDraftTitle(doc.title);
    }
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-teal-600/60">
      <button
        type="button"
        onClick={() => onOpen(doc.id)}
        className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-slate-100 focus-visible:outline-offset-[-2px]"
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={`Sampul dokumen ${doc.title}`}
            width={360}
            height={270}
            className="h-full w-full object-contain p-2"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-slate-400">
            <FileText className="h-10 w-10" aria-hidden="true" />
            <span className="text-xs font-medium">Kosong</span>
          </div>
        )}
        <span className="absolute right-2 bottom-2 rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-semibold text-white">
          {doc.pageCount} Hal.
        </span>
      </button>

      <div className="flex flex-1 flex-col justify-between gap-2 p-3">
        {isRenaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitRename();
            }}
            className="flex gap-1.5"
          >
            <label htmlFor={`rename-${doc.id}`} className="sr-only">
              Ubah nama dokumen
            </label>
            <input
              id={`rename-${doc.id}`}
              type="text"
              autoFocus
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDraftTitle(doc.title);
                  setIsRenaming(false);
                }
              }}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-teal-600 px-2.5 text-sm font-semibold text-slate-900"
            />
          </form>
        ) : (
          <button type="button" onClick={() => onOpen(doc.id)} className="min-w-0 text-left">
            <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">{doc.title}</h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Diperbarui {formatRelativeDate(doc.updatedAt)}
            </p>
          </button>
        )}

        <div className="flex items-center justify-end gap-1 border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setIsRenaming(true)}
            aria-label={`Ubah judul ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 active:bg-slate-200"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(doc.id)}
            aria-label={`Duplikat dokumen ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 active:bg-slate-200"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(doc)}
            aria-label={`Hapus dokumen ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-red-700 transition hover:bg-red-50 active:bg-red-100"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

interface DocumentLibraryViewProps {
  documents: DocumentSummary[];
  totalDocuments: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  sortBy: DocumentSortBy;
  onSortChange: (sort: DocumentSortBy) => void;
  isLoading: boolean;
  onOpenLiveCamera: () => void;
  onQuickScanFiles: (files: FileList, source: 'camera' | 'gallery' | 'pdf') => void;
  onOpenDocument: (documentId: string) => void;
  onRenameDocument: (documentId: string, title: string) => void;
  onDuplicateDocument: (documentId: string) => void;
  onDeleteDocument: (documentId: string) => void;
  onDocumentsRestored: () => void;
}

export function DocumentLibraryView({
  documents,
  totalDocuments,
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  isLoading,
  onOpenLiveCamera,
  onQuickScanFiles,
  onOpenDocument,
  onRenameDocument,
  onDuplicateDocument,
  onDeleteDocument,
  onDocumentsRestored,
}: DocumentLibraryViewProps) {
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [isSourcePickerOpen, setIsSourcePickerOpen] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (pendingDelete && !dialog.open) {
      dialog.showModal();
    } else if (!pendingDelete && dialog.open) {
      dialog.close();
    }
  }, [pendingDelete]);

  const handleQuickInput = (
    event: React.ChangeEvent<HTMLInputElement>,
    source: 'camera' | 'gallery' | 'pdf',
  ) => {
    const { files } = event.target;
    if (files && files.length > 0) {
      onQuickScanFiles(files, source);
    }
    event.target.value = '';
  };

  const handleBackup = async () => {
    setIsBackupBusy(true);
    setBackupStatus(null);
    try {
      const result = await createBackupArchive();
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      downloadBlobFile(result.blob, `DocScan_Backup_${stamp}.zip`);
      setBackupStatus({
        kind: 'ok',
        text: `Cadangan selesai (${result.docCount} dokumen, ${result.pageCount} halaman).`,
      });
    } catch (error) {
      setBackupStatus({
        kind: 'err',
        text: error instanceof Error ? error.message : 'Gagal membuat file cadangan.',
      });
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsBackupBusy(true);
    setBackupStatus(null);
    try {
      const result = await restoreBackupArchive(file);
      onDocumentsRestored();
      setBackupStatus({
        kind: 'ok',
        text: `Berhasil memulihkan ${result.importedDocs} dokumen (${result.importedPages} halaman).`,
      });
    } catch (error) {
      setBackupStatus({
        kind: 'err',
        text: error instanceof Error ? error.message : 'Gagal memulihkan file cadangan.',
      });
    } finally {
      setIsBackupBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.svg"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                DocScan Web
              </h1>
              <p className="text-xs text-slate-600">
                Pemindai dokumen PDF lokal, tanpa login &amp; tanpa watermark
              </p>
            </div>
          </div>

          {totalDocuments > 0 && (
            <button
              type="button"
              onClick={() => setIsSourcePickerOpen(true)}
              className="hidden min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 active:bg-teal-900 sm:inline-flex"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              Buat PDF
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {backupStatus && (
          <div
            role={backupStatus.kind === 'err' ? 'alert' : 'status'}
            className={[
              'rounded-xl border px-4 py-2.5 text-sm font-medium',
              backupStatus.kind === 'err'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-teal-200 bg-teal-50 text-teal-950',
            ].join(' ')}
          >
            {backupStatus.text}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <label htmlFor="search-documents" className="sr-only">
              Cari judul dokumen
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="search-documents"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari dokumen..."
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-slate-600 sm:text-sm">
              {totalDocuments} dokumen
            </span>
            {totalDocuments > 1 && (
              <>
                <label htmlFor="sort-documents" className="sr-only">
                  Urutkan dokumen
                </label>
                <select
                  id="sort-documents"
                  value={sortBy}
                  onChange={(e) => onSortChange(e.target.value as DocumentSortBy)}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                >
                  <option value="updated-desc">Terbaru</option>
                  <option value="updated-asc">Terlama</option>
                  <option value="title-asc">Judul A-Z</option>
                  <option value="pages-desc">Halaman Terbanyak</option>
                </select>
              </>
            )}
            {totalDocuments > 0 && (
              <button
                type="button"
                disabled={isBackupBusy}
                onClick={() => void handleBackup()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {isBackupBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4 text-teal-700" aria-hidden="true" />
                )}
                Cadangkan
              </button>
            )}
            <button
              type="button"
              disabled={isBackupBusy}
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Upload className="h-4 w-4 text-teal-700" aria-hidden="true" />
              Pulihkan
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : documents.length > 0 ? (
          <section
            aria-label="Daftar dokumen tersimpan"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
          >
            {documents.map((doc) => (
              <DocumentLibraryCard
                key={doc.id}
                doc={doc}
                onOpen={onOpenDocument}
                onRename={onRenameDocument}
                onDuplicate={onDuplicateDocument}
                onRequestDelete={setPendingDelete}
              />
            ))}
          </section>
        ) : searchQuery.trim() ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-12 text-center">
            <p className="text-base font-semibold text-slate-900">Dokumen tidak ditemukan</p>
            <p className="mt-1 text-sm text-slate-600">
              Tidak ada dokumen yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center sm:py-16">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <FileText className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Mulai Pindai Dokumen Pertama</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              Foto dokumen Anda diproses langsung di browser dan tersimpan otomatis di perangkat
              ini agar tetap aman dan bisa dibuka saat offline.
            </p>
            <p className="mt-2 hidden text-xs text-slate-500 sm:block">
              Tip desktop: seret file gambar/PDF ke layar ini atau tempel screenshot dengan Ctrl+V.
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setIsSourcePickerOpen(true)}
                className="inline-flex min-h-12 w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 active:bg-teal-900 sm:w-auto"
              >
                <FilePlus2 className="h-5 w-5" aria-hidden="true" />
                Buat PDF
              </button>
            </div>
          </div>
        )}
      </main>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleQuickInput(e, 'camera')}
        className="sr-only"
        aria-label="Input kamera cepat"
        tabIndex={-1}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => handleQuickInput(e, 'gallery')}
        className="sr-only"
        aria-label="Input galeri cepat"
        tabIndex={-1}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={(e) => handleQuickInput(e, 'pdf')}
        className="sr-only"
        aria-label="Input impor file PDF"
        tabIndex={-1}
      />
      <input
        ref={restoreInputRef}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => void handleRestoreFile(e)}
        className="sr-only"
        aria-label="Input file cadangan ZIP"
        tabIndex={-1}
      />

      {totalDocuments > 0 && (
        <div className="sticky bottom-0 z-20 border-t border-slate-200 bg-white pb-safe sm:hidden">
          <div className="px-3 pt-2.5">
            <button
              type="button"
              onClick={() => setIsSourcePickerOpen(true)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition hover:bg-teal-800 active:bg-teal-900"
            >
              <FilePlus2 className="h-5 w-5" aria-hidden="true" />
              Buat PDF
            </button>
          </div>
        </div>
      )}

      <ImageSourcePickerModal
        isOpen={isSourcePickerOpen}
        title="Buat PDF Baru"
        subtitle="Pilih sumber gambar dokumen"
        onClose={() => setIsSourcePickerOpen(false)}
        onSelectLiveCamera={onOpenLiveCamera}
        onSelectGallery={() => galleryInputRef.current?.click()}
        onSelectPdfImport={() => pdfInputRef.current?.click()}
        onSelectNativeCamera={() => cameraInputRef.current?.click()}
      />

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-doc-title"
        onClose={() => setPendingDelete(null)}
        className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl"
      >
        <h2 id="delete-doc-title" className="text-lg font-bold text-slate-900">
          Hapus dokumen ini?
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Dokumen <strong>{pendingDelete?.title}</strong> beserta seluruh{' '}
          <strong>{pendingDelete?.pageCount ?? 0} halaman</strong> di dalamnya akan dihapus permanen
          dari perangkat ini.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setPendingDelete(null)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              if (pendingDelete) {
                onDeleteDocument(pendingDelete.id);
              }
              setPendingDelete(null);
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
          >
            Hapus
          </button>
        </div>
      </dialog>
    </div>
  );
}
