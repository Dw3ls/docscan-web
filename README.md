# DocScan Web

Aplikasi web pemindai dokumen (*document scanner*) bergaya CamScanner yang berjalan **100% di sisi klien (client-side)**. Seluruh pemrosesan gambar, deteksi sudut kertas, koreksi perspektif, penyimpanan lokal, dan pembuatan PDF dilakukan langsung di browser tanpa mengunggah dokumen ke server, tanpa login, dan tanpa watermark.

## Fitur Utama

* **Akuisisi Gambar & Manajemen Halaman (Fase 1 - MVP):**
  * Impor banyak foto sekaligus dari galeri (`JPG`, `PNG`, `WebP`) atau potret langsung dari kamera belakang (`capture="environment"`).
  * Satu tombol utama **Buat PDF** (di beranda) dan **Tambah Halaman** (di workspace) dengan pilihan **Pilih dari Galeri** atau **Gunakan Kamera**.
  * Normalisasi gambar otomatis ke sisi terpanjang maksimal `2000 px` agar hemat memori di browser HP.
  * Susun ulang urutan halaman (tombol geser kiri/kanan ramah layar sentuh dan drag-and-drop), rotasi 90°, serta hapus halaman dengan fitur **Urungkan (Undo)**.
  * Ekspor PDF multi-halaman berbasis `pdf-lib` dengan kompresi JPEG (`0.6`, `0.8`, `0.92`) dan pilihan ukuran kertas **A4** (margin `24 pt`) atau **Auto-Fit**.
* **Core Scanner OpenCV.js (Fase 2):**
  * Aset OpenCV 4.10.0 WASM dimuat secara *lazy* dari `public/opencv/opencv.js` di dalam **Web Worker** dengan antrean FIFO dan *Transferable Objects*.
  * Manajemen memori WASM ketat menggunakan utilitas `MatScope` di dalam blok `try...finally`.
  * Deteksi 4 sudut kertas otomatis (`DETECT_QUAD`) dan editor geser sudut manual dilengkapi **kaca pembesar (loupe 2x)** serta validasi poligon konveks.
  * Setelah memotret dari kamera, editor **Crop** langsung terbuka dengan deteksi otomatis 4 sudut kertas.
  * Koreksi perspektif (*perspective warp*) dan filter non-destructive langsung dari `originalBlob`: **Original**, **Magic Color**, **B&W Clean** (`ADAPTIVE_THRESH_GAUSSIAN_C`), **Grayscale**, dan **High Contrast**, termasuk aksi **Terapkan ke Semua Halaman**.
* **Penyimpanan Lokal, PWA Offline, & Web Share (Fase 3):**
  * Manajemen multi-dokumen tersimpan otomatis di IndexedDB (`Dexie.js`) dengan 2 tabel terpisah (`documents` & `pages`) dan thumbnail ringan maks `360 px`.
  * Konfigurasi PWA (`vite-plugin-pwa`) dengan *runtime caching* `CacheFirst` (`opencv-wasm-cache`) sehingga file OpenCV besar tidak membebani muatan awal namun tetap siap offline.
  * Pratinjau PDF (tersemat di desktop & tautan tab baru untuk mobile), indikator ruang penyimpanan lokal, status offline, dan tombol **Bagikan** via `Web Share API`.

## Tech Stack

* **Frontend:** React 19 + TypeScript + Vite 6
* **Styling & Ikon:** Tailwind CSS v4 + `lucide-react`
* **Pemrosesan Gambar:** HTML5 Canvas 2D API + OpenCV.js 4.10.0 (Web Worker)
* **PDF Generator:** `pdf-lib`
* **Penyimpanan & PWA:** IndexedDB (`dexie`) + `vite-plugin-pwa` (Workbox)
* **Pengujian:** Vitest + `fake-indexeddb`

## Struktur Folder

```text
docscan-web/
├── public/
│   ├── favicon.svg
│   ├── icons/                      # Ikon PWA (192, 512, maskable, apple-touch-icon)
│   └── opencv/opencv.js            # Runtime OpenCV 4.10.0 WASM lokal (lazy load)
├── src/
│   ├── __tests__/                  # Unit test Vitest (nama file, geometri quad, IndexedDB)
│   ├── components/                 # Komponen UI mobile-first
│   ├── db/                         # Skema Dexie & repository transaksional
│   ├── hooks/                      # Custom hooks state, Object URL, dan status PWA
│   ├── services/                   # Image processor, OpenCV client, generator & aksi PDF
│   ├── types/                      # Shared Data Model (ScannedPage, FilterMode, dll.)
│   ├── utils/                      # Helper nama file, UUID aman HTTP LAN, geometri quad
│   └── workers/                    # Web Worker OpenCV & kontrak pesan
├── test-assets/                    # Gambar sampel untuk uji deteksi sudut & downscale
├── prd.md                          # Product Requirements Document
└── vite.config.ts
```

## Menjalankan Secara Lokal

```bash
# 1. Pasang dependensi
npm install

# 2. Jalankan server pengembangan
npm run dev

# 3. Jalankan unit test
npm test

# 4. Build produksi (termasuk Service Worker & manifest PWA)
npm run build

# 5. Uji hasil build produksi (PWA aktif penuh di mode preview)
npm run preview
```

## Deploy ke Hosting HTTPS

Aplikasi ini 100% statis (tanpa backend). Agar fitur **Install PWA**, **Mode Offline Service Worker**, dan **Web Share API** aktif penuh di HP, deploy ke hosting HTTPS seperti **Vercel**, **Cloudflare Pages**, atau **Netlify** dengan pengaturan:

* **Build Command:** `npm run build`
* **Output Directory:** `dist`
