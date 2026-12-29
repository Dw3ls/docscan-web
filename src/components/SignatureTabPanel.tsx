import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { deleteSignatureItem, listSavedSignatures } from '../db/documentRepository';
import { useObjectUrl } from '../hooks/useObjectUrl';
import type { SavedSignature, SignaturePlacement } from '../types/scanner';
import { generateId } from '../utils/fileName';
import { SignaturePadModal } from './SignaturePadModal';

interface SignatureTabPanelProps {
  basePreviewBlob: Blob;
  placements: SignaturePlacement[];
  onChange: (next: SignaturePlacement[]) => void;
}

export function useSignatureTabPanel({
  basePreviewBlob,
  placements,
  onChange,
}: SignatureTabPanelProps) {
  const imageUrl = useObjectUrl(basePreviewBlob);
  const frameRef = useRef<HTMLDivElement>(null);

  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    placements[placements.length - 1]?.id ?? null,
  );
  const [isPadOpen, setIsPadOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  useEffect(() => {
    void listSavedSignatures().then(setSavedSignatures);
  }, []);

  const addSignatureToPage = (sig: SavedSignature) => {
    const placement: SignaturePlacement = {
      id: generateId(),
      signatureDataUrl: sig.dataUrl,
      x: 0.5,
      y: 0.72,
      width: 0.28,
      aspectRatio: sig.aspectRatio,
    };
    const next = [...placements, placement];
    onChange(next);
    setSelectedId(placement.id);
  };

  const handleDeleteTemplate = async (sigId: string) => {
    await deleteSignatureItem(sigId);
    setSavedSignatures((prev) => prev.filter((s) => s.id !== sigId));
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (draggingId !== id || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const nx = Math.max(0.05, Math.min(0.95, (event.clientX - rect.left) / rect.width));
    const ny = Math.max(0.05, Math.min(0.95, (event.clientY - rect.top) / rect.height));
    onChange(placements.map((p) => (p.id === id ? { ...p, x: nx, y: ny } : p)));
  };

  const selectedPlacement = placements.find((p) => p.id === selectedId) ?? null;

  return {
    preview: (
      <div className="flex h-full w-full items-center justify-center overflow-hidden p-3 select-none sm:p-5">
        <div
          ref={frameRef}
          className="relative inline-block max-h-full max-w-full leading-none"
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt="Halaman untuk penempatan tanda tangan"
              draggable={false}
              className="block max-h-[56vh] max-w-full rounded-sm object-contain sm:max-h-[64vh]"
            />
          ) : (
            <div className="h-64 w-48 animate-pulse rounded bg-slate-800" />
          )}

          {placements.map((item) => {
            const isSelected = selectedId === item.id;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                aria-label="Geser posisi tanda tangan"
                onClick={() => setSelectedId(item.id)}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setSelectedId(item.id);
                  setDraggingId(item.id);
                }}
                onPointerMove={(event) => handlePointerMove(event, item.id)}
                onPointerUp={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }
                  setDraggingId(null);
                }}
                onPointerCancel={() => setDraggingId(null)}
                style={{
                  left: `${item.x * 100}%`,
                  top: `${item.y * 100}%`,
                  width: `${item.width * 100}%`,
                  touchAction: 'none',
                }}
                className={[
                  'absolute -translate-x-1/2 -translate-y-1/2 cursor-move rounded p-1 transition-shadow',
                  isSelected
                    ? 'border-2 border-teal-500 bg-teal-500/10 shadow-md'
                    : 'border border-dashed border-slate-500/70',
                ].join(' ')}
              >
                <img
                  src={item.signatureDataUrl}
                  alt="Tanda tangan"
                  draggable={false}
                  className="pointer-events-none block h-auto w-full object-contain"
                />
              </div>
            );
          })}
        </div>
      </div>
    ),
    controls: (
      <div className="space-y-2.5">
        {selectedPlacement && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-mat px-3 py-2">
            <label
              htmlFor="sig-size-slider"
              className="text-xs font-semibold text-ink"
            >
              Ukuran
            </label>
            <input
              id="sig-size-slider"
              type="range"
              min={0.1}
              max={0.7}
              step={0.02}
              value={selectedPlacement.width}
              onChange={(e) => {
                const nextWidth = Number(e.target.value);
                onChange(
                  placements.map((p) =>
                    p.id === selectedPlacement.id ? { ...p, width: nextWidth } : p,
                  ),
                );
              }}
              className="min-w-28 flex-1 accent-accent"
            />
            <button
              type="button"
              onClick={() => {
                onChange(placements.filter((p) => p.id !== selectedPlacement.id));
                setSelectedId(null);
              }}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-danger-soft px-3 text-xs font-semibold text-danger-ink hover:opacity-90"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Hapus
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setIsPadOpen(true)}
            className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-accent bg-accent-soft px-3.5 text-xs font-semibold text-accent-ink hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tanda Tangan Baru
          </button>

          {savedSignatures.map((sig) => (
            <div
              key={sig.id}
              className="flex shrink-0 items-center overflow-hidden rounded-lg border border-line-strong bg-white"
            >
              <button
                type="button"
                onClick={() => addSignatureToPage(sig)}
                className="flex min-h-12 items-center gap-2 px-2.5 hover:bg-slate-50"
                title={`Tempelkan ${sig.name}`}
              >
                <img
                  src={sig.dataUrl}
                  alt={sig.name}
                  className="h-8 w-16 object-contain"
                />
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteTemplate(sig.id)}
                aria-label={`Hapus template ${sig.name}`}
                className="flex min-h-12 min-w-11 items-center justify-center border-l border-slate-200 text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        {isPadOpen && (
          <SignaturePadModal
            onClose={() => setIsPadOpen(false)}
            onSaved={(saved) => {
              setSavedSignatures((prev) => [saved, ...prev]);
              addSignatureToPage(saved);
              setIsPadOpen(false);
            }}
          />
        )}
      </div>
    ),
  };
}
