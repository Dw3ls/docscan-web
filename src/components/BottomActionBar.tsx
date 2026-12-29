import { FileDown, Plus } from 'lucide-react';
import type { RefObject } from 'react';

interface BottomActionBarProps {
  pageCount: number;
  isBusy: boolean;
  cameraInputRef: RefObject<HTMLInputElement | null>;
  galleryInputRef: RefObject<HTMLInputElement | null>;
  pdfInputRef: RefObject<HTMLInputElement | null>;
  onFilesSelected: (files: FileList, source: 'camera' | 'gallery' | 'pdf') => void;
  onOpenAddPage: () => void;
  onOpenExport: () => void;
}

export function BottomActionBar({
  pageCount,
  isBusy,
  cameraInputRef,
  galleryInputRef,
  pdfInputRef,
  onFilesSelected,
  onOpenAddPage,
  onOpenExport,
}: BottomActionBarProps) {
  const handleInputChange = (
    event: React.ChangeEvent<HTMLInputElement>,
    source: 'camera' | 'gallery' | 'pdf',
  ) => {
    const { files } = event.target;
    if (files && files.length > 0) {
      onFilesSelected(files, source);
    }
    event.target.value = '';
  };

  return (
    <div className="sticky bottom-0 z-20 border-t border-line bg-surface pb-safe">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleInputChange(e, 'camera')}
        className="sr-only"
        aria-label="Input kamera belakang"
        tabIndex={-1}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => handleInputChange(e, 'gallery')}
        className="sr-only"
        aria-label="Input unggah banyak gambar dari galeri"
        tabIndex={-1}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={(e) => handleInputChange(e, 'pdf')}
        className="sr-only"
        aria-label="Input impor file PDF"
        tabIndex={-1}
      />

      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-2.5 px-3 pt-2.5 sm:flex sm:items-center sm:justify-between sm:px-6">
        <button
          type="button"
          disabled={isBusy}
          onClick={onOpenAddPage}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm font-semibold text-ink transition hover:bg-mat disabled:opacity-50 sm:px-5"
        >
          <Plus className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="truncate">Tambah Halaman</span>
        </button>

        <button
          type="button"
          disabled={isBusy || pageCount === 0}
          onClick={onOpenExport}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:bg-mat disabled:text-ink-muted sm:px-6"
        >
          <FileDown className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="truncate">Ekspor PDF</span>
        </button>
      </div>
    </div>
  );
}
