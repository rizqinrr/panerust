# Spec Rinci Plugin PaneRust: `file-share`

**Plugin ID:** `file-share`
**Daemon Binary:** `panerust-file-share` (`daemons/file-share/`)
**UI Bundle:** `examples/plugins/file-share/ui/index.html` (source di `ui-src/`)
**Transport:** TCP lokal (`127.0.0.1:9923`), dikelola otomatis oleh PaneRust Plugin Supervisor (`daemon_bin`).
**Target Footprint:** Binary `< 4 MB`, Idle RAM `< 12 MiB` (aman untuk Lenovo G40-30 3.2 GiB RAM maupun Server IT RSIY PDHI).
**Inspirasi:** RustyFile (`zaakirio/RustyFile`) + peningkatan fitur `collab` link, Scoped Multi-User per folder, Scoped API Keys, dan Audit Log.

---

## 1. Integrasi Plugin (`manifest.json`)

Mengikuti format persis plugin `git-deploy`:

```json
{
  "id": "file-share",
  "name": "File Share & Drive",
  "version": "0.1.0",
  "description": "Lightweight multi-root file manager, Drop/Download/Collab share links, TUS resumable upload, scoped users, and external API tokens.",
  "author": "PaneRust",
  "sidebar_label": "File Share",
  "ui_entry": "ui/index.html",
  "daemon_bin": "panerust-file-share",
  "transport": {
    "kind": "tcp",
    "port": 9923
  }
}
```

### Environment Variables untuk Daemon
- `FILE_SHARE_PORT`: default `9923` (bind hanya ke `127.0.0.1` untuk API internal; atau `0.0.0.0` / diproxy lewat PaneRust core untuk `/share/{token}` publik).
- `FILE_SHARE_DATA_DIR`: direktori state SQLite & temp TUS chunks (misal `<plugin_dir>/data`).
- `FILE_SHARE_DEFAULT_ROOT`: direktori default penyimpanan file (misal `/mnt/data/shared` atau `PANERUST_DATA_DIR`).
- `FILE_SHARE_SECURE_COOKIE`: `false` untuk LAN HTTP (`192.168.x.x`), `true` jika di balik HTTPS.

---

## 2. Struktur Direktori Proyek

```text
panerust/
├── daemons/
│   └── file-share/
│       ├── Cargo.toml
│       └── src/
│           ├── main.rs            # Axum server, graceful shutdown, state init
│           ├── config.rs          # Env parsing & defaults
│           ├── db.rs              # SQLite pool & embedded SQL migrations
│           ├── path_guard.rs      # Canonical path resolution & anti-traversal guard
│           ├── auth.rs            # Scoped user session, API key & share password verify
│           ├── watcher.rs         # notify watcher -> update SQLite file_index
│           └── routes/
│               ├── files.rs       # Browse, mkdir, move, delete, streaming upload, Range download, ZIP
│               ├── tus.rs         # TUS 1.0.0 resumable upload (/api/tus)
│               ├── shares.rs      # Admin CRUD shares (/api/shares)
│               ├── public.rs      # Public share endpoints (/api/public/shares/{token}/*)
│               ├── users.rs       # Scoped users & API keys (/api/users, /api/keys)
│               ├── search.rs      # Instant SQLite search (/api/search)
│               └── audit.rs       # Activity log (/api/audit)
└── examples/
    └── plugins/
        └── file-share/
            ├── manifest.json
            ├── ui/
            │   └── index.html     # Single-file built UI
            └── ui-src/            # React + Vite + Tailwind (selaras Botanical Workshop)
```

---

## 3. Skema Database SQLite (`data/file-share.db`)

Gunakan `rusqlite` (bundled) atau `sqlx` (SQLite) dengan mode `WAL` (`PRAGMA journal_mode=WAL;`) agar baca/tulis cepat dan aman:

```sql
-- 1. Direktori root yang diizinkan (multi-source)
CREATE TABLE roots (
    id TEXT PRIMARY KEY,              -- contoh: "shared", "backups"
    label TEXT NOT NULL,              -- contoh: "Folder Sharing RS"
    host_path TEXT NOT NULL UNIQUE,   -- contoh: "/mnt/data/shared"
    read_only INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

-- 2. Public Share Links (download | drop | collab)
CREATE TABLE shares (
    token TEXT PRIMARY KEY,           -- 32-43 char URL-safe random token
    root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
    rel_path TEXT NOT NULL,           -- path relatif di dalam root ("" = root)
    is_dir INTEGER NOT NULL,          -- 1 = folder, 0 = file
    kind TEXT NOT NULL CHECK (kind IN ('download', 'drop', 'collab')),
    password_hash TEXT,               -- NULL jika tanpa password
    max_file_bytes INTEGER,           -- opsional batas ukuran per file upload
    expires_at TEXT,                  -- ISO-8601 UTC, NULL jika permanen
    download_count INTEGER NOT NULL DEFAULT 0,
    upload_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

-- 3. Scoped Users (pegawai/tim dengan akses terkunci ke 1 folder)
CREATE TABLE scoped_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
    scope_path TEXT NOT NULL DEFAULT '', -- dikunci ke subfolder ini saja
    can_read INTEGER NOT NULL DEFAULT 1,
    can_upload INTEGER NOT NULL DEFAULT 1,
    can_delete INTEGER NOT NULL DEFAULT 0,
    can_share INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

-- 4. Scoped API Keys (untuk integrasi aplikasi/script eksternal)
CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,              -- contoh: "Aplikasi SIMRS Uploader"
    key_prefix TEXT NOT NULL,         -- 8 char awal untuk tampilan UI
    key_hash TEXT NOT NULL UNIQUE,    -- SHA-256 hex dari full key
    root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
    scope_path TEXT NOT NULL DEFAULT '',
    permissions TEXT NOT NULL,        -- CSV: "read,upload" / "read,upload,delete"
    expires_at TEXT,
    last_used_at TEXT,
    created_at TEXT NOT NULL
);

-- 5. State Resumable Upload TUS 1.0.0
CREATE TABLE tus_uploads (
    id TEXT PRIMARY KEY,
    root_id TEXT NOT NULL,
    dest_rel_path TEXT NOT NULL,
    filename TEXT NOT NULL,
    total_size INTEGER NOT NULL,
    offset INTEGER NOT NULL DEFAULT 0,
    temp_file TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

-- 6. Indeks Pencarian Instan
CREATE TABLE file_index (
    root_id TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    name TEXT NOT NULL,
    is_dir INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    modified_at INTEGER NOT NULL,
    PRIMARY KEY (root_id, rel_path)
);
CREATE INDEX idx_file_index_name ON file_index(name COLLATE NOCASE);

-- 7. Audit Log Aktivitas
CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_type TEXT NOT NULL,         -- 'admin' | 'scoped_user' | 'api_key' | 'share_token'
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,             -- 'upload' | 'download' | 'delete' | 'mkdir' | 'move' | 'share_create' | 'share_revoke'
    root_id TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    client_ip TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
);
```

---

## 4. Aturan Keamanan Kritis (`path_guard.rs` & Auth)

1. **Anti Path Traversal Mutlak:**
   - Setiap `rel_path` dari user dibersihkan: tolak `..`, null byte `\0`, dan path absolut.
   - Gabungkan `canonical_root.join(clean_rel_path)`.
   - Untuk path yang sudah ada: `fs::canonicalize(&target)` **wajib** `.starts_with(&canonical_root)` (mencegah *symlink escape* keluar dari root!).
   - Untuk file/folder baru: validasi parent directory dengan `canonicalize` + pastikan `file_name` hanya 1 komponen normal (`Component::Normal`).
2. **Scope Enforcement:**
   - Untuk `scoped_user`, `api_key`, dan `share`: hitung `effective_root = canonical_root.join(scope_path)`, lalu perlakukan `effective_root` sebagai batas absolut (user tidak pernah bisa naik ke atas `scope_path`).
3. **Mode `drop` Harus Buta (Blind Drop):**
   - Jika `share.kind == "drop"`, endpoint `GET /api/public/shares/{token}` **hanya** mengembalikan `{ name, has_password, kind: "drop", is_dir: true }` — **JANGAN pernah** mengirim daftar file di dalam folder!
   - Jika ada tabrakan nama file saat upload via `drop`, tambahkan sufiks unik (misal `laporan (1).pdf`) agar uploader tidak bisa menimpa file milik orang lain.
4. **Streaming I/O (Anti-OOM untuk RAM 3.2 GiB):**
   - Upload multipart & TUS langsung disalin per-chunk ke `tokio::fs::File` (buffer `64 KiB`), tidak pernah `.bytes().await` ke RAM.
   - Download file memakai `tokio::fs::File` + dukungan header `Range: bytes=start-end` (`206 Partial Content`) agar mendukung *resume*.
   - Download ZIP multi-file memakai streaming ZIP (`async_zip` + `tokio::io::duplex`) tanpa file ZIP sementara di disk.

---

## 5. Kontrak API Lengkap

### A. Public Share Endpoints (Akses Tanpa Login Admin)
- `GET /api/public/shares/{token}`
  - Mengembalikan metadata share. Untuk `kind: "download"` / `"collab"` (dan jika password sudah terverifikasi), sertakan `entries: [...]` untuk `?path=...`.
- `POST /api/public/shares/{token}/verify`
  - Body: `{ "password": "..." }` → set `HttpOnly` cookie khusus token tersebut (`share_auth_<prefix>`).
- `GET /api/public/shares/{token}/download?path=...`
  - Khusus `download` / `collab`. Mendukung `Range` untuk file tunggal, dan streaming ZIP untuk folder.
- `POST /api/public/shares/{token}/upload?path=...`
  - Khusus `drop` / `collab`. `multipart/form-data` field `file` (mendukung multi-file).
  - Response `201 Created`: `{ "uploaded": [{ "name": "laporan.pdf", "size": 123456 }] }`.

### B. Authenticated Endpoints (Admin PaneRust / Scoped User / API Key)
- `GET /api/roots` | `POST /api/roots` | `DELETE /api/roots/{id}` *(Admin only)*
- `GET /api/files?root={id}&path={rel}` — daftar isi folder + breadcrumb + kapasitas disk root.
- `POST /api/files/mkdir` — `{ "root": "...", "path": "folder/baru" }`
- `POST /api/files/upload?root={id}&path={rel}` — streaming multipart upload.
- `OPTIONS / POST / HEAD / PATCH / DELETE /api/tus` — protokol TUS `1.0.0` (`Tus-Resumable: 1.0.0`, `Upload-Length`, `Upload-Offset`, `Upload-Metadata: filename <b64>,root <b64>,destination <b64>`).
- `GET /api/files/download?root={id}&path={rel}` — download file (`Range`) atau `?paths=a,b` untuk streaming ZIP.
- `GET /api/files/content?root={id}&path={rel}` & `PUT /api/files/content` — baca & simpan teks UTF-8 (`<= 5 MiB`, dengan `etag`/revision check).
- `PATCH /api/files/move` — `{ "root": "...", "from": "...", "to": "..." }` (rename/pindah).
- `DELETE /api/files?root={id}&path={rel}` — hapus file/folder.
- `GET /api/search?root={id}&q={query}` — pencarian instan dari `file_index` (limit 50 hasil).
- `GET / POST / DELETE /api/shares` — manajemen public share links.
- `GET / POST / PATCH / DELETE /api/users` — manajemen `scoped_users`.
- `GET / POST / DELETE /api/keys` — buat & cabut `api_keys` (full key hanya ditampilkan 1x saat pembuatan).
- `GET /api/audit?limit=100` — riwayat aktivitas terakhir.

---

## 6. Rancangan UI Multi-View (`examples/plugins/file-share/ui-src/`)

Selaras dengan *Botanical Workshop* dan `UiPrimitives.tsx` milik `git-deploy`:

1. **Top Bar Plugin:** Navigasi antar tab **Files**, **Shares**, **Users & API**, **Activity**, serta dropdown pemilihan **Root Folder** & status health daemon.
2. **Tab 1 — Files:**
   - Breadcrumb interaktif + kotak **Instant Search** (`Ctrl+K` / `Ctrl+F`).
   - Tombol **Upload** (drag & drop zone + progress bar per file + dukungan TUS resume) & **New Folder**.
   - Tabel file (checkbox multi-select, ikon tipe file, ukuran, waktu ubah, aksi cepat: Download, Share, Rename, Delete).
   - Drawer/Modal **Preview** (gambar, PDF, dan editor teks dengan `Ctrl+S`).
3. **Tab 2 — Shares:**
   - Daftar semua link aktif dengan badge warna (`Download`, `Drop`, `Collab`), status password/expired, hit counter, tombol **Copy URL**, **API Snippet**, dan **Revoke**.
   - **Modal API Snippet** (langsung siap salin untuk pegawai/developer):
     - `curl` upload (`POST /api/public/shares/{token}/upload`)
     - `curl` download (`GET /api/public/shares/{token}/download`)
     - Contoh `fetch` (JS) & `requests` (Python).
4. **Tab 3 — Users & API Keys:**
   - Tambah/edit **Scoped User** (pilih root + subfolder, centang izin `Read / Upload / Delete / Share`).
   - Buat **Scoped API Key** (pilih folder + izin + expired) → tampilkan key 1x beserta contoh header `Authorization: Bearer <key>`.
5. **Tab 4 — Activity (Audit Log):**
   - Filter berdasarkan aksi (`upload`, `download`, `delete`) dan daftar tabel aktivitas terbaru.

---

## 7. Checklist Implementasi Bertahap

### Fase 1 — Core Daemon & Public Share MVP
- [ ] Scaffold crate `daemons/file-share/` (`axum`, `tokio`, `rusqlite`, `tower-http`, `serde`, `uuid`, `sha2`).
- [ ] Implementasi `db.rs` (migrasi SQLite WAL) dan `path_guard.rs` + unit test path traversal & symlink escape.
- [ ] Implementasi endpoint `roots`, `files` (list, mkdir, move, delete, streaming multipart upload, HTTP `Range` download).
- [ ] Implementasi `shares` & `public` endpoints (`download`, `drop`, `collab`, password verify, expiration).
- [ ] Bangun UI Tahap 1 (Tab **Files** + Tab **Shares** + Modal **API Snippet**) dan `manifest.json`.

### Fase 2 — Resumable Upload (TUS), Search & ZIP
- [ ] Implementasi protokol TUS `1.0.0` (`/api/tus`) + cleanup otomatis chunk expired.
- [ ] Implementasi `watcher.rs` (`notify`) + `file_index` SQLite + `GET /api/search`.
- [ ] Implementasi streaming ZIP download untuk multi-file & folder.
- [ ] Tambah preview gambar/PDF & inline text editor di UI.

### Fase 3 — Scoped Multi-User, API Keys, Audit & Release
- [ ] Implementasi `scoped_users` (login terisolasi ke folder) dan `api_keys` (`Bearer` token).
- [ ] Implementasi `audit_logs` + rotasi otomatis + Tab **Users & API** & **Activity** di UI.
- [ ] Uji `cargo test` (zero warning), cek ukuran binary release (`< 4 MB`), dan tambahkan packaging `file-share-linux-x86_64.tar.gz` ke `.github/workflows/release.yml` & `plugins-catalog.json`.
