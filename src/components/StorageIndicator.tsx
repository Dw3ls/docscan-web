import { CheckCircle2, CloudDownload, HardDrive, Loader2 } from 'lucide-react';
import { formatBytes } from '../utils/fileName';

interface StorageIndicatorProps {
  storageEstimate: { usage: number; quota: number } | null;
  isOpenCvCached: boolean;
  isCachingOpenCv: boolean;
  onCacheOpenCv: () => void;
}

export function StorageIndicator({
  storageEstimate,
  isOpenCvCached,
  isCachingOpenCv,
  onCacheOpenCv,
}: StorageIndicatorProps) {
  const usageLabel = storageEstimate ? formatBytes(storageEstimate.usage) : 'Tidak diketahui';
  const quotaLabel =
    storageEstimate && storageEstimate.quota > 0 ? formatBytes(storageEstimate.quota) : null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3 text-sm text-slate-700">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
          <HardDrive className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-slate-900">Penyimpanan Lokal</p>
          <p className="text-xs text-slate-600">
            Terpakai {usageLabel}
            {quotaLabel ? ` dari estimasi ${quotaLabel}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isOpenCvCached ? (
          <div className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            Mesin Pemindai Siap Offline
          </div>
        ) : (
          <button
            type="button"
            onClick={onCacheOpenCv}
            disabled={isCachingOpenCv}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
          >
            {isCachingOpenCv ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
                Mengunduh Mesin (10 MB)...
              </>
            ) : (
              <>
                <CloudDownload className="h-4 w-4 text-teal-700" aria-hidden="true" />
                Unduh Mesin Offline
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
