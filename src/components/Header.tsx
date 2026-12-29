import { ArrowLeft, Check, FileText, Moon, Pencil, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ThemeMode } from '../hooks/useTheme';

interface HeaderProps {
  title: string;
  pageCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBack: () => void;
  onRename: (nextTitle: string) => void;
  onOpenOcr?: () => void;
}

export function Header({
  title,
  pageCount,
  theme,
  onToggleTheme,
  onBack,
  onRename,
  onOpenOcr,
}: HeaderProps) {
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
    <header className="sticky top-0 z-20 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke daftar dokumen"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:bg-mat"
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
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-accent bg-surface px-3 text-base font-semibold text-ink"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={commit}
                aria-label="Simpan judul dokumen"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-accent text-on-accent hover:bg-accent-hover"
              >
                <Check className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              aria-label={`Ubah judul dokumen: ${title}`}
              className="group flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-mat"
            >
              <h1 className="truncate text-base font-bold text-ink sm:text-lg">{title}</h1>
              <Pencil
                className="h-4 w-4 shrink-0 text-ink-muted group-hover:text-ink"
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {onOpenOcr && pageCount > 0 && (
            <button
              type="button"
              onClick={onOpenOcr}
              aria-label="Ekstrak teks OCR dari dokumen"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-mat sm:text-sm"
            >
              <FileText className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span className="hidden sm:inline">OCR</span>
            </button>
          )}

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

          <div className="hidden rounded-lg border border-line bg-mat px-2.5 py-2 font-mono text-xs font-semibold tabular-nums text-ink sm:block">
            {String(pageCount).padStart(2, '0')} hal
          </div>
        </div>
      </div>
    </header>
  );
}
