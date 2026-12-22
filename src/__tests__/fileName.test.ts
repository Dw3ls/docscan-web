import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatBytes,
  generateDefaultPdfFileName,
  generateId,
  sanitizePdfFileName,
} from '../utils/fileName';

describe('fileName utilities', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats default PDF filename as Scan_YYYYMMDD_HHmm.pdf', () => {
    const fixed = new Date(2026, 11, 22, 9, 5, 0);
    expect(generateDefaultPdfFileName(fixed)).toBe('Scan_20261222_0905.pdf');
  });

  it('sanitizes invalid filename characters and appends .pdf extension', () => {
    expect(sanitizePdfFileName('  Ijazah: S1/2026*  ')).toBe('Ijazah S12026.pdf');
    expect(sanitizePdfFileName('Lamaran.PDF')).toBe('Lamaran.PDF');
    expect(sanitizePdfFileName('   ', new Date(2026, 0, 2, 3, 4))).toBe(
      'Scan_20260102_0304.pdf',
    );
  });

  it('formats byte sizes in Indonesian readable units', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(512)).toBe('0.5 KB');
    expect(formatBytes(20 * 1024)).toBe('20 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1,50 MB');
  });

  it('generates valid UUID v4 even when crypto.randomUUID is unavailable', () => {
    const nativeId = generateId();
    expect(nativeId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = (i * 17 + 5) & 0xff;
        }
        return arr;
      },
    });
    const fallbackId = generateId();
    expect(fallbackId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
