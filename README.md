# DocScan Web

Aplikasi web pemindai dokumen (*document scanner*) bergaya CamScanner yang berjalan **100% di sisi klien (client-side)**. Seluruh pemrosesan gambar, deteksi sudut kertas, koreksi perspektif, penyimpanan lokal, OCR, tanda tangan, dan pembuatan PDF dilakukan langsung di browser tanpa mengunggah dokumen ke server, tanpa login, dan tanpa watermark.

Live demo: **https://docscan-web.vercel.app**

## Fitur Utama

* **Kamera Langsung (Deteksi Tepi Real-Time):**
  * Viewfinder `getUserMedia` dengan overlay poligon OpenCV yang dihaluskan secara real-time, mode **Auto-Shutter** saat kertas stabil, sakelar kamera depan/belakang, kontrol lampu kilat (jika didukung perangkat), serta jepretan banyak halaman berturut-turut.
  * Fallback otomatis ke **Kamera Bawaan HP** (`capture="environment"`) bila browser tidak mendukung kamera langsung.
* **Akuisisi & Manajemen Halaman:**
  * Impor banyak foto dari galeri (`JPG`, `PNG`, `WebP`) maupun **impor/gabung file PDF** yang sudah ada (`pdfjs-dist` lazy-loaded).
  * Normalisasi gambar otomatis maks `2000 px`, drag-and-drop & tombol geser urutan, rotasi 90°, **Pilih Banyak** (putar, terapkan filter, atau hapus banyak halaman sekaligus), dan fitur **Urungkan (Undo)**.
* **Core Scanner OpenCV.js & Filter Web Worker:**
  * OpenCV 4.10.0 WASM dimuat secara *lazy* di Web Worker dengan disiplin `MatScope` dan antrean FIFO; filter dasar Canvas (`Grayscale`, `High Contrast`) juga dipindahkan ke Web Worker terpisah (`pixelFilter.worker.ts`) agar UI tetap mulus di HP.
  * Editor 4 sudut dengan **kaca pembesar (loupe 2x)**, *perspective warp*, filter non-destructive (**Original**, **Magic Color**, **B&W Clean**, **Grayscale**, **High Contrast**), serta aksi **Terapkan ke Semua Halaman**.
* **Ekspor PDF Pintar & Gambar:**
  * Tata letak **A4** (margin `24 pt`), **Auto-Fit**, dan **Mode KTP / Kartu** (depan & belakang dalam 1 halaman A4).
  * **Target Ukuran File PDF** otomatis (`Maks 2 MB`, `Maks 1 MB`, `Maks 500 KB`, `Maks 300 KB`) dengan penyesuaian kualitas & resolusi bertahap.
  * Ekspor sebagai **Gambar `.jpg`** (1 halaman) atau **`.zip`** berisi semua halaman JPG (`fflate`).
  * Pratinjau PDF (desktop & mobile) dan tombol **Bagikan** via `Web Share API`.
* **Tanda Tangan Lokal & OCR Lokal:**
  * Gambar tanda tangan sekali di kanvas sentuh, simpan secara lokal di IndexedDB, lalu tempel, geser, dan atur ukurannya di halaman mana saja sebelum ekspor.
  * Ekstraksi teks (**OCR lokal** `Tesseract.js` Web Worker untuk Bahasa Indonesia & Inggris) dengan pilihan halaman tunggal atau seluruh dokumen, salin ke clipboard, dan unduh `.txt`.
* **Penyimpanan Lokal, Backup/Restore & PWA:**
  * Penyimpanan otomatis multi-dokumen di IndexedDB (`Dexie.js` v2), disertai fitur **Cadangkan** & **Pulihkan** file `.zip`.
  * PWA installable & offline-ready (`vite-plugin-pwa`), termasuk **Web Share Target** (`share_target`) agar Android dapat mengirim foto/PDF langsung dari menu **Bagikan** ke DocScan Web.
  * *Code-splitting* otomatis (`React.lazy` & dynamic `import()`) untuk `pdf-lib`, `pdfjs-dist`, `tesseract.js`, `fflate`, dan modal berat.

## Tech Stack

* **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + `lucide-react`
* **Pemrosesan Gambar:** HTML5 Canvas 2D + Pixel Filter Web Worker + OpenCV.js 4.10.0 Web Worker
* **PDF & Arsip:** `pdf-lib` (export), `pdfjs-dist` (import), `fflate` (ZIP & backup)
* **OCR & Penyimpanan:** `tesseract.js` v6 + IndexedDB (`dexie` v4)
* **PWA & Pengujian:** `vite-plugin-pwa` (Workbox) + Vitest + `fake-indexeddb`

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

Proyek ini 100% statis (tanpa backend) dan terhubung otomatis ke **Vercel** (`npm run build` -> `dist`).
