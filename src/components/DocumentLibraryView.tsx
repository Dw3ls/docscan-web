import {
  Copy,
  Download,
  FilePlus2,
  FileText,
  FileUp,
  ImagePlus,
  Loader2,
  Moon,
  Pencil,
  Search,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DocumentSortBy } from '../hooks/useDocumentLibrary';
import { useObjectUrl } from '../hooks/useObjectUrl';
import type { ThemeMode } from '../hooks/useTheme';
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
    <article className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-line-strong">
      <button
        type="button"
        onClick={() => onOpen(doc.id)}
        className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-mat p-4 focus-visible:outline-offset-[-2px]"
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={`Sampul dokumen ${doc.title}`}
            width={360}
            height={270}
            className="paper-sheet h-full w-auto max-w-full object-contain p-0.5"
          />
        ) : (
          <div className="paper-sheet flex aspect-[3/4] h-full flex-col items-center justify-center gap-1.5 text-slate-500">
            <FileText className="h-7 w-7" aria-hidden="true" />
            <span className="text-[11px] font-medium">Kosong</span>
          </div>
        )}
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded bg-ink/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-surface">
          {String(doc.pageCount).padStart(2, '0')} hal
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
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-accent bg-surface px-2.5 text-sm font-semibold text-ink"
            />
          </form>
        ) : (
          <button type="button" onClick={() => onOpen(doc.id)} className="min-w-0 text-left">
            <h3 className="truncate text-sm font-bold text-ink sm:text-[15px]">{doc.title}</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              {formatRelativeDate(doc.updatedAt)}
            </p>
          </button>
        )}

        <div className="flex items-center justify-end gap-0.5 border-t border-line pt-2">
          <button
            type="button"
            onClick={() => setIsRenaming(true)}
            aria-label={`Ubah judul ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted transition hover:bg-mat hover:text-ink"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(doc.id)}
            aria-label={`Duplikat dokumen ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted transition hover:bg-mat hover:text-ink"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(doc)}
            aria-label={`Hapus dokumen ${doc.title}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-danger-ink transition hover:bg-danger-soft"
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
  theme: ThemeMode;
  onToggleTheme: () => void;
  onTrySample: () => void;
  isLoadingSample?: boolean;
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
  theme,
  onToggleTheme,
  onTrySample,
  isLoadingSample = false,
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
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/favicon.svg"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl"
            />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold tracking-tight text-ink sm:text-xl">
                DocScan Web
              </h1>
              <p className="truncate text-xs text-ink-muted">
                Pemindai PDF lokal, tanpa login &amp; tanpa watermark
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition hover:bg-mat hover:text-ink"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {totalDocuments > 0 && (
              <button
                type="button"
                onClick={() => setIsSourcePickerOpen(true)}
                className="hidden min-h-11 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover sm:inline-flex"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                Buat PDF
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6 sm:py-7">
        {backupStatus && (
          <div
            role={backupStatus.kind === 'err' ? 'alert' : 'status'}
            className={[
              'rounded-xl border px-4 py-2.5 text-sm font-medium',
              backupStatus.kind === 'err'
                ? 'border-danger-line bg-danger-soft text-danger-ink'
                : 'border-line bg-accent-soft text-accent-ink',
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
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="search-documents"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari dokumen..."
              className="min-h-11 w-full rounded-xl border border-line-strong bg-surface pr-3 pl-10 text-sm text-ink placeholder:text-ink-muted"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-xs font-semibold tabular-nums text-ink-muted">
              {String(totalDocuments).padStart(2, '0')} dok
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
                  className="min-h-11 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink"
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
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-mat disabled:opacity-50"
              >
                {isBackupBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-ink-muted" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                )}
                Cadangkan
              </button>
            )}
            <button
              type="button"
              disabled={isBackupBusy}
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-mat disabled:opacity-50"
            >
              <Upload className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Pulihkan
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-56 animate-pulse rounded-xl border border-line bg-surface"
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
          <div className="rounded-xl border border-line bg-surface px-4 py-12 text-center">
            <p className="text-base font-semibold text-ink">Dokumen tidak ditemukan</p>
            <p className="mt-1 text-sm text-ink-muted">
              Tidak ada dokumen yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
            </p>
          </div>
        ) : (
          <section className="grid items-center gap-6 rounded-2xl border border-line bg-surface p-6 sm:p-8 md:grid-cols-[1.15fr_0.85fr] md:gap-8">
            <div className="text-left">
              <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                Pindai berkas langsung jadi PDF
              </h2>
              <p className="mt-2.5 max-w-md text-sm leading-relaxed text-ink-muted sm:text-[15px]">
                Luruskan foto dokumen miring, bersihkan bayangan, tambahkan tanda tangan, lalu
                ekspor PDF lokal di browser tanpa watermark.
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={() => setIsSourcePickerOpen(true)}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-on-accent transition hover:bg-accent-hover sm:w-auto"
                >
                  <FilePlus2 className="h-5 w-5" aria-hidden="true" />
                  Buat PDF
                </button>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink transition hover:bg-mat sm:text-sm"
                  >
                    <ImagePlus className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Galeri
                  </button>
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink transition hover:bg-mat sm:text-sm"
                  >
                    <FileUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Impor PDF
                  </button>
                </div>
              </div>

              <div className="mt-3">
                <button
                  type="button"
                  disabled={isLoadingSample}
                  onClick={onTrySample}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ink-muted underline underline-offset-4 transition hover:text-ink disabled:opacity-50"
                >
                  {isLoadingSample ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isLoadingSample ? 'Memuat contoh faktur...' : 'Coba dengan dokumen sampel'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              aria-label="Pilih foto atau seret file dokumen ke area ini"
              className="optical-frame group flex min-h-52 w-full flex-col items-center justify-center rounded-xl bg-mat p-6 text-center transition hover:bg-line/60"
            >
              <div className="paper-sheet flex w-36 flex-col gap-2.5 p-4 transition-transform group-hover:-translate-y-0.5">
                <div className="h-2.5 w-14 rounded-sm bg-slate-800" />
                <div className="h-1.5 w-full rounded-sm bg-slate-300" />
                <div className="h-1.5 w-11/12 rounded-sm bg-slate-300" />
                <div className="h-1.5 w-4/5 rounded-sm bg-slate-300" />
                <div className="mt-2 h-6 w-full rounded-sm border border-dashed border-slate-300 bg-slate-50" />
              </div>
              <span className="mt-4 text-xs font-semibold text-ink">
                Ketuk untuk pilih foto atau PDF
              </span>
              <span className="mt-0.5 hidden text-[11px] text-ink-muted sm:block">
                Desktop: seret file ke sini atau tempel Ctrl+V
              </span>
            </button>
          </section>
        )}
      </main>

      <footer className="mt-auto border-t border-line bg-surface/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-ink-muted sm:px-6">
          <span>100% diproses lokal di browser. Tidak ada berkas yang dikirim ke server.</span>
          <a
            href="https://github.com/Dw3ls/docscan-web"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline"
          >
            Kode Sumber (GitHub)
          </a>
        </div>
      </footer>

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
        <div className="sticky bottom-0 z-20 border-t border-line bg-surface pb-safe sm:hidden">
          <div className="px-3 pt-2.5">
            <button
              type="button"
              onClick={() => setIsSourcePickerOpen(true)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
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
        className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-surface p-5 text-ink shadow-xl"
      >
        <h2 id="delete-doc-title" className="text-lg font-bold text-ink">
          Hapus dokumen ini?
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          Dokumen <strong className="text-ink">{pendingDelete?.title}</strong> beserta seluruh{' '}
          <strong className="text-ink">{pendingDelete?.pageCount ?? 0} halaman</strong> di dalamnya
          akan dihapus permanen dari perangkat ini.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setPendingDelete(null)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-mat"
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
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-danger px-4 text-sm font-semibold text-white hover:bg-danger-hover"
          >
            Hapus
          </button>
        </div>
      </dialog>
    </div>
  );
}
