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
    };

export type OpenCvWorkerResponse =
  | {
      id: number;
      type: 'INIT_OK';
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
      type: 'ERROR';
      message: string;
    };
