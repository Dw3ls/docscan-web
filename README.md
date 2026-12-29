# DocScan Web

Aplikasi web pemindai dokumen (*document scanner*) bergaya CamScanner yang berjalan **100% di sisi klien (client-side)**. Seluruh pemrosesan gambar, deteksi sudut kertas, koreksi perspektif, penyimpanan lokal, OCR, tanda tangan, dan pembuatan PDF dilakukan langsung di browser tanpa mengunggah dokumen ke server, tanpa login, dan tanpa watermark.

Live demo: **https://docscan-web.vercel.app**

## Fitur Utama

* **Kamera Langsung (Deteksi Tepi Real-Time):**
  * Viewfinder `getUserMedia` dengan overlay poligon OpenCV (`fastMode` 256 px), mode **Auto-Shutter** saat kertas stabil, sakelar kamera depan/belakang, kontrol lampu kilat (jika didukung perangkat), serta jepretan banyak halaman berturut-turut.
  * Fallback otomatis ke **Kamera Bawaan HP** (`capture="environment"`) bila browser tidak mendukung kamera langsung.
* **Akuisisi & Manajemen Halaman:**
  * Impor banyak foto dari galeri (`JPG`, `PNG`, `WebP`), **impor/gabung file PDF** (`pdfjs-dist` lazy-loaded), **drag-and-drop global**, tempel screenshot (`Ctrl+V`), serta mode **Coba Dokumen Sampel** 1 klik.
  * Normalisasi gambar otomatis maks `2000 px`, drag-and-drop & tombol geser urutan, rotasi 90°, **Pilih Banyak** (putar, terapkan filter, atau hapus massal), dan fitur **Urungkan (Undo)**.
* **Editor Pemindaian & Filter Non-Destructive:**
  * Editor 4 sudut dengan **kaca pembesar (loupe 2x)** dan *perspective warp* via OpenCV.js 4.10.0 WASM Web Worker (`MatScope` LIFO cleanup).
  * Preset filter (**Original**, **Magic Color**, **B&W Clean**, **Grayscale**, **High Contrast**), slider **Kecerahan & Kontras** (`-40` sampai `+40`), tombol tahan **Bandingkan Foto Asli**, **Zoom 2x**, pintasan keyboard (`Ctrl+S`, `r`, `Shift+R`), serta **Terapkan ke Semua Halaman**.
* **Ekspor PDF Pintar & Gambar:**
  * Tata letak **A4** (margin `24 pt` atau **Tanpa Margin**), **Auto-Fit**, dan **Mode KTP / Kartu** (depan & belakang dalam 1 halaman A4).
  * Opsi **nomor halaman (`1 / N`)**, metadata judul PDF otomatis, serta **Target Ukuran File PDF** (`Maks 2 MB`, `Maks 1 MB`, `Maks 500 KB`, `Maks 300 KB`).
  * Ekspor **Gambar `.jpg`** (1 halaman) atau **`.zip`** berisi semua halaman (`fflate`), pratinjau PDF, dan tombol **Bagikan** via `Web Share API`.
* **Tanda Tangan Lokal & OCR Lokal:**
  * Kanvas tanda tangan sentuh tersimpan di IndexedDB (dapat ditempel, digeser, dan diubah ukurannya pada halaman mana saja).
  * Ekstraksi teks (**OCR lokal** `Tesseract.js` Web Worker untuk Bahasa Indonesia & Inggris) per halaman atau seluruh dokumen, salin ke clipboard, dan unduh `.txt`.
* **Manajemen Dokumen, PWA & Navigasi:**
  * Multi-dokumen lokal di IndexedDB (`Dexie.js` v2) dengan pencarian, **sortir** (Terbaru, Terlama, Judul A-Z, Halaman Terbanyak), ubah nama, **duplikat**, hapus cascade, serta **Cadangkan / Pulihkan** file `.zip`.
  * PWA installable & offline-ready (`vite-plugin-pwa`), **Web Share Target** (`share_target`), dan sinkronisasi tombol **Back** browser/Android (`popstate`).

## Arsitektur Performa & Desain

* **Design System (`DESIGN.md`):** *Archival Paper Desk & Optical Viewfinder* dengan tema **Light ("Meja Kertas")** dan **Dark ("Ruang Gelap")**, tipografi `Plus Jakarta Sans` + `IBM Plex Mono` (`tabular-nums`), dan siku optik `.optical-frame`.
* **Off-Main-Thread Workers:** Decode, rotasi, filter, brightness/contrast (LUT 256 entri), dan kompresi JPEG/thumbnail dijalankan dengan `OffscreenCanvas` di dalam `opencv.worker.ts` dan `pixelFilter.worker.ts` (dengan fallback otomatis).
* **Responsivitas & Kecepatan:** Pratinjau editor cached `960 px` dengan `AbortController`, pre-warm OpenCV.js saat browser idle, single-pass impor (`originalBlob` + `thumbnailBlob`), dan **Zero-Reencode PDF Fast Path**.
* **Code-Splitting:** Modal berat serta library `pdf-lib`, `pdfjs-dist`, `tesseract.js`, dan `fflate` dimuat secara *lazy* sesuai kebutuhan.

## Tech Stack

* **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + `lucide-react`
* **Pemrosesan Gambar:** HTML5 Canvas 2D + `OffscreenCanvas` Workers + OpenCV.js 4.10.0 Web Worker
* **PDF & Arsip:** `pdf-lib` (export), `pdfjs-dist` (import), `fflate` (ZIP & backup)
* **OCR & Penyimpanan:** `tesseract.js` v6 + IndexedDB (`dexie` v4)
* **PWA & Pengujian:** `vite-plugin-pwa` (Workbox) + Vitest + `fake-indexeddb` (5 suite, 23 unit tests)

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

# 5. Uji build produksi (PWA aktif penuh)
npm run preview
```

## Deploy

Proyek ini 100% statis (tanpa backend) dan terhubung otomatis ke **Vercel** (`npm run build` -> `dist`) dengan header keamanan dan caching dikonfigurasi melalui `vercel.json`.
