# TASKS.md: Rencana Implementasi, Instalasi, & Arsitektur PaneRust

Dokumen ini memetakan:
1. Arsitektur **Deep Modules** agar kode sangat mudah di-maintain dan diuji (`codebase-design`).
2. Daftar lengkap **tools, crate Rust, paket npm, dan setup host Lenovo** yang perlu diinstal.
3. Rincian **task bertahap (Phase 0 sampai Phase 3)** lengkap dengan kriteria selesai.

---

## 1. Arsitektur Sistem yang Mudah Di-Maintain (`codebase-design`)

Prinsip utama: **Deep Modules** (antarmuka publik kecil dan jelas, kompleksitas tersembunyi di dalam modul) + **Seam nyata hanya jika ada lebih dari 1 adapter**. Layer HTTP (`routes/`) dibuat sangat tipis sehingga logika bisnis tidak tercecer di handler Axum.

### 1.1 Struktur Backend (`backend/src/`)

```text
backend/src/
├── main.rs                # Entrypoint CLI (`serve` default & `hash-password`), wiring AppState & Router
├── error.rs               # Satu enum `AppError` -> pemetaan konsisten ke HTTP status + JSON `{ error, code }`
├── config.rs              # [Deep Module] Validasi `.env` sekali saat startup + loader dinamis `apps.json`
├── auth.rs                # [Deep Module] Argon2id, SignedCookieJar, in-memory rate limiter, extractor `RequireAuth`
├── system/
│   └── mod.rs             # [Deep Module] `SystemMonitor` (Mutex<sysinfo>, filter disk fisik, CPU temp, LAN IP)
├── battery/
│   ├── mod.rs             # [Seam] Trait `BatteryBackend` + factory auto-detect (Lenovo sysfs vs Vivobook mock)
│   ├── sysfs.rs           # [Adapter 1] Baca/tulis `/sys/class/power_supply/BAT*` & `ideapad_acpi/.../conservation_mode`
│   └── mock.rs            # [Adapter 2] Fallback aman saat dev di laptop tanpa `ideapad_acpi`
├── docker/
│   └── mod.rs             # [Deep Module] `DockerService` (`bollard` pipe-only, stats cache 3-5s, semaphore max 2 SSE log)
├── files/
│   └── mod.rs             # [Deep Module] `FileVault` (canonicalize + no symlink escape, disk guard 500MB, atomic streaming upload)
├── power/
│   └── mod.rs             # [Deep Module] `PowerController` (verifikasi password via `auth`, eksekusi `sudo -n systemctl` / mock dev)
├── routes/
│   ├── mod.rs             # Gabung semua router `/api/*` + layer `DefaultBodyLimit`
│   ├── auth.rs            # Thin HTTP adapter: login, logout, me
│   ├── system.rs          # Thin HTTP adapter: stats, apps, power
│   ├── battery.rs         # Thin HTTP adapter: status, conservation toggle
│   ├── docker.rs          # Thin HTTP adapter: containers, stats, action, logs SSE
│   └── files.rs           # Thin HTTP adapter: list, mkdir, upload, download (`ServeFile`), rename, delete
└── static_assets.rs       # `rust-embed` untuk `dist/`, header `Cache-Control: immutable` `/assets/*`, SPA fallback
```

**Kenapa struktur ini mudah dirawat?**
- **Locality:** semua aturan keamanan path file & disk guard hidup di 1 tempat (`files/mod.rs`). Handler `routes/files.rs` tidak pernah menyentuh `std::path::PathBuf::join` secara mentah.
- **Leverage:** semua endpoint terproteksi cukup menambahkan parameter `_auth: RequireAuth` di signature handler Axum.
- **Testability:** `FileVault` bisa di-unit-test langsung memakai folder sementara; `BatteryBackend` punya 2 adapter nyata (`sysfs` & `mock`) sehingga dev lokal di Vivobook otomatis mulus.

### 1.2 Struktur Frontend (`frontend/src/`)

```text
frontend/
├── public/fonts/          # Self-hosted WOFF2 (`IBM Plex Sans` & `IBM Plex Mono`, 100% offline LAN)
└── src/
    ├── main.tsx
    ├── index.css          # `@import "tailwindcss";` + design tokens dari DESIGN.md + tactile button classes
    ├── App.tsx            # Auth gate + Shell navigasi (Desktop Tabs / Mobile Bottom Nav)
    ├── lib/
    │   ├── api.ts         # [Deep Module] Typed fetch wrapper, 401 handler, XHR streaming upload progress, SSE helper
    │   └── format.ts      # Format byte (KiB/MiB/GiB), uptime, durasi, tanggal konsisten
    ├── components/ui/     # Primitif UI tunggal (1 tempat untuk ubah gaya seluruh app)
    │   ├── Button.tsx     # Varian primary, secondary, danger, ghost (tactile border + active press)
    │   ├── Panel.tsx      # Kontainer kotak standar + header strip opsional
    │   ├── StatusBadge.tsx# Badge status kotak (sage/rust/amber/neutral) dengan teks eksplisit
    │   ├── ConfirmModal.tsx # Modal konfirmasi (standar, ketik nama container, atau input ulang password)
    │   └── StateView.tsx  # Loading, Empty, dan Error state dengan pesan penyebab & tombol aksi
    └── features/          # Vertical slices per fitur (mudah cari & ubah tanpa lompat banyak folder)
        ├── auth/LoginView.tsx
        ├── dashboard/
        │   ├── DashboardView.tsx
        │   ├── ResourcePanel.tsx
        │   ├── BatteryPanel.tsx
        │   ├── DiskPanel.tsx
        │   ├── QuickAppsPanel.tsx
        │   └── PowerPanel.tsx
        ├── docker/
        │   ├── DockerView.tsx
        │   ├── ContainerRow.tsx
        │   └── LogsModal.tsx
        └── files/
            ├── FilesView.tsx
            ├── UploadQueue.tsx
            └── FileRow.tsx
```

---

## 2. Daftar Instalasi & Prasyarat

### 2.1 Mesin Dev: Vivobook (Ubuntu 24.04)
Status saat ini (sudah dicek di lingkungan lokal):
- [x] `rustc 1.99.1` & `cargo 1.99.1` (target `x86_64-unknown-linux-gnu`)
- [x] `node v26.13.0` & `npm 11.20.0`
- [x] `gcc`, `cc`, `ld`, `pkg-config` (`glibc 2.39`)
- [ ] Pastikan `CARGO_BUILD_JOBS=4` selalu dipakai saat build Rust (bisa ditaruh di `backend/.cargo/config.toml` agar otomatis tanpa lupa!).

### 2.2 Crate Backend (`backend/Cargo.toml` - Fitur Minimalis)
Semua crate diinstal otomatis oleh `cargo build` (pure-Rust, tanpa dependency C OpenSSL):

| Crate | Fitur / Konfigurasi | Fungsi |
| :--- | :--- | :--- |
| `axum` | `0.8`, features = `["multipart", "macros"]` | Web server, routing `{id}`, streaming multipart, SSE |
| `axum-extra` | `0.10`, features = `["cookie-signed"]` | `SignedCookieJar` (`HttpOnly`, `SameSite=Lax`) |
| `tokio` | `1`, features = `["rt-multi-thread", "macros", "net", "fs", "io-util", "process", "signal", "sync", "time"]` | Async runtime (tanpa fitur `full` yang boros) |
| `tower` | `0.5`, features = `["util"]` | `ServiceExt::oneshot` untuk memanggil `ServeFile` di dalam handler |
| `tower-http` | `0.6`, features = `["fs", "trace"]` | `ServeFile` (HTTP `Range` resume download native) & request logging |
| `bollard` | `default-features = false, features = ["pipe"]` | Klien Docker via `/var/run/docker.sock` saja (super ringan) |
| `sysinfo` | `0.40`, `default-features = false, features = ["system", "disk", "component"]` | CPU, RAM/Swap, disk fisik, suhu CPU (tanpa `gpu`/`network`/`user`/`multithread`) |
| `argon2` | `0.5`, features = `["std"]` | Hash & verifikasi password admin (Argon2id) |
| `rust-embed` | `8` (default, tanpa `compression`) | Embed static `frontend/dist/` ke 1 binary tunggal |
| `mime_guess` | `2` | Menentukan `Content-Type` aset static embedded |
| `serde` & `serde_json` | `1`, `features = ["derive"]` | Serialisasi JSON API & parsing `apps.json` |
| `dotenvy` | `0.15` | Muat file `.env` saat startup |
| `futures-util` | `0.3` | Stream helper untuk Docker logs & SSE |
| `tracing` & `tracing-subscriber` | `0.1` / `0.3` (`env-filter`) | Logging terstruktur ringan ke journald/stdout |
| `rpassword` | `7` | Baca input password tersembunyi untuk CLI `./panerust hash-password` |
| `libc` | `0.2` | Panggil `statvfs` ringan untuk cek sisa ruang disk (Disk Guard 500 MB) |
| `time` | `0.3` | Atur `Max-Age` cookie sesi |

### 2.3 Paket Frontend (`frontend/package.json` - Minimalis)
Diinstal lewat `npm install` di dalam folder `frontend/`:
- **Runtime dependencies:**
  - `react`, `react-dom`
  - `lucide-react` (ikon fungsional, tree-shaken)
- **Dev dependencies:**
  - `vite`, `@vitejs/plugin-react`
  - `tailwindcss`, `@tailwindcss/vite` (Tailwind v4 resmi untuk Vite, tanpa konfigurasi PostCSS tambahan)
  - `typescript`, `@types/react`, `@types/react-dom`
- **Aset Font Lokal (Offline LAN):**
  - Font WOFF2 `IBM Plex Sans` (400, 500, 600) & `IBM Plex Mono` (400, 500) disimpan di `frontend/public/fonts/` (bisa diambil dari paket `@fontsource/ibm-plex-sans` & `@fontsource/ibm-plex-mono` saat setup atau langsung file `.woff2` subset latin agar ukuran binary minimal).

### 2.4 Mesin Target: Lenovo G40-30 (Ubuntu 26.04.1 LTS)
Tidak perlu install Rust, Node.js, atau Python! Cukup setup izin OS sekali jalan lewat `deploy/setup-lenovo.sh`:
- [ ] Pastikan user `merkury` ada di grup `docker` (`groups merkury`).
- [ ] Pasang `/etc/udev/rules.d/99-panerust-battery.rules` agar `merkury` bisa baca/tulis `/sys/bus/platform/drivers/ideapad_acpi/*/conservation_mode`.
- [ ] Pasang `/etc/sudoers.d/panerust` (`0440`, tervalidasi `visudo -cf`) untuk `merkury ALL=(root) NOPASSWD: /usr/bin/systemctl reboot, /usr/bin/systemctl poweroff`.
- [ ] Siapkan direktori `/opt/panerust/` (binary + `.env` + `apps.json`) dan direktori backup `PANERUST_DATA_DIR`.
- [ ] Pasang `/etc/systemd/system/panerust.service` (`User=merkury`, `Group=merkury`, `Restart=on-failure`).

---

## 3. Daftar Task Rinci (Granular Implementation Checklist)

### Phase 0: Fondasi Repo, Toolchain, & Design System

- [ ] **T0.1 - Inisialisasi struktur folder & file konfigurasi root**
  - Buat `.gitignore`, `.env.example`, `apps.example.json`, dan `backend/.cargo/config.toml` (`[build] jobs = 4` agar RAM Vivobook 7.5 GiB selalu aman).
  - Konfigurasi `[profile.release]` di `backend/Cargo.toml`: `lto = "thin"`, `strip = true`, `codegen-units = 1`, `opt-level = "s"`.
- [ ] **T0.2 - Scaffold Backend Rust (`backend/`)**
  - Inisialisasi `backend/Cargo.toml` dengan daftar crate & feature flags minimalis dari Bagian 2.2.
  - Buat `backend/src/error.rs` (satu enum `AppError` -> JSON terstruktur) dan `backend/src/config.rs` (loader `.env` + dynamic reader `apps.json` + struct `AppLink` & `protected_containers`).
  - Verifikasi `cargo check` bersih tanpa warning.
- [ ] **T0.3 - Scaffold Frontend React + Vite + Tailwind v4 (`frontend/`)**
  - Inisialisasi proyek Vite React-TS, pasang `tailwindcss` + `@tailwindcss/vite` + `lucide-react`.
  - Konfigurasi `vite.config.ts`: proxy `/api` -> `http://127.0.0.1:1111` (support SSE streaming) dan output build ke `dist/`.
  - Unduh & simpan subset WOFF2 `IBM Plex Sans` & `IBM Plex Mono` di `frontend/public/fonts/` agar 100% offline-ready di LAN.
- [ ] **T0.4 - Implementasi Design Tokens & Primitif UI Anti-Slop (`frontend/src/`)**
  - Terapkan seluruh variabel warna terverifikasi WCAG AA, aturan `cursor: pointer`, `:focus-visible`, `prefers-reduced-motion`, dan class tombol kotak taktil dari `DESIGN.md` ke `frontend/src/index.css`.
  - Bangun 5 komponen primitif di `frontend/src/components/ui/`: `Button`, `Panel`, `StatusBadge`, `ConfirmModal`, `StateView`.
  - Bangun `frontend/src/lib/api.ts` (typed client + 401 handler + XHR upload progress + SSE helper) dan `frontend/src/lib/format.ts`.
  - Verifikasi `npm run build` berjalan bersih & ukuran bundle minimal.

### Phase 1: Auth, Dashboard Telemetry, Battery, & Docker Manager

- [ ] **T1.1 - CLI `hash-password` & Modul Auth (`backend/src/auth.rs`, `routes/auth.rs`)**
  - Implementasi subcommand `./panerust hash-password` menggunakan Argon2id parameter ringan (cocok untuk Celeron N2830: misal `m=19456 KiB`, `t=2`, `p=1`).
  - Implementasi `SignedCookieJar` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=7 hari`, key permanen dari `SESSION_SECRET` minimal 64 byte / di-derive deterministik).
  - Implementasi in-memory login rate limiter (maks 5 gagal / 60 detik per IP, response `429 Too Many Requests` + header `Retry-After`).
  - Implementasi extractor `RequireAuth` serta endpoint `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - Unit test: verifikasi hash, validasi password salah/benar, dan pengujian rate-limit.
- [ ] **T1.2 - Modul System Telemetry & Apps (`backend/src/system/mod.rs`, `routes/system.rs`)**
  - Implementasi `SystemMonitor` (`sysinfo` minimal): CPU usage %, load average (`1m`, `5m`, `15m`), suhu CPU (`Components`), RAM/Swap, uptime, hostname, dan IP LAN lokal.
  - Filter mount disk fisik nyata (buang `tmpfs`, `overlay`, `squashfs`, `devtmpfs`, `proc`, `sysfs`, device `/dev/loop*`, dan deduplikasi mount bind).
  - Implementasi `GET /api/system/stats` dan `GET /api/system/apps` (baca `apps.json` secara dinamis tanpa restart).
- [ ] **T1.3 - Modul Battery & Lenovo Conservation Mode (`backend/src/battery/`)**
  - Buat trait `BatteryBackend` (`status()`, `set_conservation(bool)`).
  - Implementasi `SysfsBattery`: deteksi otomatis `/sys/class/power_supply/BAT*` dan `/sys/bus/platform/drivers/ideapad_acpi/VPC*/conservation_mode`.
  - Implementasi `MockBattery`: otomatis aktif jika `ideapad_acpi` tidak ada (saat dev di Vivobook) dengan flag `mock: true` agar UI menampilkan status jujur.
  - Implementasi `GET /api/battery` dan `POST /api/battery/conservation`.
- [ ] **T1.4 - Modul Docker Manager (`backend/src/docker/mod.rs`, `routes/docker.rs`)**
  - Koneksi Unix socket via `bollard::Docker::connect_with_socket_defaults()` (`pipe`-only) dengan graceful error jika Docker daemon mati (panel tetap hidup!).
  - Implementasi `GET /api/docker/containers` (list cepat: id, name, image, state, status text, ports, flag `protected` dari `apps.json`).
  - Implementasi `GET /api/docker/stats` terpisah dengan **cache singkat 4 detik** di backend & concurrency terbatas agar CPU Celeron 2-core tidak spike.
  - Implementasi `POST /api/docker/containers/{id}/{action}` (`start`, `stop`, `restart`) dengan validasi aksi.
  - Implementasi `GET /api/docker/containers/{id}/logs` menggunakan Axum SSE (tail default 200 baris + follow stream, dibatasi `Semaphore(2)` max stream aktif bersamaan, auto-drop saat client tutup koneksi).
- [ ] **T1.5 - UI Login & Shell Navigasi Responsif (`frontend/src/`)**
  - Bangun `LoginView.tsx` (label eksplisit, validasi input, feedback error & rate-limit 429).
  - Bangun `App.tsx` dengan Top Header ringkas (`56px`), Desktop horizontal tabs, dan Mobile fixed bottom nav (`>= 44x44px`, safe-area padding).
- [ ] **T1.6 - UI Dashboard View (`frontend/src/features/dashboard/`)**
  - Bangun `ResourcePanel` (CPU %, load avg, suhu °C dengan warna Rust saat `>= 75°C`, RAM & Swap bar), `BatteryPanel` (persentase, status, toggle switch kotak `LIMIT 60% ON/OFF`), `DiskPanel` (partisi fisik), dan `QuickAppsPanel` (kartu link taktil dari `apps.json`).
  - Polling otomatis setiap 4 detik **hanya saat tab Dashboard aktif & dokumen terlihat (`document.visibilityState === 'visible'`)**.
- [ ] **T1.7 - UI Docker View & Live Logs Modal (`frontend/src/features/docker/`)**
  - Bangun `DockerView` + `ContainerRow`: pencarian nama container, daftar cepat dari `/api/docker/containers`, polling `/api/docker/stats` 5 detik hanya saat tab Docker aktif.
  - Terapkan konfirmasi standar untuk container biasa, dan konfirmasi **ketik nama container** untuk container bertanda `protected`.
  - Bangun `LogsModal`: stream SSE `EventSource`, auto-scroll dengan tombol Pause/Resume, tombol Clear, `Escape` untuk tutup & putus koneksi.
- [ ] **T1.8 - Verifikasi Fase 1 di Vivobook**
  - Jalankan `cargo test`, `cargo clippy`, dan `npm run build`.
  - Tes interaktif di browser desktop & mobile viewport (`390px`, `768px`, `1280px`) terhadap login, dashboard, mock battery toggle, Docker list/stats/restart/logs.

### Phase 2: Backup File Manager (Minimalis & Aman)

- [ ] **T2.1 - Modul `FileVault` & Proteksi Keamanan (`backend/src/files/mod.rs`)**
  - Implementasi resolusi path aman (`resolve_existing` & `resolve_new_entry`): tolak `..`, null byte, canonicalize parent & target, dan pastikan hasil selalu diawali `canonical_root` (zero path traversal & zero symlink escape).
  - Implementasi `available_disk_bytes(path)` via `libc::statvfs` untuk **Disk Guard minimal 500 MB** (`500 * 1024 * 1024`).
  - Implementasi operasi `list_dir`, `mkdir`, `rename`, dan `delete` (file atau direktori rekursif dengan pencegahan menghapus root itu sendiri).
  - Unit test menyeluruh: path traversal (`../../etc/passwd`), symlink ke `/etc`, overwrite protection, mkdir/rename/delete.
- [ ] **T2.2 - Streaming Upload & HTTP `Range` Download (`backend/src/routes/files.rs`)**
  - Pasang `.layer(DefaultBodyLimit::disable())` **khusus** pada route `POST /api/files/upload` (route lain tetap aman di batas default 2 MB).
  - Stream multipart chunk langsung ke file sementara `.panerust.tmp.<id>` sambil memantau sisa ruang disk (batalkan & hapus file temp jika sisa disk turun di bawah 500 MB atau koneksi terputus).
  - Terapkan overwrite protection: tolak dengan `409 Conflict` jika target sudah ada, kecuali query `?overwrite=true` dikirim setelah konfirmasi user.
  - Implementasi `GET /api/files/download?path=...` menggunakan `tower_http::services::ServeFile::new(safe_path).oneshot(req)` plus header `Content-Disposition: attachment` agar mendukung HTTP `Range` / resume download secara native.
  - Implementasi endpoint `GET /api/files/list`, `POST /api/files/mkdir`, `PATCH /api/files/rename`, `DELETE /api/files`.
- [ ] **T2.3 - UI Backup File Manager (`frontend/src/features/files/`)**
  - Bangun `FilesView`: breadcrumb klikable, info sisa kapasitas disk backup, pencarian nama file di folder aktif, tombol `Folder Baru` & `Upload File`.
  - Bangun `UploadQueue`: pilih multi-file, unggah **sequential 1-per-1** via XHR dengan progress bar nyata (`bytes / total`, `%`), tombol `Batal`, dan dialog konfirmasi saat menerima `409 Conflict` (file sudah ada) atau error disk penuh.
  - Bangun `FileRow`: reflow rapi desktop (tabel) & mobile (kartu baris), aksi Download, Rename (modal), dan Hapus (modal konfirmasi).
- [ ] **T2.4 - Verifikasi Fase 2 di Vivobook**
  - Uji upload file besar (misal 100-500 MB dummy file) sambil memantau RSS RAM `panerust` tetap stabil (`< 20 MB`).
  - Uji `curl -H "Range: bytes=0-1023"` pada endpoint download untuk memverifikasi status `206 Partial Content`.
  - Uji penolakan path traversal & overwrite conflict.

### Phase 3: Kontrol Daya, Single Binary, Anti-Slop Gate, & Deploy Lenovo

- [ ] **T3.1 - Modul Power Control (`backend/src/power/mod.rs`, `frontend/.../PowerPanel.tsx`)**
  - Implementasi `POST /api/system/power` (`{ action: "reboot" | "poweroff", password: "..." }`): wajib memverifikasi ulang password admin terhadap `ADMIN_PASSWORD_HASH` sebelum memanggil `sudo -n systemctl reboot|poweroff` (dengan mode `PANERUST_POWER_DRY_RUN=true` saat dev di Vivobook agar laptop dev tidak ikut mati!).
  - Tambahkan `PowerPanel` di bagian bawah Dashboard dengan modal konfirmasi input password admin.
- [ ] **T3.2 - Single Binary Asset Embedding (`backend/src/static_assets.rs`)**
  - Embed `../frontend/dist` dengan `rust-embed`.
  - Sajikan `/assets/*` dengan `Cache-Control: public, max-age=31536000, immutable` dan fallback non-`/api/*` ke `index.html`.
  - Uji jalankan 1 file binary `target/release/panerust` langsung di `http://localhost:1111` tanpa Vite dev server.
  - Catat ukuran binary (target `< 20 MB`) dan konsumsi RSS RAM idle (target `< 20 MB`).
- [ ] **T3.3 - Paket Deployment Lenovo (`deploy/`)**
  - Buat `deploy/panerust.service` (`User=merkury`, `Group=merkury`, hardening `NoNewPrivileges=false` khusus agar `sudo -n` bisa jalan, `MemoryMax=64M`, `Restart=on-failure`).
  - Buat `deploy/99-panerust-battery.rules` (udev rule izin tulis grup/user `merkury` ke `conservation_mode`).
  - Buat `deploy/panerust-sudoers` (izin `NOPASSWD` khusus `/usr/bin/systemctl reboot` dan `/usr/bin/systemctl poweroff`).
  - Buat `deploy/setup-lenovo.sh` (script setup izin & systemd sekali jalan di Lenovo) dan `deploy/deploy.sh` (build frontend + `CARGO_BUILD_JOBS=4 cargo build --release` + `scp` ke `192.168.10.10` + restart service).
- [ ] **T3.4 - Anti-Slop Delivery Gate & Pengujian Akhir**
  - Jalankan audit penuh `antislop` + `antislop-ui` + `antislop-human` + `antislop-layoutmobile` di 3 breakpoint (`390px`, `768px`, `1280px`), navigasi keyboard (`Tab`/`Enter`/`Escape`), semua state (Loading/Empty/Error), dan click-through seluruh kontrol tanpa console error.
  - Produksi laporan PASS/FAIL dengan bukti nyata sebelum cutover menggantikan Homepage & `battery-api.py` di Lenovo (`192.168.10.10:1111`).
