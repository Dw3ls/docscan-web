import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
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

  const [fileNameInput, setFileNameInput] = useState(initialName);
  const [paperSize, setPaperSize] = useState<PaperSize>('a4');
  const [jpegQuality, setJpegQuality] = useState<number>(0.8);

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

  // Reset hasil PDF lama saat opsi berubah agar ukuran dan pratinjau selalu akurat.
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

  const handleGenerate = async () => {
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
          jpegQuality,
        },
        (completed, total) => setProgress({ completed, total }),
      );
      setFileNameInput(finalName);
      setGeneratedPdf({ blob, fileName: finalName });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal membuat file PDF.',
      );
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
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal membagikan file PDF.',
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="export-pdf-title"
      onClose={onClose}
      className="m-auto max-h-[92dvh] w-[min(95vw,38rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <FileDown className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h1 id="export-pdf-title" className="text-lg font-bold text-slate-900">
            Ekspor ke PDF
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          disabled={isGenerating}
          aria-label="Tutup dialog ekspor PDF"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-5">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900"
          >
            {errorMessage}
          </div>
        )}

        <div>
          <label
            htmlFor="pdf-filename-input"
            className="mb-1.5 block text-sm font-semibold text-slate-900"
          >
            Nama File PDF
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
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900"
          />
          <p className="mt-1 text-xs text-slate-600">
            Total {pages.length} halaman akan digabung tanpa watermark.
          </p>
        </div>

        <fieldset disabled={isGenerating} className="space-y-2">
          <legend className="text-sm font-semibold text-slate-900">Ukuran Kertas</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { value: 'a4', label: 'A4', desc: 'Margin rapi 24 pt' },
                { value: 'auto-fit', label: 'Auto-Fit', desc: 'Sesuai dimensi foto' },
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
                      ? 'border-teal-700 bg-teal-50 text-teal-950'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
                  ].join(' ')}
                >
                  <span className="text-sm font-bold">{opt.label}</span>
                  <span className="text-xs text-slate-600">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset disabled={isGenerating} className="space-y-2">
          <legend className="text-sm font-semibold text-slate-900">Kualitas Kompresi JPEG</legend>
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
                      ? 'border-teal-700 bg-teal-50 text-teal-950'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
                  ].join(' ')}
                >
                  <span className="text-xs font-bold sm:text-sm">{opt.label}</span>
                  <span className="text-[11px] text-slate-600">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {isGenerating && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-teal-200 bg-teal-50 p-3.5"
          >
            <div className="mb-2 flex items-center justify-between text-sm font-semibold text-teal-950">
              <span>Menyusun PDF...</span>
              <span>
                Halaman {progress.completed} / {progress.total}
              </span>
            </div>
            <progress
              className="docscan-progress"
              max={Math.max(1, progress.total)}
              value={progress.completed}
              aria-label="Progres pembuatan PDF"
            />
          </div>
        )}

        {generatedPdf && (
          <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">PDF Siap Digunakan</p>
                <p className="text-xs text-slate-700">
                  {generatedPdf.fileName} &bull; Ukuran:{' '}
                  <strong>{formatBytes(generatedPdf.blob.size)}</strong>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowPreview((prev) => !prev)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {showPreview ? (
                  <>
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    Tutup Pratinjau
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    Pratinjau PDF
                  </>
                )}
              </button>
            </div>

            {showPreview && pdfUrl && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
                <iframe
                  src={pdfUrl}
                  title={`Pratinjau ${generatedPdf.fileName}`}
                  className="hidden h-80 w-full rounded border border-slate-200 sm:block"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <span>Pratinjau tersemat tersedia di desktop. Di HP, buka di tab baru.</span>
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3 font-semibold text-teal-800 hover:bg-teal-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Buka PDF di Tab Baru
                  </a>
                </div>
              </div>
            )}

            {shareFeedback && (
              <p role="status" className="text-xs font-semibold text-teal-800">
                {shareFeedback}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition hover:bg-teal-800 active:bg-teal-900"
              >
                <Download className="h-5 w-5" aria-hidden="true" />
                Unduh PDF
              </button>

              {canShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-teal-700 bg-white px-4 text-sm font-semibold text-teal-900 transition hover:bg-teal-50"
                >
                  <Share2 className="h-5 w-5" aria-hidden="true" />
                  Bagikan
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {!generatedPdf && (
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isGenerating}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Batal
          </button>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || pages.length === 0}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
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
        </div>
      )}
    </dialog>
  );
}
