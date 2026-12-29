import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crop,
  Loader2,
  PenTool,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { FILTER_OPTIONS, type StoredPage } from '../types/scanner';

interface PageCardProps {
  page: StoredPage;
  index: number;
  totalPages: number;
  isBusy: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (pageId: string) => void;
  onEdit: (pageId: string) => void;
  onMovePrev: (pageId: string) => void;
  onMoveNext: (pageId: string) => void;
  onRotate: (pageId: string) => void;
  onDelete: (pageId: string) => void;
  draggable?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragStart?: (index: number) => void;
  onDragOver?: (event: React.DragEvent, index: number) => void;
  onDrop?: (index: number) => void;
  onDragEnd?: () => void;
}

export function PageCard({
  page,
  index,
  totalPages,
  isBusy,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onEdit,
  onMovePrev,
  onMoveNext,
  onRotate,
  onDelete,
  draggable,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: PageCardProps) {
  const previewBlob = page.thumbnailBlob ?? page.processedBlob ?? page.originalBlob;
  const previewUrl = useObjectUrl(previewBlob);
  const filterMeta = FILTER_OPTIONS.find((f) => f.value === page.filter);
  const hasSignatures = (page.signatures?.length ?? 0) > 0;

  return (
    <article
      draggable={draggable && !isBusy && !selectionMode}
      onDragStart={() => onDragStart?.(index)}
      onDragOver={(e) => onDragOver?.(e, index)}
      onDrop={() => onDrop?.(index)}
      onDragEnd={() => onDragEnd?.()}
      className={[
        'flex flex-col overflow-hidden rounded-xl border bg-surface transition-colors',
        isDragging ? 'opacity-50' : 'opacity-100',
        isSelected || isDragOver
          ? 'border-accent ring-2 ring-accent/35'
          : 'border-line',
      ].join(' ')}
    >
      <div className="relative bg-mat p-2.5 sm:p-3">
        <button
          type="button"
          onClick={() => (selectionMode ? onToggleSelect?.(page.id) : onEdit(page.id))}
          disabled={isBusy}
          aria-pressed={selectionMode ? isSelected : undefined}
          aria-label={
            selectionMode
              ? `${isSelected ? 'Batalkan pilihan' : 'Pilih'} halaman ${index + 1}`
              : `Edit halaman ${index + 1} (crop, rotasi, filter, tanda tangan)`
          }
          className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden focus-visible:outline-offset-[-2px] disabled:opacity-60"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Pratinjau halaman ${index + 1}`}
              width={360}
              height={480}
              className="paper-sheet h-full w-auto max-w-full object-contain p-0.5"
            />
          ) : (
            <div className="paper-sheet flex h-full w-full items-center justify-center text-xs text-slate-500">
              Memuat...
            </div>
          )}
        </button>

        <span className="pointer-events-none absolute top-2 left-2 rounded bg-ink/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-surface">
          {String(index + 1).padStart(2, '0')}
        </span>

        {selectionMode && (
          <span
            aria-hidden="true"
            className={[
              'pointer-events-none absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border-2 transition',
              isSelected
                ? 'border-accent bg-accent text-on-accent'
                : 'border-line-strong bg-surface/95 text-transparent',
            ].join(' ')}
          >
            <Check className="h-4 w-4" />
          </span>
        )}

        <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1">
          {hasSignatures && (
            <span
              title="Ada tanda tangan"
              className="inline-flex items-center rounded bg-ink/90 px-1.5 py-0.5 text-[11px] font-semibold text-surface"
            >
              <PenTool className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {page.cropQuad && (
            <span
              title="Sudah di-crop perspektif"
              className="inline-flex items-center rounded bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-on-accent"
            >
              <Crop className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {page.filter !== 'original' && filterMeta && (
            <span className="rounded bg-ink/85 px-1.5 py-0.5 text-[11px] font-semibold text-surface">
              {filterMeta.shortLabel}
            </span>
          )}
        </div>

        {isBusy && (
          <div className="absolute inset-0 flex items-center justify-center bg-surface/75">
            <Loader2 className="h-7 w-7 animate-spin text-accent" aria-label="Memproses halaman" />
          </div>
        )}
      </div>

      {!selectionMode && (
        <div className="grid grid-cols-4 border-t border-line bg-surface">
          <button
            type="button"
            onClick={() => onMovePrev(page.id)}
            disabled={isBusy || index === 0}
            aria-label={`Geser halaman ${index + 1} ke kiri`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-line text-ink-muted transition hover:bg-mat hover:text-ink disabled:opacity-35"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onMoveNext(page.id)}
            disabled={isBusy || index === totalPages - 1}
            aria-label={`Geser halaman ${index + 1} ke kanan`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-line text-ink-muted transition hover:bg-mat hover:text-ink disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onRotate(page.id)}
            disabled={isBusy}
            aria-label={`Putar halaman ${index + 1} 90 derajat`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-line text-ink-muted transition hover:bg-mat hover:text-ink disabled:opacity-35"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(page.id)}
            disabled={isBusy}
            aria-label={`Hapus halaman ${index + 1}`}
            className="flex min-h-11 min-w-11 items-center justify-center text-danger-ink transition hover:bg-danger-soft disabled:opacity-35"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}
