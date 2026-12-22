import type { CropQuad, Point } from '../types/scanner';

export const MIN_QUAD_EDGE_DISTANCE = 0.05;

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function euclideanDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function crossProduct(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/**
 * Mengurutkan 4 titik sudut secara konsisten searah jarum jam:
 * topLeft (x + y terkecil), topRight, bottomRight, bottomLeft.
 */
export function orderQuadPoints(rawPoints: Point[]): CropQuad {
  if (rawPoints.length !== 4) {
    throw new Error('orderQuadPoints membutuhkan tepat 4 titik sudut.');
  }

  const cx = rawPoints.reduce((acc, p) => acc + p.x, 0) / 4;
  const cy = rawPoints.reduce((acc, p) => acc + p.y, 0) / 4;

  const sorted = [...rawPoints].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );

  // Pastikan orientasi searah jarum jam (signed area positif pada koordinat layar Y ke bawah).
  let area = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = sorted[i];
    const b = sorted[(i + 1) % 4];
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) {
    sorted.reverse();
  }

  let tlIndex = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i += 1) {
    const sum = sorted[i].x + sorted[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIndex = i;
    }
  }

  const ordered = [0, 1, 2, 3].map((offset) => sorted[(tlIndex + offset) % 4]);
  return {
    topLeft: { x: clamp01(ordered[0].x), y: clamp01(ordered[0].y) },
    topRight: { x: clamp01(ordered[1].x), y: clamp01(ordered[1].y) },
    bottomRight: { x: clamp01(ordered[2].x), y: clamp01(ordered[2].y) },
    bottomLeft: { x: clamp01(ordered[3].x), y: clamp01(ordered[3].y) },
  };
}

/**
 * Validasi agar poligon selalu konveks searah jarum jam dan tidak saling menyilang.
 */
export function isValidConvexQuad(
  quad: CropQuad,
  minEdgeDistance: number = MIN_QUAD_EDGE_DISTANCE,
): boolean {
  const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    if (euclideanDistance(a, b) < minEdgeDistance) {
      return false;
    }
    if (crossProduct(a, b, c) <= 0.0005) {
      return false;
    }
  }
  return true;
}
