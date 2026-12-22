import { Plus, ShieldCheck } from 'lucide-react';

interface EmptyStateProps {
  onAddPage: () => void;
  disabled?: boolean;
}

export function EmptyState({ onAddPage, disabled }: EmptyStateProps) {
  return (
    <section className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-12 text-center sm:py-16">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-teal-200 bg-teal-50 text-teal-700">
        <ShieldCheck className="h-8 w-8" aria-hidden="true" />
      </div>

      <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">Belum ada halaman dokumen</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
        Ambil foto dari kamera atau pilih beberapa gambar sekaligus dari galeri. Semua proses
        berjalan 100% lokal di perangkat Anda, tanpa unggah ke server dan tanpa watermark.
      </p>

      <div className="mt-7 flex w-full justify-center">
        <button
          type="button"
          onClick={onAddPage}
          disabled={disabled}
          className="inline-flex min-h-12 w-full max-w-xs items-center justify-center gap-2.5 rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 sm:w-auto"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          Tambah Halaman
        </button>
      </div>
    </section>
  );
}
