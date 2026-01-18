use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex},
};

use rusqlite::{Connection, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

use crate::error::AppError;

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    pub fn open_and_migrate(data_dir: &Path, default_root: &Path) -> Result<Self, AppError> {
        let state_dir = data_dir.join("data");
        fs::create_dir_all(&state_dir)
            .map_err(|e| AppError::Internal(format!("Failed to create data dir: {e}")))?;

        let db_path = state_dir.join("file-share.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| AppError::Internal(format!("Failed to open SQLite database: {e}")))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;

            CREATE TABLE IF NOT EXISTS roots (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                host_path TEXT NOT NULL UNIQUE,
                read_only INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS shares (
                token TEXT PRIMARY KEY,
                root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
                rel_path TEXT NOT NULL,
                is_dir INTEGER NOT NULL,
                kind TEXT NOT NULL CHECK (kind IN ('download', 'drop', 'collab')),
                password_hash TEXT,
                max_file_bytes INTEGER,
                expires_at TEXT,
                download_count INTEGER NOT NULL DEFAULT 0,
                upload_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scoped_users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
                scope_path TEXT NOT NULL DEFAULT '',
                can_read INTEGER NOT NULL DEFAULT 1,
                can_upload INTEGER NOT NULL DEFAULT 1,
                can_delete INTEGER NOT NULL DEFAULT 0,
                can_share INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS api_keys (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                key_prefix TEXT NOT NULL,
                key_hash TEXT NOT NULL UNIQUE,
                root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
                scope_path TEXT NOT NULL DEFAULT '',
                permissions TEXT NOT NULL,
                expires_at TEXT,
                last_used_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                actor_type TEXT NOT NULL,
                actor_id TEXT NOT NULL,
                action TEXT NOT NULL,
                root_id TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                client_ip TEXT NOT NULL,
                detail TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS share_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token TEXT NOT NULL REFERENCES shares(token) ON DELETE CASCADE,
                action TEXT NOT NULL,
                file_path TEXT NOT NULL DEFAULT '',
                client_ip TEXT NOT NULL DEFAULT '',
                device_summary TEXT NOT NULL DEFAULT '',
                user_agent TEXT NOT NULL DEFAULT '',
                accept_language TEXT NOT NULL DEFAULT '',
                referer TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_share_events_token ON share_events(token, id DESC);
            ",
        )
        .map_err(|e| AppError::Internal(format!("SQLite migration failed: {e}")))?;

        // Idempotent column migrations for existing databases.
        for alter in [
            "ALTER TABLE shares ADD COLUMN allow_delete INTEGER NOT NULL DEFAULT 0",
            "ALTER TABLE shares ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0",
        ] {
            let _ = conn.execute(alter, []);
        }

        let root_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM roots", [], |row| row.get(0))
            .unwrap_or(0);
        if root_count == 0 {
            let _ = fs::create_dir_all(default_root);
            if let Ok(canon) = fs::canonicalize(default_root) {
                let now = now_iso8601();
                let _ = conn.execute(
                    "INSERT INTO roots (id, label, host_path, read_only, created_at) VALUES (?1, ?2, ?3, 0, ?4)",
                    params![
                        "default",
                        "Default Shared Root",
                        canon.to_string_lossy().to_string(),
                        now
                    ],
                );
            }
        }

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn with_conn<F, T>(&self, f: F) -> Result<T, AppError>
    where
        F: FnOnce(&Connection) -> Result<T, AppError>,
    {
        let guard = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        f(&guard)
    }
}

pub fn now_iso8601() -> String {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .unwrap_or_else(|_| "1970-01-01T00:00:00Z".to_string())
}
