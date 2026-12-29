import { Check, Copy, Download, FileText, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downloadBlobFile } from '../services/imageExportService';
import {
  recognizeMultiplePagesText,
  type OcrLanguage,
  type OcrProgressInfo,
} from '../services/ocrService';
import type { ScannedPage } from '../types/scanner';

interface OcrModalProps {
  pages: ScannedPage[];
  documentTitle: string;
  initialScope?: 'single' | 'all';
  singlePageIndex?: number;
  onClose: () => void;
}

export function OcrModal({
  pages,
  documentTitle,
  initialScope = 'all',
  singlePageIndex = 0,
  onClose,
}: OcrModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [scope, setScope] = useState<'single' | 'all'>(initialScope);
  const [lang, setLang] = useState<OcrLanguage>('ind+eng');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<OcrProgressInfo>({
    page: 1,
    totalPages: 1,
    progress: 0,
    status: 'Menyiapkan...',
  });
  const [resultText, setResultText] = useState('');
  const [hasResult, setHasResult] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const targetPages =
    scope === 'single' && pages[singlePageIndex] ? [pages[singlePageIndex]] : pages;

  const handleRunOcr = async () => {
    if (targetPages.length === 0) return;
    setIsRunning(true);
    setErrorMessage(null);
    setCopied(false);
    setProgress({
      page: 1,
      totalPages: targetPages.length,
      progress: 0,
      status: 'Memuat mesin OCR lokal...',
    });

    try {
      const text = await recognizeMultiplePagesText(targetPages, lang, (info) => {
        setProgress(info);
      });
      setResultText(text);
      setHasResult(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal membaca teks. Pastikan koneksi aktif saat pertama kali mengunduh data bahasa OCR.',
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(resultText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage('Browser menolak akses clipboard. Silakan salin teks secara manual.');
    }
  };

  const handleDownloadTxt = () => {
    const safeName = (documentTitle.trim() || 'Hasil_OCR').replace(/[<>:"/\\|?*]/g, '');
    const blob = new Blob([resultText], { type: 'text/plain;charset=utf-8' });
    downloadBlobFile(blob, `${safeName}.txt`);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ocr-modal-title"
      onClose={onClose}
      className="m-auto max-h-[92dvh] w-[min(95vw,38rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <FileText className="h-5 w-5 text-ink-muted" aria-hidden="true" />
          <h1 id="ocr-modal-title" className="text-lg font-bold text-ink">
            Ekstrak Teks (OCR Lokal)
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          disabled={isRunning}
          aria-label="Tutup dialog OCR"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-mat hover:text-ink disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-ink-muted">
          Pembacaan teks berjalan 100% lokal di perangkat Anda (Tesseract.js Web Worker). Saat
          pertama kali dijalankan, model bahasa diunduh sekali lalu di-cache oleh browser.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-danger-line bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-ink"
          >
            {errorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ocr-lang" className="mb-1 block text-xs font-semibold text-ink-muted">
              Bahasa Dokumen
            </label>
            <select
              id="ocr-lang"
              value={lang}
              disabled={isRunning}
              onChange={(e) => setLang(e.target.value as OcrLanguage)}
              className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
            >
              <option value="ind+eng">Indonesia + Inggris</option>
              <option value="ind">Indonesia</option>
              <option value="eng">Inggris</option>
            </select>
          </div>

          {pages.length > 1 && (
            <div>
              <label htmlFor="ocr-scope" className="mb-1 block text-xs font-semibold text-ink-muted">
                Cakupan Halaman
              </label>
              <select
                id="ocr-scope"
                value={scope}
                disabled={isRunning}
                onChange={(e) => setScope(e.target.value as 'single' | 'all')}
                className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
              >
                <option value="all">Semua Halaman ({pages.length})</option>
                <option value="single">Halaman {singlePageIndex + 1} saja</option>
              </select>
            </div>
          )}
        </div>

        {isRunning && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-line bg-accent-soft p-3.5"
          >
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-accent-ink sm:text-sm">
              <span>
                {progress.status} (Hal. {progress.page}/{progress.totalPages})
              </span>
              <span className="font-mono tabular-nums">{Math.round(progress.progress * 100)}%</span>
            </div>
            <progress
              className="docscan-progress"
              max={1}
              value={progress.progress}
              aria-label="Progres ekstraksi teks OCR"
            />
          </div>
        )}

        {hasResult && (
          <div className="space-y-2">
            <label
              htmlFor="ocr-output"
              className="block text-sm font-semibold text-ink"
            >
              Hasil Teks (dapat diedit)
            </label>
            <textarea
              id="ocr-output"
              value={resultText}
              onChange={(e) => setResultText(e.target.value)}
              rows={9}
              placeholder="(Tidak ada teks terdeteksi)"
              className="w-full rounded-xl border border-line-strong bg-surface p-3 text-sm leading-relaxed text-ink placeholder:text-ink-muted"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!resultText.trim()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Salin Teks
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                disabled={!resultText.trim()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-mat disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                Unduh .txt
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          disabled={isRunning}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-mat disabled:opacity-50"
        >
          Tutup
        </button>

        <button
          type="button"
          onClick={() => void handleRunOcr()}
          disabled={isRunning || targetPages.length === 0}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Memproses...
            </>
          ) : (
            <>
              <FileText className="h-4 w-4" aria-hidden="true" />
              {hasResult ? 'Ekstrak Ulang' : 'Mulai Ekstrak Teks'}
            </>
          )}
        </button>
      </div>
    </dialog>
  );
}
