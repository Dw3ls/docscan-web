import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { StoredPage } from '../types/scanner';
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
  onAddMore,
}: PageGridProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleDragStart = (index: number) => {
    setDragIndex(index);
  };

  const handleDragOver = (event: React.DragEvent, index: number) => {
    event.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (targetIndex: number) => {
    if (dragIndex !== null && dragIndex !== targetIndex) {
      onReorder(dragIndex, targetIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
      {isImporting && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 rounded-xl border border-teal-200 bg-teal-50 p-3.5"
        >
          <div className="mb-2 flex items-center justify-between text-sm font-semibold text-teal-950">
            <span>Memproses gambar masuk...</span>
            <span>
              {importProgress.current} / {importProgress.total}
            </span>
          </div>
          <progress
            className="docscan-progress"
            max={Math.max(1, importProgress.total)}
            value={importProgress.current}
            aria-label="Progres impor gambar"
          />
        </div>
      )}

      <p className="mb-3 text-xs text-slate-600 sm:text-sm">
        Ketuk gambar untuk membuka editor <strong>Crop 4 sudut</strong> &amp; <strong>Filter</strong>.
        Gunakan tombol panah atau seret kartu untuk mengatur urutan halaman.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {pages.map((page, idx) => (
          <PageCard
            key={page.id}
            page={page}
            index={idx}
            totalPages={pages.length}
            isBusy={busyPageId === page.id}
            onEdit={onEditPage}
            onMovePrev={onMovePrev}
            onMoveNext={onMoveNext}
            onRotate={onRotatePage}
            onDelete={onDeletePage}
            draggable
            isDragging={dragIndex === idx}
            isDragOver={dragOverIndex === idx && dragIndex !== idx}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onDragEnd={handleDragEnd}
          />
        ))}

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
      </div>
    </section>
  );
}
