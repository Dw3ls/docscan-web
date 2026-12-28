import { ArrowLeft, Check, FileText, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface HeaderProps {
  title: string;
  pageCount: number;
  onBack: () => void;
  onRename: (nextTitle: string) => void;
  onOpenOcr?: () => void;
}

export function Header({ title, pageCount, onBack, onRename, onOpenOcr }: HeaderProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(title);
  }, [title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const commit = () => {
    const trimmed = draft.trim();
    setIsEditing(false);
    if (trimmed && trimmed !== title) {
      onRename(trimmed);
    } else {
      setDraft(title);
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke daftar dokumen"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 transition hover:bg-slate-100 active:bg-slate-200"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          {isEditing ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <label htmlFor="doc-title-input" className="sr-only">
                Judul dokumen
              </label>
              <input
                id="doc-title-input"
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setDraft(title);
                    setIsEditing(false);
                  }
                }}
                maxLength={80}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-teal-600 bg-white px-3 text-base font-semibold text-slate-900"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={commit}
                aria-label="Simpan judul dokumen"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white hover:bg-teal-800"
              >
                <Check className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              aria-label={`Ubah judul dokumen: ${title}`}
              className="group flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-slate-100"
            >
              <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">{title}</h1>
              <Pencil
                className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-teal-700"
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onOpenOcr && pageCount > 0 && (
            <button
              type="button"
              onClick={onOpenOcr}
              aria-label="Ekstrak teks OCR dari dokumen"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 sm:text-sm"
            >
              <FileText className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span className="hidden sm:inline">OCR</span>
            </button>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 sm:px-3 sm:text-sm">
            {pageCount} Hal.
          </div>
        </div>
      </div>
    </header>
  );
}
