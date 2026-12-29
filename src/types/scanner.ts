export type FilterMode =
  | 'original'
  | 'grayscale'
  | 'high-contrast'
  | 'magic-color'
  | 'bw-clean';

export type PaperSize = 'a4' | 'auto-fit' | 'ktp-a4';

export interface SignaturePlacement {
  id: string;
  signatureDataUrl: string;
  x: number; // pusat ternormalisasi 0..1
  y: number; // pusat ternormalisasi 0..1
  width: number; // lebar ternormalisasi 0.08..0.9
  aspectRatio: number; // width / height
}

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  aspectRatio: number;
  createdAt: number;
}

export interface Point {
  x: number; // Nilai ternormalisasi 0.0 sampai 1.0 relatif terhadap lebar gambar
  y: number; // Nilai ternormalisasi 0.0 sampai 1.0 relatif terhadap tinggi gambar
}

export interface CropQuad {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface ScannedPage {
  id: string;
  order: number;
  originalBlob: Blob;
  processedBlob: Blob | null;
  rotation: 0 | 90 | 180 | 270;
  filter: FilterMode;
  cropQuad: CropQuad | null;
  signatures?: SignaturePlacement[];
  brightness?: number; // -40 sampai +40 (default 0)
  contrast?: number; // -40 sampai +40 (default 0)
  createdAt: number;
}

export interface DocumentProject {
  id: string;
  title: string;
  pages: ScannedPage[];
  createdAt: number;
  updatedAt: number;
}

export interface PdfExportOptions {
  fileName: string;
  paperSize: PaperSize;
  jpegQuality: number; // 0.6 (Ringan), 0.8 (Standar), 0.92 (Tinggi)
  maxFileSizeBytes?: number | null;
  pageMargin?: 'standard' | 'none';
  showPageNumbers?: boolean;
}

export type PageRotation = 0 | 90 | 180 | 270;

export interface StoredPage extends ScannedPage {
  documentId: string;
  thumbnailBlob: Blob;
}

export interface DocumentSummary {
  id: string;
  title: string;
  pageCount: number;
  coverThumbnailBlob: Blob | null;
  createdAt: number;
  updatedAt: number;
}

export interface FilterOptionMeta {
  value: FilterMode;
  label: string;
  shortLabel: string;
  description: string;
  requiresOpenCv: boolean;
}

export const FILTER_OPTIONS: readonly FilterOptionMeta[] = [
  {
    value: 'original',
    label: 'Original',
    shortLabel: 'Asli',
    description: 'Warna foto asli tanpa pemrosesan filter.',
    requiresOpenCv: false,
  },
  {
    value: 'magic-color',
    label: 'Magic Color',
    shortLabel: 'Magic',
    description: 'Mencerahkan kertas dan mempertahankan warna tinta atau stempel.',
    requiresOpenCv: true,
  },
  {
    value: 'bw-clean',
    label: 'B&W Clean',
    shortLabel: 'B&W',
    description: 'Hitam-putih tajam untuk menghilangkan bayangan secara merata.',
    requiresOpenCv: true,
  },
  {
    value: 'grayscale',
    label: 'Grayscale',
    shortLabel: 'Abu-abu',
    description: 'Skala abu-abu halus untuk dokumen teks standar.',
    requiresOpenCv: false,
  },
  {
    value: 'high-contrast',
    label: 'High Contrast',
    shortLabel: 'Kontras',
    description: 'Meningkatkan kontras teks dan mencerahkan latar kertas.',
    requiresOpenCv: false,
  },
];

export const DEFAULT_INSET_QUAD: CropQuad = {
  topLeft: { x: 0.08, y: 0.08 },
  topRight: { x: 0.92, y: 0.08 },
  bottomRight: { x: 0.92, y: 0.92 },
  bottomLeft: { x: 0.08, y: 0.92 },
};

export const FULL_FRAME_QUAD: CropQuad = {
  topLeft: { x: 0, y: 0 },
  topRight: { x: 1, y: 0 },
  bottomRight: { x: 1, y: 1 },
  bottomLeft: { x: 0, y: 1 },
};
