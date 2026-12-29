import { Plus } from 'lucide-react';

interface EmptyStateProps {
  onAddPage: () => void;
  disabled?: boolean;
}

export function EmptyState({ onAddPage, disabled }: EmptyStateProps) {
  return (
    <section className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <div className="grid items-center gap-6 rounded-2xl border border-line bg-surface p-6 sm:grid-cols-[1fr_auto] sm:p-8">
        <div className="text-left">
          <h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Dokumen ini masih kosong
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
            Ambil foto lewat kamera, pilih beberapa gambar dari galeri, atau impor file PDF untuk
            mulai menyusun halaman.
          </p>
          <button
            type="button"
            onClick={onAddPage}
            disabled={disabled}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 sm:w-auto"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            Tambah Halaman
          </button>
        </div>

        <button
          type="button"
          onClick={onAddPage}
          disabled={disabled}
          aria-label="Tambah halaman pertama"
          className="optical-frame hidden h-40 w-36 items-center justify-center rounded-xl bg-mat p-4 transition hover:bg-line/60 disabled:opacity-60 sm:flex"
        >
          <div className="paper-sheet flex h-full w-full flex-col justify-center gap-2 p-3">
            <div className="h-2 w-10 rounded-sm bg-slate-800" />
            <div className="h-1.5 w-full rounded-sm bg-slate-300" />
            <div className="h-1.5 w-4/5 rounded-sm bg-slate-300" />
          </div>
        </button>
      </div>
    </section>
  );
}
