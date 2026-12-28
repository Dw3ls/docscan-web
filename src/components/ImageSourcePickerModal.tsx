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
    // Panggil aksi secara sinkron agar user activation di mobile tetap terjaga.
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
      className="m-auto w-[min(92vw,25rem)] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-lg font-bold text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup pilihan sumber gambar"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        <button
          type="button"
          autoFocus
          onClick={() => handleSelect(onSelectLiveCamera)}
          className="flex min-h-[58px] w-full items-center gap-3.5 rounded-xl border border-teal-700 bg-teal-50 px-4 py-3 text-left transition hover:bg-teal-100 active:bg-teal-200"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
            <ScanLine className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-teal-950">
              Kamera Langsung (Deteksi Tepi)
            </span>
            <span className="block text-xs text-teal-800">
              Deteksi kertas real-time &amp; potret banyak halaman
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect(onSelectGallery)}
          className="flex min-h-[56px] w-full items-center gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-teal-600 hover:bg-teal-50 active:bg-teal-100"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">Pilih Foto dari Galeri</span>
            <span className="block text-xs text-slate-600">Pilih satu atau banyak foto sekaligus</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect(onSelectPdfImport)}
          className="flex min-h-[56px] w-full items-center gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-teal-600 hover:bg-teal-50 active:bg-teal-100"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <FileUp className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">Impor File PDF</span>
            <span className="block text-xs text-slate-600">Gabung atau edit PDF yang sudah ada</span>
          </span>
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => handleSelect(onSelectNativeCamera)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <Camera className="h-4 w-4 text-slate-600" aria-hidden="true" />
          Kamera Bawaan HP
        </button>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          Batal
        </button>
      </div>
    </dialog>
  );
}
