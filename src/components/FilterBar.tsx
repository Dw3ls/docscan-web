import { Loader2 } from 'lucide-react';
import { FILTER_OPTIONS, type FilterMode } from '../types/scanner';
import type { OpenCvStatus } from '../services/opencvClient';

interface FilterBarProps {
  activeFilter: FilterMode;
  onSelectFilter: (filter: FilterMode) => void;
  isProcessing: boolean;
  openCvStatus: OpenCvStatus;
}

export function FilterBar({
  activeFilter,
  onSelectFilter,
  isProcessing,
  openCvStatus,
}: FilterBarProps) {
  return (
    <div className="space-y-2">
      {openCvStatus === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-950"
        >
          <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
          <span>Menyiapkan mesin pemindai...</span>
        </div>
      )}

      <div
        role="group"
        aria-label="Pilihan filter dokumen"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        {FILTER_OPTIONS.map((option) => {
          const isActive = activeFilter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onSelectFilter(option.value)}
              disabled={isProcessing}
              aria-pressed={isActive}
              title={option.description}
              className={[
                'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition sm:text-sm',
                isActive
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200',
                isProcessing ? 'opacity-60' : '',
              ].join(' ')}
            >
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
