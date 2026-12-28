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
        'flex flex-col overflow-hidden rounded-xl border bg-white transition',
        isDragging ? 'opacity-50' : 'opacity-100',
        isSelected || isDragOver
          ? 'border-teal-600 ring-2 ring-teal-600/35'
          : 'border-slate-200',
      ].join(' ')}
    >
      <div className="relative bg-slate-100">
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
          className="block aspect-[3/4] w-full overflow-hidden bg-slate-200/70 focus-visible:outline-offset-[-2px] disabled:opacity-60"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Pratinjau halaman ${index + 1}`}
              width={360}
              height={480}
              className="h-full w-full object-contain p-1.5"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-slate-500">
              Memuat...
            </div>
          )}
        </button>

        <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-slate-900/85 px-2 py-0.5 text-xs font-bold text-white">
          Hal. {index + 1}
        </span>

        {selectionMode && (
          <span
            aria-hidden="true"
            className={[
              'pointer-events-none absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border-2 transition',
              isSelected
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-400 bg-white/90 text-transparent',
            ].join(' ')}
          >
            <Check className="h-4 w-4" />
          </span>
        )}

        <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1">
          {hasSignatures && (
            <span
              title="Ada tanda tangan"
              className="inline-flex items-center rounded-md bg-slate-900/85 px-1.5 py-0.5 text-[11px] font-semibold text-white"
            >
              <PenTool className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {page.cropQuad && (
            <span
              title="Sudah di-crop perspektif"
              className="inline-flex items-center gap-1 rounded-md bg-teal-700/90 px-1.5 py-0.5 text-[11px] font-semibold text-white"
            >
              <Crop className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {page.filter !== 'original' && filterMeta && (
            <span className="rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
              {filterMeta.shortLabel}
            </span>
          )}
        </div>

        {isBusy && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/75">
            <Loader2 className="h-7 w-7 animate-spin text-teal-700" aria-label="Memproses halaman" />
          </div>
        )}
      </div>

      {!selectionMode && (
        <div className="grid grid-cols-4 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => onMovePrev(page.id)}
            disabled={isBusy || index === 0}
            aria-label={`Geser halaman ${index + 1} ke kiri`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-slate-100 text-slate-700 transition hover:bg-slate-100 active:bg-slate-200 disabled:text-slate-300"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onMoveNext(page.id)}
            disabled={isBusy || index === totalPages - 1}
            aria-label={`Geser halaman ${index + 1} ke kanan`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-slate-100 text-slate-700 transition hover:bg-slate-100 active:bg-slate-200 disabled:text-slate-300"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onRotate(page.id)}
            disabled={isBusy}
            aria-label={`Putar halaman ${index + 1} 90 derajat`}
            className="flex min-h-11 min-w-11 items-center justify-center border-r border-slate-100 text-slate-700 transition hover:bg-slate-100 active:bg-slate-200 disabled:text-slate-300"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(page.id)}
            disabled={isBusy}
            aria-label={`Hapus halaman ${index + 1}`}
            className="flex min-h-11 min-w-11 items-center justify-center text-red-700 transition hover:bg-red-50 active:bg-red-100 disabled:text-slate-300"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}
