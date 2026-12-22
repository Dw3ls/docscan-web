import { useEffect, useMemo, useRef, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import type { CropQuad, Point } from '../types/scanner';
import { clamp01, isValidConvexQuad } from '../utils/quadGeometry';

type CornerKey = keyof CropQuad;

const CORNER_KEYS: CornerKey[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

const CORNER_LABELS: Record<CornerKey, string> = {
  topLeft: 'Sudut kiri atas',
  topRight: 'Sudut kanan atas',
  bottomRight: 'Sudut kanan bawah',
  bottomLeft: 'Sudut kiri bawah',
};

const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 2;

interface CropOverlayProps {
  originalBlob: Blob;
  quad: CropQuad;
  onChange: (nextQuad: CropQuad) => void;
  disabled?: boolean;
}

export function CropOverlay({ originalBlob, quad, onChange, disabled }: CropOverlayProps) {
  const imageUrl = useObjectUrl(originalBlob);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);

  const [imgSize, setImgSize] = useState({ width: 0, height: 0 });
  const [activeCorner, setActiveCorner] = useState<CornerKey | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;

    const updateSize = () => {
      const rect = img.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setImgSize({ width: rect.width, height: rect.height });
      }
    };

    const observer = new ResizeObserver(updateSize);
    observer.observe(img);
    updateSize();

    return () => observer.disconnect();
  }, [imageUrl]);

  // Gambar kaca pembesar (loupe 2x) dengan crosshair saat titik sudut digeser.
  useEffect(() => {
    if (!activeCorner) return;
    const canvas = loupeCanvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const point = quad[activeCorner];
    const sourceW = img.naturalWidth;
    const sourceH = img.naturalHeight;

    // Skala area sampel agar loupe benar-benar memperbesar 2x dari ukuran tampilan saat ini.
    const displayedScale = imgSize.width > 0 ? sourceW / imgSize.width : 1;
    const sampleW = (LOUPE_SIZE / LOUPE_ZOOM) * displayedScale;
    const sampleH = (LOUPE_SIZE / LOUPE_ZOOM) * displayedScale;
    const cx = point.x * sourceW;
    const cy = point.y * sourceH;

    canvas.width = LOUPE_SIZE;
    canvas.height = LOUPE_SIZE;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    ctx.drawImage(
      img,
      cx - sampleW / 2,
      cy - sampleH / 2,
      sampleW,
      sampleH,
      0,
      0,
      LOUPE_SIZE,
      LOUPE_SIZE,
    );

    // Crosshair presisi di tengah loupe
    const mid = LOUPE_SIZE / 2;
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mid - 14, mid);
    ctx.lineTo(mid + 14, mid);
    ctx.moveTo(mid, mid - 14);
    ctx.lineTo(mid, mid + 14);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mid, mid, 3, 0, Math.PI * 2);
    ctx.fill();
  }, [activeCorner, imgSize.width, quad]);

  const toPixel = (pt: Point) => ({
    x: pt.x * imgSize.width,
    y: pt.y * imgSize.height,
  });

  const polygonPoints = useMemo(() => {
    if (imgSize.width === 0 || imgSize.height === 0) return '';
    return CORNER_KEYS.map((key) => {
      const p = toPixel(quad[key]);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');
  }, [imgSize.height, imgSize.width, quad]);

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>, corner: CornerKey) => {
    if (activeCorner !== corner || disabled) return;
    const img = imgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const nextPoint: Point = {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };

    const candidate: CropQuad = {
      ...quad,
      [corner]: nextPoint,
    };

    if (isValidConvexQuad(candidate)) {
      onChange(candidate);
    }
  };

  const handleKeyAdjust = (event: React.KeyboardEvent<HTMLButtonElement>, corner: CornerKey) => {
    if (disabled) return;
    const step = event.shiftKey ? 0.04 : 0.015;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    else return;

    event.preventDefault();
    const current = quad[corner];
    const candidate: CropQuad = {
      ...quad,
      [corner]: {
        x: clamp01(current.x + dx),
        y: clamp01(current.y + dy),
      },
    };
    if (isValidConvexQuad(candidate)) {
      onChange(candidate);
    }
  };

  const activePoint = activeCorner ? quad[activeCorner] : null;
  const placeLoupeRight = activePoint ? activePoint.x < 0.45 && activePoint.y < 0.45 : false;

  return (
    <div
      ref={containerRef}
      className="relative flex max-h-full w-full flex-1 items-center justify-center overflow-hidden p-3 select-none sm:p-5"
    >
      <div className="relative inline-block max-h-full max-w-full leading-none">
        {imageUrl ? (
          <img
            ref={imgRef}
            src={imageUrl}
            alt="Gambar asli untuk penyesuaian 4 sudut dokumen"
            onLoad={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setImgSize({ width: rect.width, height: rect.height });
            }}
            draggable={false}
            className="block max-h-[58vh] max-w-full rounded-sm object-contain sm:max-h-[64vh]"
          />
        ) : (
          <div className="h-64 w-48 animate-pulse rounded bg-slate-700" />
        )}

        {imgSize.width > 0 && imgSize.height > 0 && (
          <>
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox={`0 0 ${imgSize.width} ${imgSize.height}`}
              aria-hidden="true"
            >
              <defs>
                <mask id="docscan-crop-mask">
                  <rect width={imgSize.width} height={imgSize.height} fill="white" />
                  <polygon points={polygonPoints} fill="black" />
                </mask>
              </defs>
              <rect
                width={imgSize.width}
                height={imgSize.height}
                fill="rgba(15, 23, 42, 0.55)"
                mask="url(#docscan-crop-mask)"
              />
              <polygon
                points={polygonPoints}
                fill="rgba(20, 184, 166, 0.08)"
                stroke="#14b8a6"
                strokeWidth="2.5"
              />
            </svg>

            {CORNER_KEYS.map((corner) => {
              const pt = quad[corner];
              const isDraggingThis = activeCorner === corner;
              return (
                <button
                  key={corner}
                  type="button"
                  disabled={disabled}
                  aria-label={`${CORNER_LABELS[corner]}, gunakan sentuh atau tombol panah untuk menggeser`}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                    touchAction: 'none',
                  }}
                  onPointerDown={(event) => {
                    if (disabled) return;
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setActiveCorner(corner);
                  }}
                  onPointerMove={(event) => handlePointerMove(event, corner)}
                  onPointerUp={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                    setActiveCorner(null);
                  }}
                  onPointerCancel={() => setActiveCorner(null)}
                  onKeyDown={(event) => handleKeyAdjust(event, corner)}
                  className="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-teal-400"
                >
                  <span
                    className={[
                      'block rounded-full border-2 border-white shadow-md transition-transform',
                      isDraggingThis
                        ? 'h-6 w-6 scale-110 bg-teal-400'
                        : 'h-5 w-5 bg-teal-600',
                    ].join(' ')}
                  />
                </button>
              );
            })}
          </>
        )}
      </div>

      {activeCorner && (
        <div
          aria-hidden="true"
          className={[
            'pointer-events-none absolute top-3 z-20 overflow-hidden rounded-full border-2 border-teal-400 bg-slate-900 shadow-lg',
            placeLoupeRight ? 'right-3' : 'left-3',
          ].join(' ')}
          style={{ width: LOUPE_SIZE, height: LOUPE_SIZE }}
        >
          <canvas ref={loupeCanvasRef} width={LOUPE_SIZE} height={LOUPE_SIZE} className="block" />
        </div>
      )}
    </div>
  );
}
