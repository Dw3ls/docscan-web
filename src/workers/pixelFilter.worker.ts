/// <reference lib="webworker" />

export type PixelFilterType = 'grayscale' | 'high-contrast';

export interface PixelFilterRequest {
  id: number;
  filter: PixelFilterType;
  pixels: ArrayBuffer;
}

export interface PixelFilterResponse {
  id: number;
  pixels: ArrayBuffer;
}

function applyPixelFilter(data: Uint8ClampedArray, filter: PixelFilterType): void {
  if (filter === 'grayscale') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
    return;
  }

  // high-contrast: peregangan kontras luminansi + dorongan putih agar latar bersih.
  const contrast = 1.55;
  const bias = 16;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const stretched = (lum - 128) * contrast + 128 + bias;
    const clamped = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
}

self.onmessage = (event: MessageEvent<PixelFilterRequest>) => {
  const { id, filter, pixels } = event.data;
  const data = new Uint8ClampedArray(pixels);
  applyPixelFilter(data, filter);
  const response: PixelFilterResponse = { id, pixels: data.buffer };
  self.postMessage(response, [response.pixels]);
};
