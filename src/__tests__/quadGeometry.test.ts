import { describe, expect, it } from 'vitest';
import {
  clamp01,
  euclideanDistance,
  isValidConvexQuad,
  orderQuadPoints,
} from '../utils/quadGeometry';

describe('quadGeometry utilities', () => {
  it('clamps normalized coordinates to [0, 1]', () => {
    expect(clamp01(-0.2)).toBe(0);
    expect(clamp01(0.45)).toBe(0.45);
    expect(clamp01(1.3)).toBe(1);
  });

  it('computes euclidean distance accurately', () => {
    expect(euclideanDistance({ x: 0, y: 0 }, { x: 0.3, y: 0.4 })).toBeCloseTo(0.5);
  });

  it('orders shuffled corners clockwise starting from topLeft', () => {
    const shuffled = [
      { x: 0.9, y: 0.88 }, // bottomRight
      { x: 0.16, y: 0.12 }, // topLeft
      { x: 0.11, y: 0.83 }, // bottomLeft
      { x: 0.86, y: 0.18 }, // topRight
    ];

    const ordered = orderQuadPoints(shuffled);
    expect(ordered).toEqual({
      topLeft: { x: 0.16, y: 0.12 },
      topRight: { x: 0.86, y: 0.18 },
      bottomRight: { x: 0.9, y: 0.88 },
      bottomLeft: { x: 0.11, y: 0.83 },
    });
  });

  it('clamps out-of-range coordinates when ordering quad points', () => {
    const ordered = orderQuadPoints([
      { x: -0.1, y: -0.2 },
      { x: 1.2, y: 0.1 },
      { x: 1.1, y: 1.3 },
      { x: 0.05, y: 1.1 },
    ]);
    expect(ordered.topLeft).toEqual({ x: 0, y: 0 });
    expect(ordered.topRight).toEqual({ x: 1, y: 0.1 });
    expect(ordered.bottomRight).toEqual({ x: 1, y: 1 });
    expect(ordered.bottomLeft).toEqual({ x: 0.05, y: 1 });
  });

  it('accepts valid convex quads and rejects self-intersecting or collapsed quads', () => {
    expect(
      isValidConvexQuad({
        topLeft: { x: 0.1, y: 0.1 },
        topRight: { x: 0.9, y: 0.15 },
        bottomRight: { x: 0.88, y: 0.9 },
        bottomLeft: { x: 0.12, y: 0.85 },
      }),
    ).toBe(true);

    // Bow-tie / crossed edges
    expect(
      isValidConvexQuad({
        topLeft: { x: 0.1, y: 0.1 },
        topRight: { x: 0.9, y: 0.9 },
        bottomRight: { x: 0.9, y: 0.1 },
        bottomLeft: { x: 0.1, y: 0.9 },
      }),
    ).toBe(false);

    // Edge shorter than minimum threshold (0.05)
    expect(
      isValidConvexQuad({
        topLeft: { x: 0.5, y: 0.5 },
        topRight: { x: 0.52, y: 0.5 },
        bottomRight: { x: 0.8, y: 0.8 },
        bottomLeft: { x: 0.2, y: 0.8 },
      }),
    ).toBe(false);
  });
});
