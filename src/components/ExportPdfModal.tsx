import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  Image as ImageIcon,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import {
  downloadBlobFile,
  exportPagesZip,
  exportSinglePageJpg,
} from '../services/imageExportService';
import {
  canSharePdf,
  downloadPdfBlob,
  sharePdfBlob,
} from '../services/pdfExportActions';
import { generateDocumentPdf } from '../services/pdfGenerator';
import type { PaperSize, ScannedPage } from '../types/scanner';
import {
  formatBytes,
  generateDefaultPdfFileName,
  sanitizePdfFileName,
} from '../utils/fileName';

const QUALITY_OPTIONS = [
  { value: 0.6, label: 'Ringan (0.6)', hint: 'Ukuran file kecil' },
  { value: 0.8, label: 'Standar (0.8)', hint: 'Seimbang & disarankan' },
  { value: 0.92, label: 'Tinggi (0.92)', hint: 'Detail teks maksimal' },
] as const;

const MAX_SIZE_OPTIONS = [
  { value: null, label: 'Tanpa Batas' },
  { value: 2 * 1024 * 1024, label: 'Maks 2 MB' },
  { value: 1024 * 1024, label: 'Maks 1 MB' },
  { value: 500 * 1024, label: 'Maks 500 KB' },
  { value: 300 * 1024, label: 'Maks 300 KB' },
] as const;

type ExportTab = 'pdf' | 'images';

interface ExportPdfModalProps {
  pages: ScannedPage[];
  documentTitle: string;
  onClose: () => void;
}

export function ExportPdfModal({ pages, documentTitle, onClose }: ExportPdfModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const initialName = useMemo(() => {
    const cleanTitle = documentTitle.trim();
    if (!cleanTitle || cleanTitle === 'Dokumen Baru') {
      return generateDefaultPdfFileName();
    }
    return sanitizePdfFileName(cleanTitle);
  }, [documentTitle]);

  const [exportTab, setExportTab] = useState<ExportTab>('pdf');
  const [fileNameInput, setFileNameInput] = useState(initialName);
  const [paperSize, setPaperSize] = useState<PaperSize>('a4');
  const [pageMargin, setPageMargin] = useState<'standard' | 'none'>('standard');
  const [showPageNumbers, setShowPageNumbers] = useState<boolean>(false);
  const [jpegQuality, setJpegQuality] = useState<number>(0.8);
  const [maxFileSizeBytes, setMaxFileSizeBytes] = useState<number | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: pages.length });
  const [generatedPdf, setGeneratedPdf] = useState<{ blob: Blob; fileName: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pdfUrl = useObjectUrl(generatedPdf?.blob ?? null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const invalidateGenerated = () => {
    setGeneratedPdf(null);
    setShowPreview(false);
    setShareFeedback(null);
    setErrorMessage(null);
  };

  const canShare = useMemo(() => {
    if (!generatedPdf) return false;
    return canSharePdf(generatedPdf.blob, generatedPdf.fileName);
  }, [generatedPdf]);

  const handleGeneratePdf = async () => {
    setIsGenerating(true);
    setErrorMessage(null);
    setShareFeedback(null);
    setProgress({ completed: 0, total: pages.length });

    const finalName = sanitizePdfFileName(fileNameInput);
    try {
      const blob = await generateDocumentPdf(
        pages,
        {
          fileName: finalName,
          paperSize,
          pageMargin,
          showPageNumbers,
          jpegQuality,
          maxFileSizeBytes,
        },
        (completed, total) => setProgress({ completed, total }),
      );
      setFileNameInput(finalName);
      setGeneratedPdf({ blob, fileName: finalName });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Gagal membuat file PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportImages = async () => {
    setIsGenerating(true);
    setErrorMessage(null);
    setProgress({ completed: 0, total: pages.length });
    const baseName = fileNameInput.replace(/\.pdf$/i, '').trim() || 'Scan';

    try {
      if (pages.length === 1) {
        const blob = await exportSinglePageJpg(pages[0], jpegQuality);
        setProgress({ completed: 1, total: 1 });
        downloadBlobFile(blob, `${baseName}.jpg`);
      } else {
        const blob = await exportPagesZip(pages, baseName, jpegQuality, (completed, total) =>
          setProgress({ completed, total }),
        );
        downloadBlobFile(blob, `${baseName}.zip`);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Gagal mengekspor gambar.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!generatedPdf) return;
    downloadPdfBlob(generatedPdf.blob, generatedPdf.fileName);
  };

  const handleShare = async () => {
    if (!generatedPdf) return;
    setErrorMessage(null);
    setShareFeedback(null);
    try {
      const result = await sharePdfBlob(generatedPdf.blob, generatedPdf.fileName);
      if (result === 'shared') {
        setShareFeedback('File PDF berhasil dibagikan.');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Gagal membagikan file PDF.');
    }
  };

  const exceedsTarget =
    Boolean(maxFileSizeBytes && generatedPdf && generatedPdf.blob.size > maxFileSizeBytes);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="export-pdf-title"
      onClose={onClose}
      className="m-auto max-h-[92dvh] w-[min(95vw,40rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <FileDown className="h-5 w-5 text-ink-muted" aria-hidden="true" />
          <h1 id="export-pdf-title" className="text-lg font-bold text-ink">
            Ekspor Dokumen
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          disabled={isGenerating}
          aria-label="Tutup dialog ekspor"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-mat hover:text-ink disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Mode tab PDF vs Gambar JPG/ZIP */}
      <div className="border-b border-line px-5 pt-3">
        <div role="tablist" aria-label="Format ekspor" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={exportTab === 'pdf'}
            onClick={() => {
              setExportTab('pdf');
              setErrorMessage(null);
            }}
            className={[
              'inline-flex min-h-11 items-center justify-center gap-2 border-b-2 text-sm font-semibold transition',
              exportTab === 'pdf'
                ? 'border-accent text-accent-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            ].join(' ')}
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            File PDF
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={exportTab === 'images'}
            onClick={() => {
              setExportTab('images');
              setErrorMessage(null);
            }}
            className={[
              'inline-flex min-h-11 items-center justify-center gap-2 border-b-2 text-sm font-semibold transition',
              exportTab === 'images'
                ? 'border-accent text-accent-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            ].join(' ')}
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            {pages.length > 1 ? 'Gambar ZIP' : 'Gambar JPG'}
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-danger-line bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-ink"
          >
            {errorMessage}
          </div>
        )}

        <div>
          <label
            htmlFor="pdf-filename-input"
            className="mb-1.5 block text-sm font-semibold text-ink"
          >
            Nama File
          </label>
          <input
            id="pdf-filename-input"
            type="text"
            autoFocus
            value={fileNameInput}
            onChange={(e) => {
              setFileNameInput(e.target.value);
              if (generatedPdf) invalidateGenerated();
            }}
            disabled={isGenerating}
            placeholder={generateDefaultPdfFileName()}
            className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted"
          />
          <p className="mt-1 text-xs text-ink-muted">
            <span className="font-mono tabular-nums">{pages.length}</span> halaman tanpa watermark.
          </p>
        </div>

        {exportTab === 'pdf' && (
          <>
            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-semibold text-ink">Tata Letak Kertas</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    { value: 'a4', label: 'A4', desc: 'Margin rapi 24 pt' },
                    { value: 'auto-fit', label: 'Auto-Fit', desc: 'Sesuai dimensi foto' },
                    {
                      value: 'ktp-a4',
                      label: 'Mode KTP / Kartu',
                      desc: '2 sisi di 1 halaman A4',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = paperSize === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setPaperSize(opt.value);
                        if (generatedPdf) invalidateGenerated();
                      }}
                      className={[
                        'flex min-h-12 flex-col items-start rounded-xl border p-3 text-left transition',
                        selected
                          ? 'border-accent bg-accent-soft text-accent-ink'
                          : 'border-line-strong bg-surface text-ink hover:bg-mat',
                      ].join(' ')}
                    >
                      <span className="text-sm font-bold">{opt.label}</span>
                      <span className="text-xs opacity-80">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {paperSize === 'a4' && (
              <fieldset disabled={isGenerating} className="space-y-2">
                <legend className="text-sm font-semibold text-ink">Margin Kertas A4</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: 'standard', label: 'Rapi (24 pt)' },
                      { value: 'none', label: 'Tanpa Margin' },
                    ] as const
                  ).map((opt) => {
                    const selected = pageMargin === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setPageMargin(opt.value);
                          if (generatedPdf) invalidateGenerated();
                        }}
                        className={[
                          'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition',
                          selected
                            ? 'border-accent bg-accent-soft text-accent-ink'
                            : 'border-line-strong bg-surface text-ink hover:bg-mat',
                        ].join(' ')}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-mat px-3.5 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={showPageNumbers}
                disabled={isGenerating}
                onChange={(e) => {
                  setShowPageNumbers(e.target.checked);
                  if (generatedPdf) invalidateGenerated();
                }}
                className="h-4 w-4 rounded border-line-strong accent-accent"
              />
              <span>Tampilkan nomor halaman (1 / {pages.length})</span>
            </label>

            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-semibold text-ink">
                Target Ukuran Maksimal PDF
              </legend>
              <div className="flex flex-wrap gap-2">
                {MAX_SIZE_OPTIONS.map((opt) => {
                  const selected = maxFileSizeBytes === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setMaxFileSizeBytes(opt.value);
                        if (generatedPdf) invalidateGenerated();
                      }}
                      className={[
                        'inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold transition',
                        selected
                          ? 'border-accent bg-accent text-on-accent'
                          : 'border-line-strong bg-surface text-ink hover:bg-mat',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {maxFileSizeBytes !== null && (
                <p className="text-xs text-ink-muted">
                  Kualitas dan resolusi disesuaikan otomatis agar hasil akhir tidak melebihi batas
                  yang dipilih.
                </p>
              )}
            </fieldset>
          </>
        )}

        <fieldset disabled={isGenerating} className="space-y-2">
          <legend className="text-sm font-semibold text-ink">
            {exportTab === 'pdf' && maxFileSizeBytes !== null
              ? 'Kualitas Awal JPEG'
              : 'Kualitas Kompresi JPEG'}
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {QUALITY_OPTIONS.map((opt) => {
              const selected = jpegQuality === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setJpegQuality(opt.value);
                    if (generatedPdf) invalidateGenerated();
                  }}
                  className={[
                    'flex min-h-12 flex-col items-start rounded-xl border px-3 py-2 text-left transition',
                    selected
                      ? 'border-accent bg-accent-soft text-accent-ink'
                      : 'border-line-strong bg-surface text-ink hover:bg-mat',
                  ].join(' ')}
                >
                  <span className="text-xs font-bold sm:text-sm">{opt.label}</span>
                  <span className="text-[11px] opacity-80">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {isGenerating && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-line bg-accent-soft p-3.5"
          >
            <div className="mb-2 flex items-center justify-between text-sm font-semibold text-accent-ink">
              <span>{exportTab === 'pdf' ? 'Menyusun & mengoptimasi PDF...' : 'Mengemas gambar...'}</span>
              <span className="font-mono tabular-nums">
                {progress.completed} / {progress.total}
              </span>
            </div>
            <progress
              className="docscan-progress"
              max={Math.max(1, progress.total)}
              value={progress.completed}
              aria-label="Progres ekspor"
            />
          </div>
        )}

        {exportTab === 'pdf' && generatedPdf && (
          <div className="space-y-3 rounded-xl border border-line bg-accent-soft p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-ink">PDF Siap Digunakan</p>
                <p className="text-xs text-ink-muted">
                  {generatedPdf.fileName} &bull; Ukuran:{' '}
                  <strong className="font-mono tabular-nums text-ink">
                    {formatBytes(generatedPdf.blob.size)}
                  </strong>
                </p>
                {exceedsTarget && (
                  <p className="mt-1 text-xs font-medium text-warn-ink">
                    Batas kompresi maksimal telah tercapai untuk jumlah halaman ini.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPreview((prev) => !prev)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-mat"
              >
                {showPreview ? (
                  <>
                    <EyeOff className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Tutup Pratinjau
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Pratinjau PDF
                  </>
                )}
              </button>
            </div>

            {showPreview && pdfUrl && (
              <div className="space-y-2 rounded-lg border border-line bg-surface p-2">
                <iframe
                  src={pdfUrl}
                  title={`Pratinjau ${generatedPdf.fileName}`}
                  className="hidden h-80 w-full rounded border border-line sm:block"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-mat px-3 py-2 text-xs text-ink-muted">
                  <span>Pratinjau tersemat tersedia di desktop. Di HP, buka di tab baru.</span>
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 font-semibold text-ink hover:bg-desk"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Buka PDF di Tab Baru
                  </a>
                </div>
              </div>
            )}

            {shareFeedback && (
              <p role="status" className="text-xs font-semibold text-accent-ink">
                {shareFeedback}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
              >
                <Download className="h-5 w-5" aria-hidden="true" />
                Unduh PDF
              </button>

              {canShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition hover:bg-mat"
                >
                  <Share2 className="h-5 w-5 text-ink-muted" aria-hidden="true" />
                  Bagikan
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {(exportTab === 'images' || !generatedPdf) && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isGenerating}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-mat disabled:opacity-50"
          >
            Batal
          </button>

          {exportTab === 'pdf' ? (
            <button
              type="button"
              onClick={() => void handleGeneratePdf()}
              disabled={isGenerating || pages.length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Membuat PDF...
                </>
              ) : (
                <>
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  Buat PDF
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleExportImages()}
              disabled={isGenerating || pages.length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Menyiapkan...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {pages.length > 1 ? `Unduh ZIP (${pages.length} JPG)` : 'Unduh JPG'}
                </>
              )}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
