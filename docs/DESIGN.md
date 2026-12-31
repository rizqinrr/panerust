# DESIGN.md: PaneRust Visual & Interaction Direction

Dokumen ini adalah sumber arah desain (*design direction*) untuk UI **PaneRust** (mengacu pada `antislop` R-37, `antislop-ui`, `antislop-human`, dan `antislop-layoutmobile`).

---

## 1. Design Read & Three Dials

> Reading this as: **Home Server Control Panel & Backup File Manager** untuk **penggunaan pribadi di jaringan LAN (desktop & HP)**, dengan gaya visual **Botanical Workshop Instrument** (putih bersih, hijau sage, aksen terracotta/rust, geometri kotak tegas dengan umpan balik tombol taktil), dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.

- **ENERGY 1 (Calm):** Panel operasional yang dibuka setiap hari harus tenang, cepat dipindai, dan tidak berisik secara visual. Tidak ada hero promosi, gradasi dekoratif, atau efek neon.
- **RHYTHM 2 (Balanced):** Komposisi tiap halaman menyesuaikan keputusan nyata yang diambil pengguna (bukan copy-paste 4 kartu identik di setiap halaman). Strip ringkasan hardware, daftar container interaktif, dan tabel file backup masing-masing memakai layout yang paling pas untuk datanya.
- **MOTION 1 (Tactile Hover & Press Only):** Tidak ada animasi masuk (*fade-up*), tidak ada elemen melayang, tidak ada dot yang berkedip tanpa henti (*infinite pulse*). Gerak dibatasi pada transisi cepat (`120ms`) untuk respons tombol (`hover`, `active` tekan fisik, `focus-visible`), pembukaan modal, dan progress bar upload nyata.

---

## 2. Identitas Visual & Alasan Setiap Keputusan (R-31)

| Elemen | Keputusan | Alasan (1 Baris) |
| :--- | :--- | :--- |
| **Karakter Bentuk** | Kotak tegas (`border-radius: 2px` untuk tombol/input, `4px` untuk panel/modal, `2px` untuk badge status). | Memperkuat rasa panel instrumen fisik yang presisi, bebas dari tren serba-pil (*pill slop*), dan memaksimalkan ruang layar HP. |
| **Elevasi & Border** | Panel datar dengan `border: 1px solid #C8D0C4`; bayangan keras (*hard shadow*) hanya dipakai pada tombol & modal. | Menghindari tampilan melayang serba-blur (`R-10`, `R-12`) sehingga batas antar panel tetap tajam bahkan di layar dengan kontras rendah. |
| **Palet Warna** | Putih kertas hangat (`#F6F7F4` / `#FFFFFF`) + Hijau Sage (`#3D6348`) + Aksen Rust Terracotta (`#A8431E`). | Memenuhi arah warna putih + hijau sage, sementara Rust Terracotta menyatu secara alami dengan sage, mencerminkan nama **PaneRust**, dan menjadi penanda tegas untuk aksi berbahaya / peringatan suhu & disk. |
| **Tipografi** | `IBM Plex Sans` (UI) + `IBM Plex Mono` (`tabular-nums` untuk CPU %, RAM, suhu, ukuran file, IP, dan log container). Di-host lokal (WOFF2) di `frontend/public/fonts/`. | Memberi karakter instrumen teknis yang mudah dibaca, angka tidak bergoyang saat polling real-time, dan 100% jalan offline di LAN tanpa CDN Google Fonts. |
| **Ikon** | `lucide-react` (`strokeWidth={1.75}`, ukuran konsisten `16px` / `18px`) hanya untuk makna fungsional (status, aksi file, kontrol container), tanpa emoji dekoratif. | Ringan dengan tree-shaking, stroke sedikit lebih tegas agar selaras dengan garis panel kotak, dan selalu dipasangkan dengan teks atau `aria-label`. |
| **Tema** | Light mode tetap (putih & sage) sesuai identitas yang dipilih pengguna. | Panel rumah tangga harian yang cepat dibaca di siang hari di HP; satu tema yang benar-benar matang jauh lebih baik daripada dua tema setengah jadi (`R-21`, `R-34`). |

---

## 3. Palet Warna Terverifikasi WCAG AA (R-25, R-29)

Seluruh pasangan warna di bawah telah dihitung langsung menggunakan `antislop-human/contrast-check.py` (standar minimal: **4.5:1** teks normal, **3.0:1** batas komponen/ikon non-teks).

### 3.1 Neutrals (Putih Kertas Hangat & Tinta Gelap)

| Token CSS | Hex | Fungsi | Rasio Kontras Terverifikasi |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F6F7F4` | Latar halaman utama (putih bersemu sage halus, tidak steril) | Base canvas |
| `--bg-surface` | `#FFFFFF` | Latar panel, kartu, tabel, input, dan modal | Base surface |
| `--bg-subtle` | `#EEF1EB` | Latar header tabel, strip info, tab pasif, baris hover | Base subtle |
| `--border-subtle` | `#C8D0C4` | Garis pemisah struktural antar panel & baris tabel | Struktural |
| `--border-strong` | `#6F7F6B` | Garis batas tombol sekunder, input, checkbox, dan kontrol aktif | **4.26:1** vs `#FFFFFF` / **3.97:1** vs `#F6F7F4` (PASS 3:1 UI) |
| `--ink-primary` | `#182019` | Teks utama, judul, nilai metrik | **16.67:1** vs `#FFFFFF` / **15.51:1** vs `#F6F7F4` (PASS AA/AAA) |
| `--ink-secondary` | `#4B574C` | Label field, metadata, waktu modifikasi, subtitle | **7.59:1** vs `#FFFFFF` / **7.06:1** vs `#F6F7F4` / **6.66:1** vs `#EEF1EB` (PASS AA/AAA) |

### 3.2 Core Brand: Hijau Sage (Aksi Utama, Status Sehat, Tab Aktif, Conservation ON)

| Token CSS | Hex | Fungsi | Rasio Kontras Terverifikasi |
| :--- | :--- | :--- | :--- |
| `--sage-primary` | `#3D6348` | Tombol primer, indikator aktif, toggle ON, progress bar normal | **6.83:1** (teks `#FFFFFF` di atasnya, PASS AA) |
| `--sage-hover` | `#2F5039` | State `:hover` tombol primer & warna `:focus-visible` ring | **9.02:1** vs `#FFFFFF` (PASS AA/AAA) |
| `--sage-active` | `#243F2C` | State `:active` (ditekan) & hard-edge shadow tombol primer | Gelap penuh saat ditekan |
| `--sage-soft` | `#E4EDE6` | Latar status sehat (`running`, `healthy`, `ON`), highlight aktif | Dengan `--sage-ink`: **8.57:1** (PASS AA/AAA) |
| `--sage-ink` | `#254830` | Teks & ikon di atas `--sage-soft` | **8.57:1** vs `#E4EDE6` (PASS AA/AAA) |

### 3.3 Accent Saran: Rust Terracotta (Aksi Destruktif, Protected Warning, Alert Panas/Penuh)

Digunakan **hanya pada momen kunci** (1 aksen terarah, bukan disebar ke semua elemen): tombol Stop/Delete/Poweroff, peringatan container terproteksi (`immich_postgres`), suhu CPU tinggi (`>= 75°C`), dan penggunaan disk kritis (`>= 85%`).

| Token CSS | Hex | Fungsi | Rasio Kontras Terverifikasi |
| :--- | :--- | :--- | :--- |
| `--rust-primary` | `#A8431E` | Tombol destruktif (Hapus, Stop, Reboot/Poweroff) & bar kritis | **6.02:1** (teks `#FFFFFF` di atasnya, PASS AA) |
| `--rust-hover` | `#8C3515` | State `:hover` tombol destruktif | **7.97:1** vs `#FFFFFF` (PASS AA/AAA) |
| `--rust-active` | `#6F280F` | State `:active` & hard-edge shadow tombol destruktif | Gelap penuh saat ditekan |
| `--rust-soft` | `#FBECE6` | Latar banner error, status `exited`/`unhealthy`, konfirmasi bahaya | Dengan `--rust-ink`: **7.46:1** (PASS AA/AAA) |
| `--rust-ink` | `#863012` | Teks & ikon di atas `--rust-soft` | **7.46:1** vs `#FBECE6` (PASS AA/AAA) |

### 3.4 Status Peringatan Non-Destruktif (Opsional untuk `restarting` / RAM `>= 80%`)

| Token CSS | Hex | Fungsi | Rasio Kontras Terverifikasi |
| :--- | :--- | :--- | :--- |
| `--amber-soft` | `#FDF4E3` | Latar peringatan ringan (RAM tinggi, container restarting) | Dengan `--amber-ink`: **6.78:1** (PASS AA) |
| `--amber-ink` | `#7A4B08` | Teks & ikon peringatan ringan | **6.78:1** vs `#FDF4E3` (PASS AA) |

---

## 4. Sistem Tombol Kotak Taktil & Interaksi (R-32, R-39)

Walaupun bentuknya kotak bersih, setiap elemen interaktif wajib memberi umpan balik fisik yang jelas pada kursor, hover, tekan, fokus keyboard, dan state disabled.

### 4.1 Aturan Dasar Interaksi (Base CSS)
- Semua elemen interaktif aktif (`button:not(:disabled)`, `a[href]`, `select:not(:disabled)`, `input[type="checkbox"]:not(:disabled)`, `label[for]`) wajib memakai `cursor: pointer`.
- Semua kontrol `disabled` wajib memakai `cursor: not-allowed`, tidak merespons hover/press, dan memiliki visual teredam yang jelas (`opacity: 0.55`).
- Fokus keyboard (`:focus-visible`): `outline: 2px solid #2F5039; outline-offset: 2px;` (kontras 9.02:1 di atas putih). Dilarang keras memakai `outline: none` tanpa pengganti.
- Hormati `@media (prefers-reduced-motion: reduce)`: perubahan warna & border tetap berjalan, tetapi `transform: translateY(...)` dimatikan.

### 4.2 Varian Tombol (Satu Sistem Konsisten)
1. **Primary (`btn-primary`):** latar `--sage-primary`, teks putih, `border: 1px solid #243F2C`, hard-edge bawah `box-shadow: 0 2px 0 #1C3223`.
   - `:hover` -> latar menjadi `--sage-hover`, border menajam.
   - `:active` -> `transform: translateY(1px)`, `box-shadow: 0 1px 0 #1C3223`, latar `--sage-active`.
2. **Secondary (`btn-secondary`):** latar `--bg-surface`, teks `--ink-primary`, `border: 1px solid --border-strong`, hard-edge bawah `box-shadow: 0 2px 0 #C8D0C4`.
   - `:hover` -> latar `--bg-subtle`, border menjadi `--sage-primary`.
   - `:active` -> `transform: translateY(1px)`, `box-shadow: 0 1px 0 #C8D0C4`, latar `--sage-soft`.
3. **Danger (`btn-danger`):** latar `--rust-primary`, teks putih, `border: 1px solid #6F280F`, hard-edge bawah `box-shadow: 0 2px 0 #591F0B`.
   - `:hover` -> latar `--rust-hover`.
   - `:active` -> `transform: translateY(1px)`, `box-shadow: 0 1px 0 #591F0B`, latar `--rust-active`.
4. **Ghost / Row Action (`btn-ghost`):** latar transparan, `border: 1px solid transparent`, teks `--ink-secondary`.
   - `:hover` -> latar `--bg-subtle`, `border-color: --border-subtle`, teks `--ink-primary`.
   - `:active` -> latar `--sage-soft`, teks `--sage-ink`.

### 4.3 Kartu Tautan (Quick App Links) & Toggle Switch
- **Quick App Card:** kotak putih `border: 1px solid --border-subtle`, hard-edge `0 2px 0 #DDE3DA`. Saat `:hover`, border berubah ke `--sage-primary`, latar ke `#FAFBF9`, dan kartu naik ringan `translateY(-1px)`. Saat `:active`, kembali turun `translateY(0)` dengan border `--sage-hover`.
- **Conservation Mode Toggle:** `<button role="switch" aria-checked={...}>` berbingkai kotak tegas dengan label teks eksplisit (`LIMIT 60% ON` / `LIMIT 60% OFF`) agar tidak pernah bergantung pada warna saja (C-4).

---

## 5. Arsitektur Layar & Responsivitas 3-State (R-03, R-05)

Tidak memakai template "sidebar kiri + 4 kartu stat sama besar + grafik kosong + tabel generik".

### 5.1 Shell Navigasi
- **Top Header (Ringkas, `56px`):** kiri menampilkan nama `PaneRust` + hostname/IP LAN aktual; kanan menampilkan status baterai singkat (real data) + tombol `Logout`.
- **Desktop & Tablet (`>= 640px`):** tab horizontal menyatu di bawah/dalam header (`Dashboard`, `Docker`, `Files`) dengan indikator garis bawah tegas `2px` `--sage-primary` pada tab aktif.
- **Mobile (`< 640px`):** tab berpindah menjadi **fixed bottom bar** (`height: 56px + env(safe-area-inset-bottom)`) dengan 3 tombol berlabel teks + ikon (`>= 44x44px`), dan `<main>` diberi `padding-bottom: 80px` agar item terbawah tidak pernah tertutup bar.

### 5.2 Tiga Breakpoint Reflow Nyata
- **Mobile (`< 640px`):** 1 kolom penuh; tombol aksi minimum `44x44px` dengan jarak antar tombol minimal `8px`; daftar container & daftar file reflow menjadi kartu baris vertikal ringkas (zero horizontal scroll).
- **Tablet (`640px - 1023px`):** grid 2 kolom untuk telemetri & shortcut; tabel file menyembunyikan kolom sekunder atau memadatkannya ke sub-baris.
- **Desktop (`>= 1024px`):** kontainer terpusat `max-width: 1120px`, komposisi terstruktur sesuai prioritas kerja tiap tab.

### 5.3 Fokus Kerja per Halaman (C-3)
1. **Login:** kotak form terpusat sederhana, label eksplisit untuk Username & Password, pesan error jelas (termasuk rate-limit 429).
2. **Dashboard:**
   - Baris atas (fokus utama): **Health Strip** (CPU % + Suhu °C + RAM/Swap dengan meteran batang kotak) berdampingan dengan **Battery & Conservation Mode Panel** (persentase, status charge, tombol toggle Limit 60%).
   - Bagian tengah: **Disk Partisi Fisik** (hanya mount fisik nyata dengan meteran kapasitas) + **Quick App Links** (kartu link dari `apps.json`).
   - Bagian bawah (terpisah jelas): **Server Power Control** (tombol `Reboot` & `Poweroff` yang membuka modal verifikasi ulang password admin).
3. **Docker:**
   - Baris atas: filter pencarian nama container + tombol refresh manual + indikator apakah live stats aktif.
   - Daftar container: nama container, status real (badge kotak dengan teks, tanpa dot berkedip), image, port, metrik CPU % & RAM MB (dimuat terpisah dari `/api/docker/stats`), serta tombol aksi (`Start`/`Stop`/`Restart`, `Logs`). Container yang masuk `protected_containers` ditandai badge `Protected` dan tombol Stop/Restart-nya membuka modal ketik nama container.
   - **Live Logs Drawer/Modal:** latar gelap kontras tinggi khusus pembacaan log (`#182019` teks `#EEF1EB`, font `IBM Plex Mono`), tombol Pause/Resume auto-scroll, tombol Clear, dan `Escape` menutup modal sekaligus memutus koneksi SSE.
4. **Files (Backup File Manager):**
   - Baris toolbar: Breadcrumb direktori + sisa ruang disk partisi backup + tombol `Folder Baru` + tombol `Upload File` (multi-file sequential) + kotak pencarian nama file di folder aktif.
   - Panel progres upload (muncul hanya saat upload aktif): menampilkan nama file yang sedang diunggah, antrean `1 / N`, persentase + progress bar kotak, dan tombol `Batal`.
   - Daftar file/folder: nama (ikon folder/file), ukuran (`tabular-nums`), tanggal ubah, dan aksi (`Download`, `Rename`, `Hapus`). Konfirmasi eksplisit jika nama file bentrok saat upload atau saat menghapus.

### 5.4 Wajib 3 State Data (R-27)
Setiap tampilan data (Dashboard, Docker, Logs, Files) wajib menyediakan komponen `StateView`:
- **Loading:** menyebut apa yang sedang dimuat ("Memuat daftar container Docker..."), bukan spinner kosong.
- **Empty:** menyebut alasan kosong + 1 aksi lanjutan ("Folder backup masih kosong. Unggah file atau buat folder baru.").
- **Error:** menyebut penyebab gagal + tombol `Coba Lagi` (bukan sekadar "Error").

---

## 6. Checklist Anti-Slop Delivery Gate (Wajib Sebelum Selesai)

Sebelum setiap fase UI dinyatakan selesai, wajib lolos verifikasi:
- [ ] Zero em dash (`—`) pada seluruh copy UI (`R-02`).
- [ ] Zero data palsu, angka inventif, atau label placeholder tak jujur (`R-17`, `R-38`).
- [ ] Seluruh kontras teks >= 4.5:1 dan kontrol non-teks >= 3:1 sesuai tabel Bagian 3 (`R-25`).
- [ ] Semua tombol/link/toggle/modal benar-benar berfungsi & bisa ditutup dengan `Escape` (`R-26`, `R-32`).
- [ ] Semua kontrol interaktif memiliki `cursor: pointer`, state `:hover`, `:active`, `:disabled`, dan `:focus-visible` (`R-39`).
- [ ] Layout dicek di 3 lebar (mobile `390px`, tablet `768px`, desktop `1280px`) tanpa horizontal overflow dan tap target mobile >= `44x44px` (`R-03`, `R-35`).
- [ ] Build jalan bersih dan seluruh kontrol diuji klik satu per satu tanpa console error (`R-35`).
