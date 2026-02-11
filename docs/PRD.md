# PRD — PaneRust

**Nama Proyek:** `panerust`
**Lokasi Proyek:** `/media/rizqi/DATA/01_Coding/www/server/panerust`
**Target Server:** Home Server Lenovo G40-30 (`192.168.10.10:1111`, Ubuntu 26.04.1 LTS, Celeron N2830 2-core, RAM 3.2 GiB)
**Status:** Siap Implementasi (Desain Final)
**Tanggal:** 2026-12-27

---

## 1. Latar Belakang & Tujuan

Home Server Lenovo G40-30 saat ini menjalankan **Immich** (`v4.0.1` + AI ML + PostgreSQL 19), **Bot WA**, **Homepage** (~100 MB RAM), dan **`battery-api.py`** (~20 MB RAM) di atas RAM total `3.2 GiB`. Kebutuhan tambahan berupa file manager ringan untuk backup file serta kontrol server interaktif (toggle Conservation Mode 60%, restart container, live logs) tidak bisa dipenuhi oleh Homepage yang bersifat *read-only*.

**Tujuan `panerust`:**
Membangun **1 aplikasi Rust tunggal (*single binary*)** yang sangat ringan untuk menggantikan **Homepage + `battery-api.py` + File Manager Backup** sekaligus, dengan konsumsi RAM idle minimal dan kontrol penuh sesuai kebutuhan spesifik server rumah.

---

## 2. Arsitektur & Model Deployment

### 2.1 Mengapa `systemd` Native Binary (Non-Root, Bukan Docker)?
Panel manajemen sistem ringan seperti Cockpit berjalan sebagai service **`systemd` native non-root** di OS host (bukan `root` penuh dan bukan di dalam container Docker):
- **Aman (Least Privilege):** berjalan sebagai user non-root **`merkury`** (anggota grup `docker`) sehingga file backup tetap milik `merkury:merkury` dan proses web tidak memiliki akses tulis ke file sistem OS.
- **Akses hardware selektif tanpa `--privileged`:**
  - Aturan `udev` khusus memberikan izin tulis ke `/sys/bus/platform/drivers/ideapad_acpi/.../conservation_mode` (limit baterai 60%).
  - Aturan `sudoers` (`NOPASSWD`) dibatasi *hanya* untuk `systemctl reboot` dan `systemctl poweroff`.
- **Tetap hidup saat Docker bermasalah:** jika daemon Docker sedang restart atau hang, panel tetap dapat diakses.
- **Overhead paling kecil:** 1 proses native tanpa lapisan runtime container tambahan (~5–15 MB RAM saat idle).
- **Deploy sederhana:** compile native `x86_64-unknown-linux-gnu` pure-Rust (tanpa dependency C dinamis seperti OpenSSL) di laptop development (**Vivobook**, Ubuntu 24.04 `glibc 2.39`), lalu kirim 1 file binary via `scp` ke **Lenovo** (Ubuntu 26.04, `glibc` forward-compatible) dan restart `systemd` service.

### 2.2 Stack Teknologi & Optimasi Ringan
- **Backend (Rust, Axum 0.8+):**
  - `axum` (routing `{param}`, SSE, multipart streaming dengan `DefaultBodyLimit::disable()` khusus route upload)
  - `axum-extra` (`SignedCookieJar` untuk signed session cookie)
  - `tokio` + `tower-http` (`ServeFile` untuk download HTTP `Range` / resume tanpa parser manual)
  - `bollard` (`default-features = false, features = ["pipe"]` — hanya Unix socket, tanpa HTTP/TLS/SSH/BuildKit)
  - `sysinfo` (`default-features = false, features = ["system", "disk", "component"]` — tanpa `gpu`, `network`, `user`, `multithread`)
  - `argon2` (hash password admin parameter ringan untuk Celeron N2830)
  - `serde` + `serde_json`
  - `rust-embed` (embed standar `dist/` frontend ke binary tunggal, tanpa fitur `compression` agar aman untuk incremental build)
- **Frontend:**
  - React + Vite + Tailwind CSS + `lucide-react` **minimalis** (tanpa UI kit berat seperti MUI/AntD, navigasi tab/state sederhana, mobile-first).
  - **Dev (Vivobook):** Rust backend di `:1111` + Vite dev server di `:5173` dengan proxy `/api/*` → `http://localhost:1111`.
  - **Prod (Lenovo):** `dist/` di-embed ke binary Rust; asset `/assets/*` diberi header `Cache-Control: public, max-age=31536000, immutable` dan route non-`/api/*` fallback ke `index.html`.
- **Konfigurasi (2 File Saja):**
  - `.env`: konfigurasi sistem & rahasia (`PORT`, `SESSION_SECRET`, `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `PANERUST_DATA_DIR`).
  - `apps.json`: daftar kartu shortcut aplikasi + daftar opsional `protected_containers`. Dibaca secara dinamis sehingga perubahan tidak memerlukan restart service.
- **CLI Helper:** subcommand bawaan `./panerust hash-password` untuk membuat hash Argon2id langsung dari terminal.

---

## 3. Ruang Lingkup Fitur

### 3.1 Autentikasi & Keamanan (LAN/VPN Lokal)
- Akses ditujukan untuk jaringan lokal / VPN (`http://192.168.10.10:1111`).
- Login 1 akun admin (username & Argon2id hash via `.env`).
- Session menggunakan `SignedCookieJar` (`HttpOnly`, `SameSite=Lax`, tanpa flag `Secure` agar berjalan di HTTP LAN) dengan `SESSION_SECRET` permanen dari `.env` agar sesi tidak putus saat service restart.
- Rate-limit login in-memory (misal maks 5 percobaan gagal per menit).
- Proteksi *path traversal* ketat pada seluruh endpoint File Manager (canonicalize path + menolak symlink yang keluar dari `PANERUST_DATA_DIR`).
- Konfirmasi ganda untuk aksi destruktif (hapus file, stop/restart container, poweroff/reboot).

### 3.2 Modul 1 — Dashboard & System Telemetry
- **Resource Host Real-Time (Polling 3–5 detik saat halaman aktif):**
  - CPU usage (%) & load average (`1m`, `5m`, `15m`)
  - Suhu CPU (`°C`) via `sysinfo::Components`
  - Memory (`Used / Total` + `%`) & Swap
  - Disk usage: deteksi otomatis partisi fisik nyata (memfilter `tmpfs`, `overlay`, `squashfs`, `loop` agar tidak penuh mount internal Docker)
  - Uptime server, hostname, dan IP LAN
- **Baterai & Lenovo Conservation Mode:**
  - Menggantikan `battery-api.py` secara penuh (tidak memerlukan backward-compatibility endpoint lama).
  - Persentase daya, status (`Charging` / `Discharging` / `Not charging`), dan status Limit 60% (`ON` / `OFF`).
  - **Tombol Toggle Conservation Mode (ON/OFF)** langsung dari UI (menulis `1`/`0` ke sysfs `ideapad_acpi` di Lenovo; otomatis *graceful fallback* status *N/A / Mock* saat dev di Vivobook).
- **Quick App Links:**
  - Kartu shortcut aplikasi aktif (misal **Immich** `:2283`, **Bot WA** `:3456`) dibaca dinamis dari `apps.json`.

### 3.3 Modul 2 — Docker Container Manager
Terhubung langsung ke `/var/run/docker.sock` via `bollard` (`pipe`-only):
- **Pemisahan List vs Stats (Optimasi Celeron 2-Core):**
  - `GET /api/docker/containers` hanya mengambil daftar container, status (`running`, `exited`, `restarting`, `healthy`), image, dan port (cepat, tanpa beban kalkulasi CPU delta).
  - `GET /api/docker/stats` mengambil statistik **CPU %** dan **RAM MB** secara *on-demand* dengan cache singkat di backend (hanya di-refresh saat tab Docker sedang dibuka, interval 3–5 detik).
- **Tombol Aksi & Proteksi Container Kritis:**
  - Aksi cepat: **Start**, **Stop**, **Restart**.
  - Container yang terdaftar di `protected_containers` pada `apps.json` (misal `immich_postgres`) memerlukan konfirmasi ekstra (mengetik nama container) sebelum Stop/Restart; container biasa memakai modal konfirmasi standar.
- **Live Logs Viewer (SSE):**
  - Default memuat 200 baris log terakhir + stream *follow* via SSE.
  - Stream otomatis diputus di backend saat tab/modal ditutup, dengan batas 1–2 stream log aktif bersamaan agar CPU Celeron tetap lega.

### 3.4 Modul 3 — Backup File Manager (Minimalis)
Dirancang khusus untuk **simpan & ambil file backup** (tanpa transcode video atau generator thumbnail berat):
- **1 Root Direktori:** `PANERUST_DATA_DIR` (misal `/home/merkury/storage` atau HDD eksternal yang di-mount di dalamnya), tanpa follow symlink keluar root.
- Navigasi folder (*breadcrumb*), informasi ukuran & waktu modifikasi file, pencarian nama file di folder aktif.
- **Streaming Upload & Disk Guard:**
  - Upload multipart ditulis langsung per-chunk ke disk tanpa menahan seluruh file di RAM (`DefaultBodyLimit::disable()` hanya di route upload).
  - Multi-file upload dijalankan secara **berurutan (sequential 1-per-1)** di frontend dengan *progress bar* agar RAM & disk I/O tidak tersedak.
  - **Overwrite Protection:** menolak menimpa file yang sudah ada secara default (memerlukan konfirmasi eksplisit jika ingin menimpa).
  - **Disk Space Guard:** menolak upload jika sisa ruang kosong pada partisi `PANERUST_DATA_DIR` kurang dari **500 MB** agar disk server tidak penuh 100% dan mengganggu PostgreSQL/Immich.
- **Download dengan HTTP `Range`:** menggunakan `tower-http` `ServeFile` di balik validasi auth & path sehingga mendukung *resume* download secara native.
- Operasi dasar: buat folder baru, rename, hapus file/folder.

### 3.5 Modul 4 — Kontrol Daya Server
- Tombol **Reboot** dan **Poweroff** aman dari browser (menjalankan `sudo -n systemctl reboot` / `sudo -n systemctl poweroff`).
- Wajib konfirmasi dengan **input ulang password admin** sebelum dieksekusi.

---

## 4. Rancangan API Endpoints (Axum 0.8+ Syntax)

| Kategori | Method & Endpoint | Fungsi |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/login` | Login admin (rate-limited) & set signed cookie |
| | `POST /api/auth/logout` | Hapus session cookie |
| | `GET /api/auth/me` | Cek status login aktif |
| **System** | `GET /api/system/stats` | CPU, RAM, Swap, Disk fisik, Suhu, Uptime |
| | `GET /api/system/apps` | Daftar shortcut aplikasi & `protected_containers` dari `apps.json` |
| | `POST /api/system/power` | Aksi `reboot` / `poweroff` (verifikasi ulang password admin) |
| **Battery** | `GET /api/battery` | Persentase, status, & `conservation_mode` |
| | `POST /api/battery/conservation` | Toggle `conservation_mode` (`on`/`off`) |
| **Docker** | `GET /api/docker/containers` | Daftar container + status + image + port (cepat) |
| | `GET /api/docker/stats` | CPU % & RAM MB container (on-demand + short cache) |
| | `POST /api/docker/containers/{id}/{action}` | `start`, `stop`, atau `restart` container |
| | `GET /api/docker/containers/{id}/logs` | Tail 200 baris terakhir + stream SSE (auto-cleanup) |
| **Files** | `GET /api/files/list?path=...` | Daftar file & folder dalam `PANERUST_DATA_DIR` |
| | `POST /api/files/mkdir` | Buat folder baru |
| | `POST /api/files/upload?path=...` | Streaming upload (disk guard 500 MB, no overwrite default) |
| | `GET /api/files/download?path=...` | Download file via `ServeFile` (mendukung HTTP `Range`) |
| | `PATCH /api/files/rename` | Rename file/folder |
| | `DELETE /api/files?path=...` | Hapus file/folder |

---

## 5. Struktur Direktori Proyek

```text
panerust/
├── PRD.md
├── .env.example
├── apps.example.json          # Konfigurasi kartu shortcut & protected_containers
├── backend/                   # Rust (Axum 0.8 + Tokio + Sysinfo + Bollard + Argon2)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs            # Server + CLI subcommand `hash-password`
│       ├── config.rs
│       ├── auth.rs            # SignedCookieJar + Argon2id + login rate-limit
│       ├── routes/
│       │   ├── system.rs
│       │   ├── battery.rs
│       │   ├── docker.rs
│       │   └── files.rs
│       └── static_assets.rs   # Embed dist/ frontend via rust-embed + immutable cache
├── frontend/                  # React + Vite + Tailwind CSS minimalis
│   ├── package.json
│   └── src/
└── deploy/
    ├── panerust.service       # Systemd unit (User=merkury, Group=merkury)
    ├── 99-panerust-battery.rules # udev rule untuk conservation_mode
    ├── panerust-sudoers       # sudoers NOPASSWD khusus reboot/poweroff
    ├── setup-lenovo.sh        # Script setup izin sekali jalan di Lenovo
    └── deploy.sh              # Script build lokal (-j 4) + scp ke 192.168.10.10
```

---

## 6. Target Non-Fungsional & Batasan
- **RAM idle di Lenovo:** `< 20 MB` (target realistis `5–15 MB`).
- **Ukuran binary tunggal:** `< 20 MB` (release build pure-Rust `x86_64-unknown-linux-gnu` dengan `strip = true`, `lto = "thin"`).
- **Build di Vivobook:** selalu gunakan `CARGO_BUILD_JOBS=4` agar RAM Vivobook `7.5 GiB` tetap responsif.
- **UI Responsif:** nyaman dibuka dari HP (Android/iOS) maupun browser desktop di jaringan LAN (`http://192.168.10.10:1111`).
- **Tidak menyentuh data aplikasi lain:** Immich, Bot WA, dan database tetap terisolasi di container masing-masing.

---

## 7. Roadmap Pengerjaan Bertahap

1. **Fase 1 — Fondasi & Dashboard (Pengganti Homepage + `battery-api.py`):**
   - Setup project `backend/` (Rust `axum` 0.8 minimal features) & `frontend/` (React + Vite + Tailwind minimalis + proxy dev).
   - Implementasi CLI `hash-password`, Auth (`SignedCookieJar` + Argon2id + rate-limit), System Stats (filter disk fisik), Battery API & Toggle, serta Quick App Links (`apps.json` dinamis).
   - Integrasi Docker (`bollard` `pipe`-only): pemisahan list vs stats (cached), aksi Start/Stop/Restart + `protected_containers`, & Live Logs SSE (200 baris, auto-cleanup).
2. **Fase 2 — Backup File Manager:**
   - Implementasi browse, mkdir, rename, delete (proteksi path traversal & no symlink escape).
   - Implementasi streaming upload sequential (`DefaultBodyLimit::disable()` per-route, disk guard 500 MB, overwrite protection) & download `Range` via `tower-http` `ServeFile`.
3. **Fase 3 — Kontrol Daya, Single Binary, & Deploy ke Lenovo:**
   - Integrasi `rust-embed` + cache immutable `/assets/*` + tombol Reboot/Poweroff (verifikasi ulang password admin).
   - Siapkan `deploy/` (`panerust.service` non-root, `udev` rule, `sudoers`, `setup-lenovo.sh`, `deploy.sh`).
   - Uji coba di lokal Vivobook (`localhost:1111`), lalu deploy ke Lenovo (`192.168.10.10:1111`) menggantikan Homepage & `battery-api.py`.
