# PLUGINS.md: PaneRust Modular Plugin Architecture

PaneRust Core sengaja dijaga tetap ringan (~4.2 MB single binary, target `< 20 MB` RAM). Fitur tambahan seperti **Stacks / App Catalog**, **Alerts (Bot WA / Telegram)**, **Git Deployer**, **Caddy Proxy**, atau **Backup S3** dipasang **secara terpisah** sebagai plugin opsional. Jika tidak ada plugin yang dipasang, beban RAM dan disk plugin adalah **0**.

---

## 1. Prinsip Utama

1. **Opt-In & Terpisah:** Instalasi default PaneRust tidak menyertakan plugin aktif apa pun. Folder `PANERUST_PLUGINS_DIR` (default `./plugins` atau `/opt/panerust/plugins`) kosong secara bawaan.
2. **Bebas Bahasa Pemrograman:** Plugin adalah proses/binary terpisah (bisa ditulis dengan Rust, Go, Python, Node.js, atau shell) yang berkomunikasi dengan Core lewat HTTP/1.1 melalui **Unix Domain Socket** atau **Localhost Loopback (`127.0.0.1`)**.
3. **Autentikasi Terpusat di Core:** Semua endpoint `/api/plugins/{id}/proxy/*` dan `/api/plugins/{id}/ui/*` dilindungi oleh session cookie & rate-limit PaneRust Core. Header `Cookie` dibersihkan sebelum diteruskan ke plugin (diganti `X-PaneRust-User`), sehingga plugin tidak pernah melihat token sesi admin.
4. **Anti-SSRF:** Core hanya mengizinkan transport `unix` (path socket lokal) atau `tcp` ke `127.0.0.1` / `localhost`. Host eksternal ditolak.
5. **Isolasi Config:** Menghapus atau mematikan plugin tidak pernah menyentuh `.env`, `settings.json`, `apps.json`, atau folder `PANERUST_DATA_DIR`.

---

## 2. Struktur Folder Plugin

Setiap plugin menempati 1 subfolder di dalam `PANERUST_PLUGINS_DIR`:

```text
/opt/panerust/plugins/
└── <plugin-id>/
    ├── manifest.json          # Wajib: metadata, transport, & deklarasi UI
    ├── ui/                    # Opsional: halaman UI statis plugin
    │   └── index.html
    └── <binary-atau-script>   # Proses plugin mandiri (bisa dijalankan via systemd)
```

Aturan `<plugin-id>`: huruf kecil `a-z`, angka `0-9`, `-`, atau `_` (1-32 karakter, diawali huruf/angka).

---

## 3. Spesifikasi `manifest.json`

```json
{
  "id": "alerts",
  "name": "Server Alerts",
  "version": "0.1.0",
  "description": "Kirim peringatan suhu, disk, dan status container ke Bot WA atau Telegram.",
  "author": "panerust-community",
  "sidebar_label": "Alerts",
  "transport": {
    "kind": "tcp",
    "port": 18101
  },
  "ui_entry": "ui/index.html"
}
```

### Pilihan `transport`
1. **Unix Domain Socket (Direkomendasikan di Linux):**
   ```json
   "transport": { "kind": "unix", "socket": "/run/panerust/alerts.sock" }
   ```
2. **Localhost Loopback TCP (`127.0.0.1` saja):**
   ```json
   "transport": { "kind": "tcp", "port": 18101 }
   ```
3. **Static / UI-only (Opsional, tanpa daemon backend):**
   ```json
   "transport": { "kind": "none" }
   ```

---

## 4. Kontrak Endpoint Core

| Method & Endpoint | Fungsi |
| :--- | :--- |
| `GET /api/plugins` | Daftar seluruh plugin terpasang beserta status `enabled`, `reachable`, dan `has_ui` |
| `POST /api/plugins/{id}/toggle` | Aktifkan atau nonaktifkan plugin (`{ "enabled": true/false }`) |
| `DELETE /api/plugins/{id}` | Uninstall (menghapus folder plugin dari `PANERUST_PLUGINS_DIR`) |
| `GET /api/plugins/{id}/ui` | Menyajikan file `ui_entry` plugin (terautentikasi & sandboxed) |
| `GET /api/plugins/{id}/ui/{*path}` | Menyajikan aset statis di dalam folder `ui/` plugin |
| `ANY /api/plugins/{id}/proxy/{*rest}` | Meneruskan request HTTP terautentikasi ke socket/port plugin |

---

## 5. Cara Menguji Plugin Contoh (Opsional)

Di folder `examples/plugins/alerts-demo/` tersedia 1 contoh plugin mandiri yang **tidak terpasang secara default**. Untuk mencobanya secara terpisah:

```bash
# 1. Pasang plugin ke folder plugins/
mkdir -p plugins
cp -r examples/plugins/alerts-demo plugins/alerts-demo

# 2. (Opsional) Jalankan daemon contoh di terminal terpisah agar status jadi "Terhubung":
python3 plugins/alerts-demo/server.py

# 3. Buka http://localhost:1111/plugins untuk melihat, mengaktifkan, atau uninstall plugin.
```
