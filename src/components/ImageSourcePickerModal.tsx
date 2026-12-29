import { Camera, FileUp, ImagePlus, ScanLine, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

interface ImageSourcePickerModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSelectLiveCamera: () => void;
  onSelectGallery: () => void;
  onSelectPdfImport: () => void;
  onSelectNativeCamera: () => void;
}

export function ImageSourcePickerModal({
  isOpen,
  title,
  subtitle = 'Pilih sumber gambar dokumen',
  onClose,
  onSelectLiveCamera,
  onSelectGallery,
  onSelectPdfImport,
  onSelectNativeCamera,
}: ImageSourcePickerModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPressedRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const isPointerOutside = (
    event: React.PointerEvent<HTMLDialogElement>,
    dialog: HTMLDialogElement,
  ) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const handleSelect = (action: () => void) => {
    dialogRef.current?.close();
    onClose();
    action();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        backdropPressedRef.current = Boolean(dialog && isPointerOutside(event, dialog));
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (backdropPressedRef.current && dialog && isPointerOutside(event, dialog)) {
          dialog.close();
        }
        backdropPressedRef.current = false;
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl border-t border-line bg-surface p-5 text-ink shadow-2xl pb-safe sm:m-auto sm:w-[min(92vw,26rem)] sm:rounded-2xl sm:border sm:pb-5"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong/60 sm:hidden"
      />

      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-lg font-bold text-ink">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup pilihan sumber gambar"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-ink-muted transition hover:bg-mat hover:text-ink"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        autoFocus
        onClick={() => handleSelect(onSelectLiveCamera)}
        className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-xl bg-accent px-4 py-3 text-left text-on-accent transition hover:bg-accent-hover"
      >
        <ScanLine className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-sm font-bold">Kamera Langsung</span>
          <span className="block text-xs opacity-90">
            Deteksi tepi kertas otomatis &amp; multi-halaman
          </span>
        </span>
      </button>

      <div className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        <button
          type="button"
          onClick={() => handleSelect(onSelectGallery)}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-mat"
        >
          <ImagePlus className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">Pilih Foto dari Galeri</span>
            <span className="block text-xs text-ink-muted">Satu atau banyak foto sekaligus</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect(onSelectPdfImport)}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-mat"
        >
          <FileUp className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">Impor File PDF</span>
            <span className="block text-xs text-ink-muted">Gabung atau edit PDF yang ada</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect(onSelectNativeCamera)}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-mat"
        >
          <Camera className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">Kamera Bawaan HP</span>
            <span className="block text-xs text-ink-muted">Gunakan aplikasi kamera perangkat</span>
          </span>
        </button>
      </div>
    </dialog>
  );
}
