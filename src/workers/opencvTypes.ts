import type { CropQuad, FilterMode, PageRotation } from '../types/scanner';

export type OpenCvWorkerRequest =
  | {
      id: number;
      type: 'INIT';
      scriptUrl: string;
    }
  | {
      id: number;
      type: 'DETECT_QUAD';
      width: number;
      height: number;
      pixels: ArrayBuffer;
      fastMode?: boolean;
    }
  | {
      id: number;
      type: 'DETECT_QUAD_BLOB';
      blob: Blob;
      fastMode?: boolean;
    }
  | {
      id: number;
      type: 'WARP_AND_FILTER';
      width: number;
      height: number;
      pixels: ArrayBuffer;
      cropQuad: CropQuad | null;
      rotation: PageRotation;
      filter: FilterMode;
      brightness?: number;
      contrast?: number;
    }
  | {
      id: number;
      type: 'WARP_AND_FILTER_BLOB';
      blob: Blob;
      maxSide?: number;
      cropQuad: CropQuad | null;
      rotation: PageRotation;
      filter: FilterMode;
      brightness?: number;
      contrast?: number;
      quality: number;
      includeThumbnail?: boolean;
      thumbnailMaxSide?: number;
    };

export type OpenCvWorkerResponse =
  | {
      id: number;
      type: 'INIT_OK';
      supportsBlobPipeline: boolean;
    }
  | {
      id: number;
      type: 'DETECT_QUAD_OK';
      quad: CropQuad;
      detected: boolean;
    }
  | {
      id: number;
      type: 'WARP_AND_FILTER_OK';
      width: number;
      height: number;
      pixels: ArrayBuffer;
    }
  | {
      id: number;
      type: 'WARP_AND_FILTER_BLOB_OK';
      width: number;
      height: number;
      processedBlob: Blob;
      thumbnailBlob?: Blob;
    }
  | {
      id: number;
      type: 'ERROR';
      message: string;
    };
