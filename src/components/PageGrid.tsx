import { CheckSquare, Loader2, Plus, RotateCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FILTER_OPTIONS, type FilterMode, type StoredPage } from '../types/scanner';
import { PageCard } from './PageCard';

interface PageGridProps {
  pages: StoredPage[];
  busyPageId: string | null;
  isImporting: boolean;
  importProgress: { current: number; total: number };
  onEditPage: (pageId: string) => void;
  onMovePrev: (pageId: string) => void;
  onMoveNext: (pageId: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onDeleteSelected: (pageIds: string[]) => Promise<void>;
  onRotateSelected: (pageIds: string[]) => Promise<void>;
  onApplyFilterSelected: (pageIds: string[], filter: FilterMode) => Promise<void>;
  onAddMore: () => void;
}

export function PageGrid({
  pages,
  busyPageId,
  isImporting,
  importProgress,
  onEditPage,
  onMovePrev,
  onMoveNext,
  onReorder,
  onRotatePage,
  onDeletePage,
  onDeleteSelected,
  onRotateSelected,
  onApplyFilterSelected,
  onAddMore,
}: PageGridProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [bulkFilter, setBulkFilter] = useState<FilterMode>('magic-color');

  const toggleSelect = (pageId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pageId)) next.delete(pageId);
      else next.add(pageId);
      return next;
    });
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === pages.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pages.map((p) => p.id)));
    }
  };

  const runBulk = async (action: () => Promise<void>) => {
    setIsBulkBusy(true);
    try {
      await action();
    } finally {
      setIsBulkBusy(false);
    }
  };

  const selectedArray = Array.from(selectedIds);

  return (
    <section className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
      {isImporting && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 rounded-xl border border-teal-200 bg-teal-50 p-3.5"
        >
          <div className="mb-2 flex items-center justify-between text-sm font-semibold text-teal-950">
            <span>Memproses gambar / PDF masuk...</span>
            <span>
              {importProgress.current} / {importProgress.total}
            </span>
          </div>
          <progress
            className="docscan-progress"
            max={Math.max(1, importProgress.total)}
            value={importProgress.current}
            aria-label="Progres impor"
          />
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600 sm:text-sm">
          {selectionMode
            ? `Pilih halaman untuk aksi massal (${selectedIds.size} dipilih).`
            : 'Ketuk gambar untuk membuka Crop, Filter, Tanda Tangan, & OCR.'}
        </p>

        {pages.length > 1 && (
          <button
            type="button"
            onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
            className={[
              'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition',
              selectionMode
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
            ].join(' ')}
          >
            <CheckSquare className="h-4 w-4" aria-hidden="true" />
            {selectionMode ? 'Selesai Pilih' : 'Pilih Banyak'}
          </button>
        )}
      </div>

      {selectionMode && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3">
          <button
            type="button"
            disabled={isBulkBusy}
            onClick={toggleSelectAll}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {selectedIds.size === pages.length ? 'Batal Semua' : 'Pilih Semua'}
          </button>

          <button
            type="button"
            disabled={isBulkBusy || selectedArray.length === 0}
            onClick={() =>
              void runBulk(async () => {
                await onRotateSelected(selectedArray);
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            Putar ({selectedArray.length})
          </button>

          <div className="flex items-center gap-1.5">
            <label htmlFor="bulk-filter-select" className="sr-only">
              Filter massal
            </label>
            <select
              id="bulk-filter-select"
              value={bulkFilter}
              disabled={isBulkBusy}
              onChange={(e) => setBulkFilter(e.target.value as FilterMode)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
            >
              {FILTER_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isBulkBusy || selectedArray.length === 0}
              onClick={() =>
                void runBulk(async () => {
                  await onApplyFilterSelected(selectedArray, bulkFilter);
                })
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Terapkan Filter
            </button>
          </div>

          <button
            type="button"
            disabled={isBulkBusy || selectedArray.length === 0}
            onClick={() =>
              void runBulk(async () => {
                await onDeleteSelected(selectedArray);
                exitSelection();
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Hapus ({selectedArray.length})
          </button>

          {isBulkBusy && (
            <Loader2
              className="h-5 w-5 animate-spin text-teal-700"
              aria-label="Memproses aksi massal"
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {pages.map((page, idx) => (
          <PageCard
            key={page.id}
            page={page}
            index={idx}
            totalPages={pages.length}
            isBusy={busyPageId === page.id}
            selectionMode={selectionMode}
            isSelected={selectedIds.has(page.id)}
            onToggleSelect={toggleSelect}
            onEdit={onEditPage}
            onMovePrev={onMovePrev}
            onMoveNext={onMoveNext}
            onRotate={onRotatePage}
            onDelete={onDeletePage}
            draggable
            isDragging={dragIndex === idx}
            isDragOver={dragOverIndex === idx && dragIndex !== idx}
            onDragStart={() => setDragIndex(idx)}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverIndex !== idx) setDragOverIndex(idx);
            }}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== idx) {
                onReorder(dragIndex, idx);
              }
              setDragIndex(null);
              setDragOverIndex(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setDragOverIndex(null);
            }}
          />
        ))}

        {!selectionMode && (
          <button
            type="button"
            onClick={onAddMore}
            disabled={isImporting}
            className="flex aspect-[3/4] min-h-44 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white/70 p-4 text-center text-sm font-semibold text-slate-700 transition hover:border-teal-600 hover:bg-teal-50/60 hover:text-teal-800 disabled:opacity-60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-teal-700">
              <Plus className="h-6 w-6" aria-hidden="true" />
            </span>
            <span>Tambah Halaman</span>
          </button>
        )}
      </div>
    </section>
  );
}
