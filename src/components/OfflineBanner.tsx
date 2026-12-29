import { Download, WifiOff } from 'lucide-react';

interface OfflineBannerProps {
  isOffline: boolean;
  canInstall: boolean;
  onInstall: () => void;
}

export function OfflineBanner({ isOffline, canInstall, onInstall }: OfflineBannerProps) {
  if (!isOffline && !canInstall) {
    return null;
  }

  return (
    <div className="space-y-2 px-4 pt-2 sm:px-6">
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto flex max-w-6xl items-center gap-2.5 rounded-lg border border-warn-line bg-warn-soft px-3.5 py-2.5 text-sm font-medium text-warn-ink"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Mode Offline Aktif: Seluruh pemindaian, penyimpanan lokal, dan ekspor PDF tetap berjalan
            di perangkat Anda.
          </span>
        </div>
      )}

      {canInstall && (
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-accent-soft px-3.5 py-2 text-sm text-accent-ink">
          <span>Pasang DocScan Web ke layar utama agar lebih cepat diakses kapan saja.</span>
          <button
            type="button"
            onClick={onInstall}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Pasang Aplikasi
          </button>
        </div>
      )}
    </div>
  );
}
