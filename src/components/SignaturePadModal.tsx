import { Eraser, Save, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { saveSignatureItem } from '../db/documentRepository';
import type { SavedSignature } from '../types/scanner';
import { generateId } from '../utils/fileName';

const INK_COLORS = [
  { label: 'Hitam', value: '#0F172A' },
  { label: 'Biru', value: '#1D4ED8' },
  { label: 'Merah', value: '#B91C1C' },
] as const;

interface SignaturePadModalProps {
  onClose: () => void;
  onSaved: (signature: SavedSignature) => void;
}

export function SignaturePadModal({ onClose, onSaved }: SignaturePadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0].value);
  const [hasStroke, setHasStroke] = useState(false);
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = 640;
      canvas.height = 260;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  }, []);

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(event);
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      setHasStroke(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(event);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    setErrorMessage(null);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    setIsSaving(true);
    setErrorMessage(null);

    try {
      // Potong area transparan kosong di sekeliling goresan tanda tangan agar bingkai presisi.
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { data, width, height } = img;
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;
      let found = false;

      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (data[(y * width + x) * 4 + 3] > 10) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            found = true;
          }
        }
      }

      if (!found) {
        setErrorMessage('Gambar tanda tangan terlebih dahulu.');
        return;
      }

      const pad = 12;
      const sx = Math.max(0, minX - pad);
      const sy = Math.max(0, minY - pad);
      const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
      const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

      const cropCanvas = document.createElement('canvas');
      let dataUrl = '';
      try {
        cropCanvas.width = sw;
        cropCanvas.height = sh;
        const cctx = cropCanvas.getContext('2d');
        if (!cctx) throw new Error('Gagal membuat kanvas tanda tangan.');
        cctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        dataUrl = cropCanvas.toDataURL('image/png');
      } finally {
        cropCanvas.width = 0;
        cropCanvas.height = 0;
      }

      const saved: SavedSignature = {
        id: generateId(),
        name: name.trim() || `Tanda Tangan ${new Date().toLocaleDateString('id-ID')}`,
        dataUrl,
        aspectRatio: Math.max(0.25, sw / Math.max(1, sh)),
        createdAt: Date.now(),
      };

      await saveSignatureItem(saved);
      dialogRef.current?.close();
      onSaved(saved);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menyimpan tanda tangan.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="signature-pad-title"
      onClose={onClose}
      className="m-auto w-[min(94vw,32rem)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 id="signature-pad-title" className="text-lg font-bold text-ink">
          Gambar Tanda Tangan Baru
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Tutup kanvas tanda tangan"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-mat hover:text-ink"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-5">
        {errorMessage && (
          <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs font-medium text-danger-ink">
            {errorMessage}
          </p>
        )}

        <div>
          <label htmlFor="sig-name" className="mb-1 block text-xs font-semibold text-ink-muted">
            Label (opsional)
          </label>
          <input
            id="sig-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Misal: TTD Resmi"
            className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2" role="group" aria-label="Warna tinta">
            {INK_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-pressed={inkColor === c.value}
                onClick={() => setInkColor(c.value)}
                className={[
                  'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold',
                  inkColor === c.value
                    ? 'border-accent bg-accent-soft text-accent-ink'
                    : 'border-line-strong bg-surface text-ink hover:bg-mat',
                ].join(' ')}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-line-strong"
                  style={{ backgroundColor: c.value }}
                  aria-hidden="true"
                />
                {c.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-mat"
          >
            <Eraser className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Bersihkan
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border-2 border-dashed border-line-strong bg-white">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none' }}
            className="block h-44 w-full cursor-crosshair bg-white"
            aria-label="Area gambar tanda tangan"
          />
        </div>
        <p className="text-xs text-ink-muted">
          Tanda tangan disimpan secara lokal di perangkat Anda dan dapat digunakan ulang kapan saja.
        </p>
      </div>

      <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-mat"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={!hasStroke || isSaving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          Simpan Tanda Tangan
        </button>
      </div>
    </dialog>
  );
}
