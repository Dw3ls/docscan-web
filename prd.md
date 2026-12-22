## Product Requirements Document (PRD): DocScan Web

Dokumen ini dirancang agar bisa langsung disimpan sebagai `PRD.md` di root folder proyek Antigravity sebagai acuan tunggal (*single source of truth*) bagi AI agent selama proses pengembangan.

---

### 1. Ringkasan Produk & Tujuan

**DocScan Web** adalah aplikasi web pemindai dokumen (*document scanner*) bergaya CamScanner yang berjalan **100% di sisi klien (client-side)**. Pengguna dapat memotret atau mengunggah foto dokumen, meluruskan perspektif kertas yang miring, menjernihkan hasil pindaian dari bayangan, menyusun banyak halaman, lalu mengekspornya menjadi satu file PDF siap kirim tanpa mengunggah gambar ke server mana pun.

* **Target Pengguna:** Pelajar, mahasiswa, pencari kerja, dan pekerja kantoran yang perlu memindai berkas (KTP, ijazah, catatan, formulir, struk) dengan cepat dari HP maupun laptop tanpa menginstal aplikasi berat atau terganggu watermark.
* **Proposisi Nilai Utama:**
* **Privacy-First:** Semua pemrosesan gambar dan pembuatan PDF terjadi lokal di perangkat pengguna.
* **Tanpa Watermark & Tanpa Login:** Langsung bisa dipakai saat halaman dibuka.
* **Mobile-First & Offline-Ready:** Nyaman dioperasikan satu tangan di layar sentuh dan dapat dipasang sebagai PWA.



---

### 2. Ruang Lingkup & Batasan (*Scope & Non-Goals*)

Pembagian fase ini wajib dipatuhi agar pengerjaan di Antigravity tetap terukur dan tidak memicu kompleksitas berlebih sejak awal.

| Fase | Status | Fokus Utama |
| --- | --- | --- |
| **Fase 1 (MVP)** | Prioritas Utama | Input multi-gambar (galeri/kamera), manajemen halaman (rotasi, hapus, urutkan), filter dasar Canvas, ekspor PDF multi-halaman (`pdf-lib`). |
| **Fase 2 (Core Scanner)** | Lanjutan | Integrasi OpenCV.js / `jscanify` via Web Worker, deteksi 4 sudut kertas otomatis, editor geser 4 sudut manual, *perspective warp*, filter *Magic Color* & *B&W Adaptive Threshold*. |
| **Fase 3 (PWA & Polish)** | Lanjutan | Penyimpanan dokumen lokal di IndexedDB (`Dexie.js`), dukungan offline (PWA), pratinjau PDF, tombol bagikan via `Web Share API`, pengaturan tingkat kompresi. |

**Non-Goals (Secara Eksplisit Dilarang di Fase 1–3):**

* Tidak membuat backend server, REST API, autentikasi akun, atau penyimpanan cloud.
* Tidak menambahkan watermark pada hasil PDF.
* Tidak menyertakan fitur OCR (ekstraksi teks) atau tanda tangan digital sebelum Fase 3 selesai dan stabil.

---

### 3. Tech Stack & Arsitektur

* **Framework:** React + TypeScript + Vite
* **Styling:** Tailwind CSS (desain *mobile-first*, bersih, kontras tinggi, tombol ramah sentuhan)
* **Ikon:** `lucide-react`
* **Pemrosesan Gambar Dasar (Fase 1):** HTML5 Canvas 2D API
* **Computer Vision (Fase 2):** OpenCV.js (WebAssembly, dimuat secara *lazy* di dalam Web Worker) atau `jscanify`
* **Generator PDF:** `pdf-lib`
* **Penyimpanan Lokal (Fase 3):** IndexedDB menggunakan `Dexie.js`
* **PWA (Fase 3):** `vite-plugin-pwa`

---

### 4. Alur Pengguna Utama (*Core User Flow*)

1. **Masuk ke Workspace:** Pengguna membuka aplikasi dan melihat daftar dokumen tersimpan (atau *empty state* dengan tombol aksi besar di bagian bawah layar untuk kamera dan galeri).
2. **Ambil / Pilih Gambar:** Pengguna memotret dokumen lewat kamera atau memilih beberapa foto sekaligus dari galeri.
3. **Koreksi & Crop *(Fase 2)*:** Untuk setiap halaman, pengguna dapat memotong dan meluruskan dokumen dengan menggeser 4 titik sudut (*corner handles*).
4. **Filter & Rotasi:** Pengguna memilih preset tampilan dokumen (Original, Magic Color, Grayscale, B&W) dan memutar orientasi 90° bila perlu.
5. **Kelola Halaman:** Pengguna melihat semua halaman dalam grid dokumen, menambah halaman baru, menghapus halaman yang buram, atau mengubah urutan halaman.
6. **Ekspor PDF:** Pengguna menentukan nama file, ukuran kertas (Auto-Fit atau A4), dan kualitas kompresi, lalu mengunduh atau membagikan file `.pdf`.

---

### 5. Spesifikasi Fitur (*Functional Requirements*)

#### A. Input & Akuisisi Gambar

| ID | Fase | Fitur | Kriteria Penerimaan (*Acceptance Criteria*) |
| --- | --- | --- | --- |
| **FR-01** | Fase 1 | Upload dari Galeri | Mendukung pemilihan satu atau banyak gambar sekaligus (`JPG`, `PNG`, `WebP`) via input file standar. |
| **FR-02** | Fase 1 | Ambil Foto Kamera | Menyediakan tombol kamera menggunakan input file HTML dengan atribut `accept="image/*"` dan `capture="environment"` agar memakai kamera bawaan HP yang tajam dan mendukung autofokus. |
| **FR-03** | Fase 1 | Normalisasi Ukuran Gambar | Gambar beresolusi sangat besar otomatis di-downscale dengan sisi terpanjang maksimal **2000 px** saat masuk ke memori agar browser HP tidak crash. |

#### B. Manajemen Halaman Dokumen

| ID | Fase | Fitur | Kriteria Penerimaan (*Acceptance Criteria*) |
| --- | --- | --- | --- |
| **FR-04** | Fase 1 | Daftar & Pratinjau Halaman | Menampilkan seluruh halaman dalam grid bernomor urut (Halaman 1, 2, dst.) lengkap dengan tombol tambah halaman baru. |
| **FR-05** | Fase 1 | Rotasi & Hapus Halaman | Setiap halaman bisa diputar 90° searah atau berlawanan jarum jam, serta dapat dihapus dengan konfirmasi ringan atau opsi *undo*. |
| **FR-06** | Fase 1 | Pengaturan Urutan Halaman | Pengguna dapat mengubah urutan halaman (via *drag-and-drop* atau tombol geser kiri/kanan yang nyaman di layar sentuh). |

#### C. Editor Pemindaian & Filter

| ID | Fase | Fitur | Kriteria Penerimaan (*Acceptance Criteria*) |
| --- | --- | --- | --- |
| **FR-07** | Fase 1 | Filter Dasar Canvas | Tersedia minimal 3 preset real-time via Canvas 2D: **Original**, **Grayscale**, dan **High Contrast** (meningkatkan kontras teks dan mencerahkan latar). |
| **FR-08** | Fase 2 | Deteksi Tepi & Crop 4 Sudut | Sistem mendeteksi 4 sudut kertas secara otomatis. Pengguna dapat menarik 4 titik sudut secara manual di atas kanvas (disertai indikator kaca pembesar/*loupe* saat jari menekan titik sudut agar tidak tertutup jari). |
| **FR-09** | Fase 2 | *Perspective Transform* | Setelah crop dikonfirmasi, dokumen yang miring diluruskan menjadi bidang persegi panjang datar sesuai rasio proporsionalnya. |
| **FR-10** | Fase 2 | Filter Dokumen Lanjutan | Menambahkan preset **Magic Color** (penguatan warna teks & pembersihan latar) dan **B&W Clean** (*Adaptive Thresholding* OpenCV untuk menghilangkan bayangan). |
| **FR-11** | Fase 2 | *Non-Destructive Editing* | Aplikasi selalu menyimpan gambar mentah asli (`originalBlob`) sehingga pengguna bisa kembali mengubah titik crop atau mengganti filter tanpa merusak kualitas gambar berulang kali. |

#### D. Ekspor & Penyimpanan

| ID | Fase | Fitur | Kriteria Penerimaan (*Acceptance Criteria*) |
| --- | --- | --- | --- |
| **FR-12** | Fase 1 | Ekspor ke PDF (`pdf-lib`) | Menggabungkan seluruh halaman sesuai urutan saat ini menjadi 1 file `.pdf` yang langsung terunduh ke perangkat. |
| **FR-13** | Fase 1 | Opsi Ekspor PDF | Pengguna dapat mengubah nama file (default: `Scan_YYYYMMDD_HHmm.pdf`), memilih ukuran halaman (**A4** dengan margin rapi atau **Auto-Fit** sesuai dimensi gambar), dan memilih tingkat kompresi JPEG (default kualitas `0.8`). |
| **FR-14** | Fase 3 | Riwayat Dokumen Lokal | Dokumen dan halamannya tersimpan otomatis di IndexedDB sehingga tidak hilang saat tab di-refresh atau ditutup. |
| **FR-15** | Fase 3 | PWA & Web Share | Aplikasi dapat diinstal ke *Home Screen*, berjalan offline, dan mendukung tombol **Share PDF** langsung ke WhatsApp/Email via `navigator.share` (dengan fallback unduh biasa bila browser tidak mendukung). |

---

### 6. Kebutuhan Non-Fungsional & Guardrails Teknis

* **Performa & Responsivitas:**
* Pembuatan PDF untuk 10 halaman harus selesai dalam waktu di bawah 3 detik di perangkat kelas menengah.
* Ukuran file PDF hasil ekspor 10 halaman maksimal 2–3 MB (wajib konversi ke JPEG sebelum dimasukkan ke `pdf-lib`, dilarang menyematkan PNG mentah).


* **Manajemen Memori (Kritis untuk Fase 2):**
* Semua URL objek (`URL.createObjectURL`) wajib dibersihkan dengan `URL.revokeObjectURL` saat komponen *unmount* atau gambar dihapus.
* Setiap instans `cv.Mat` di OpenCV.js wajib dipanggilkan `.delete()` di dalam blok `try...finally` untuk mencegah kebocoran memori WebAssembly.
* Modul OpenCV.js hanya boleh dimuat saat fitur scanner lanjutan dipanggil (*lazy load*) dan dijalankan di **Web Worker** agar UI tidak macet.


* **Desain UI/UX Mobile-First:**
* Area sentuh (*touch target*) semua tombol utama minimal `44x44 px`.
* Aksi utama (tambah foto, simpan, ekspor PDF) ditempatkan di area bawah layar agar mudah dijangkau ibu jari.
* Menampilkan indikator proses (*loading spinner* atau *progress bar*) saat merender filter maupun membuat PDF.



---

### 7. Struktur Data Inti (*Shared Data Model*)

Model data berikut wajib digunakan sejak Fase 1 agar transisi ke Fase 2 (OpenCV) dan Fase 3 (IndexedDB) tidak memerlukan perombakan struktur state:

```typescript
export type FilterMode =
  | 'original'
  | 'grayscale'
  | 'high-contrast'
  | 'magic-color' // Fase 2
  | 'bw-clean';   // Fase 2

export type PaperSize = 'a4' | 'auto-fit';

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
  originalBlob: Blob;          // Gambar mentah (sudah di-downscale max 2000px)
  processedBlob: Blob | null;  // Hasil akhir setelah crop, rotasi, dan filter
  rotation: 0 | 90 | 180 | 270;
  filter: FilterMode;
  cropQuad: CropQuad | null;   // Null pada Fase 1, diisi otomatis/manual pada Fase 2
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
}

```

---

### 8. Kriteria Selesai per Milestone (*Definition of Done*)

* **Selesai Fase 1:** Aplikasi lolos `npm run build` tanpa error TypeScript, bebas *console error*, pengguna bisa mengunggah minimal 3 foto, memutar dan mengurutkan ulang halaman, menerapkan filter dasar, dan membuka file PDF hasil unduhan dengan seluruh halaman tampil tajam tanpa terpotong.
* **Selesai Fase 2:** Foto kertas miring dengan pencahayaan tidak merata dapat diluruskan lewat 4 titik sudut manual/otomatis, menghasilkan teks kontras pada mode *B&W Clean*, dan tidak mengalami lonjakan RAM saat memproses 10 gambar berturut-turut.
* **Selesai Fase 3:** Dokumen tetap ada setelah browser di-refresh, dapat dibuka saat mode pesawat (offline), dan lulus audit dasar PWA.

Simpan dokumen ini sebagai `PRD.md` di dalam folder proyekmu sebelum memulai sesi pertama di Antigravity agar setiap instruksi berikutnya cukup merujuk pada ID fitur (misalnya: *"Kerjakan FR-01 sampai FR-07 serta FR-12 dan FR-13 sesuai PRD.md"*).
