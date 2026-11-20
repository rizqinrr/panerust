pub mod manifest;
pub mod proxy;
pub mod supervisor;

use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Component, Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use tokio::{
    net::{TcpStream, UnixStream},
    process::Command,
};

use crate::error::AppError;

pub use manifest::{PluginInfo, PluginManifest, PluginTransport, PluginsListResponse, validate_plugin_id};
pub use supervisor::PluginSupervisor;

const PROBE_TIMEOUT: Duration = Duration::from_millis(250);

/// Deep module managing optional separately-installed plugins under `PANERUST_PLUGINS_DIR`.
/// Zero overhead when the plugins directory is missing or empty.
#[derive(Debug, Clone)]
pub struct PluginRegistry {
    root: PathBuf,
}

impl PluginRegistry {
    pub fn new(plugins_dir: PathBuf) -> Self {
        Self { root: plugins_dir }
    }

    pub fn dir_display(&self) -> String {
        self.root.to_string_lossy().to_string()
    }

    /// Dynamically scan `plugins_dir` for valid `<id>/manifest.json` packages.
    pub async fn list(&self, disabled_ids: &[String]) -> PluginsListResponse {
        let mut plugins = Vec::new();
        let Ok(entries) = fs::read_dir(&self.root) else {
            return PluginsListResponse {
                plugins_dir: self.dir_display(),
                plugins,
            };
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let folder_name = entry.file_name().to_string_lossy().to_string();
            if validate_plugin_id(&folder_name).is_err() {
                continue;
            }
            let manifest_path = path.join("manifest.json");
            let Ok(raw) = fs::read_to_string(&manifest_path) else {
                continue;
            };
            let Ok(manifest) = serde_json::from_str::<PluginManifest>(&raw) else {
                tracing::warn!(?manifest_path, "Skipping invalid plugin manifest.json");
                continue;
            };
            if manifest.id != folder_name || validate_plugin_id(&manifest.id).is_err() {
                tracing::warn!(folder = %folder_name, id = %manifest.id, "Plugin folder/id mismatch");
                continue;
            }

            let enabled = !disabled_ids.iter().any(|d| d == &manifest.id);
            let reachable = if enabled {
                probe_transport(&manifest.transport).await
            } else {
                false
            };
            let has_ui = manifest
                .ui_entry
                .as_ref()
                .map(|rel| self.resolve_ui_path(&manifest, rel).is_ok())
                .unwrap_or(false);

            plugins.push(PluginInfo {
                sidebar_label: manifest
                    .sidebar_label
                    .clone()
                    .unwrap_or_else(|| manifest.name.clone()),
                transport_summary: manifest.transport.summary(),
                id: manifest.id,
                name: manifest.name,
                version: manifest.version,
                description: manifest.description,
                author: manifest.author,
                enabled,
                reachable,
                has_ui,
            });
        }

        plugins.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

        PluginsListResponse {
            plugins_dir: self.dir_display(),
            plugins,
        }
    }

    pub fn load_manifest(&self, id: &str) -> Result<PluginManifest, AppError> {
        validate_plugin_id(id)?;
        let plugin_dir = self.plugin_dir(id)?;
        let raw = fs::read_to_string(plugin_dir.join("manifest.json"))
            .map_err(|_| AppError::NotFound(format!("Plugin '{id}' tidak ditemukan.")))?;
        let manifest: PluginManifest = serde_json::from_str(&raw)
            .map_err(|e| AppError::Internal(format!("manifest.json plugin '{id}' rusak: {e}")))?;
        if manifest.id != id {
            return Err(AppError::BadRequest(
                "ID pada manifest.json tidak sesuai nama folder plugin.".to_string(),
            ));
        }
        Ok(manifest)
    }

    /// Resolve a static UI file strictly inside the plugin's own directory (no traversal/symlink escape).
    pub fn resolve_ui_path(&self, manifest: &PluginManifest, rel: &str) -> Result<PathBuf, AppError> {
        let plugin_dir = self.plugin_dir(&manifest.id)?;
        let clean = sanitize_rel_path(rel)?;
        let candidate = plugin_dir.join(clean);
        let canonical = fs::canonicalize(&candidate)
            .map_err(|_| AppError::NotFound("Aset UI plugin tidak ditemukan.".to_string()))?;
        if !canonical.starts_with(&plugin_dir) || !canonical.is_file() {
            return Err(AppError::Forbidden(
                "Akses aset di luar direktori plugin ditolak.".to_string(),
            ));
        }
        Ok(canonical)
    }

    /// Safely remove an installed plugin folder from `plugins_dir`.
    pub fn uninstall(&self, id: &str) -> Result<(), AppError> {
        validate_plugin_id(id)?;
        let canonical_root = fs::canonicalize(&self.root)
            .map_err(|_| AppError::NotFound("Direktori plugin tidak ditemukan.".to_string()))?;
        let target = self.plugin_dir(id)?;
        if target == canonical_root || !target.starts_with(&canonical_root) {
            return Err(AppError::Forbidden("Akses hapus plugin ditolak.".to_string()));
        }
        fs::remove_dir_all(&target)
            .map_err(|e| AppError::Internal(format!("Gagal menghapus folder plugin '{id}': {e}")))?;
        Ok(())
    }

    /// Download, SHA256-verify, and extract an official catalog plugin into `plugins_dir/<id>`.
    /// When `upgrade` is true, updates existing plugin files in place while preserving user data files.
    pub async fn install_from_catalog(
        &self,
        id: &str,
        download_url: &str,
        expected_sha256: &str,
        upgrade: bool,
    ) -> Result<(), AppError> {
        validate_plugin_id(id)?;
        let allowed_prefix = download_url.starts_with("https://raw.githubusercontent.com/rizqinrr/panerust/")
            || download_url.starts_with("https://github.com/rizqinrr/panerust/releases/");
        if !allowed_prefix {
            return Err(AppError::Forbidden(
                "URL unduhan plugin harus berasal dari katalog resmi rizqinrr/panerust."
                    .to_string(),
            ));
        }

        let mut sha = expected_sha256.trim().to_lowercase();
        if sha == "from-release"
            && download_url.starts_with("https://github.com/rizqinrr/panerust/releases/")
        {
            let sha_url = format!("{download_url}.sha256");
            let sha_dl = Command::new("curl")
                .args(["-fsSL", "--max-time", "15", &sha_url])
                .stdin(Stdio::null())
                .output()
                .await
                .map_err(|e| AppError::ServiceUnavailable(format!("Gagal mengambil SHA256 rilis: {e}")))?;
            if !sha_dl.status.success() {
                return Err(AppError::ServiceUnavailable(
                    "File .sha256 rilis plugin belum tersedia di GitHub Releases.".to_string(),
                ));
            }
            sha = String::from_utf8_lossy(&sha_dl.stdout)
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_lowercase();
        }
        if sha.len() != 64 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(AppError::BadRequest("Format checksum SHA256 tidak valid.".to_string()));
        }

        fs::create_dir_all(&self.root)
            .map_err(|e| AppError::Internal(format!("Gagal membuat direktori plugins: {e}")))?;
        let canonical_root = fs::canonicalize(&self.root)
            .map_err(|e| AppError::Internal(format!("Gagal membaca direktori plugins: {e}")))?;
        let final_dir = canonical_root.join(id);
        if final_dir.exists() && !upgrade {
            return Err(AppError::Conflict(format!(
                "Plugin '{id}' sudah terpasang. Gunakan tombol Perbarui atau Uninstall terlebih dahulu."
            )));
        }

        struct TempDirGuard(PathBuf);
        impl Drop for TempDirGuard {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }

        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let temp_root = std::env::temp_dir().join(format!("panerust-install-{id}-{stamp}"));
        fs::create_dir_all(&temp_root)
            .map_err(|e| AppError::Internal(format!("Gagal membuat folder sementara: {e}")))?;
        let _guard = TempDirGuard(temp_root.clone());

        let archive_path = temp_root.join("plugin.tar.gz");
        let extract_dir = temp_root.join("extracted");
        fs::create_dir_all(&extract_dir)
            .map_err(|e| AppError::Internal(format!("Gagal membuat folder ekstrak: {e}")))?;

        let dl_status = Command::new("curl")
            .args([
                "-fsSL",
                "--max-time",
                "30",
                download_url,
                "-o",
                archive_path.to_str().unwrap_or_default(),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .await
            .map_err(|e| AppError::Internal(format!("Gagal menjalankan curl: {e}")))?;

        if !dl_status.success() {
            return Err(AppError::ServiceUnavailable(
                "Gagal mengunduh paket plugin dari GitHub.".to_string(),
            ));
        }

        let sha_out = Command::new("sha256sum")
            .arg(&archive_path)
            .output()
            .await
            .map_err(|e| AppError::Internal(format!("Gagal menjalankan sha256sum: {e}")))?;
        if !sha_out.status.success() {
            return Err(AppError::Internal("Verifikasi SHA256 gagal dijalankan.".to_string()));
        }
        let actual_sha = String::from_utf8_lossy(&sha_out.stdout)
            .split_whitespace()
            .next()
            .unwrap_or("")
            .to_lowercase();
        if actual_sha != sha {
            return Err(AppError::BadRequest(
                "Checksum SHA256 paket plugin tidak cocok! Instalasi dibatalkan demi keamanan."
                    .to_string(),
            ));
        }

        let tar_status = Command::new("tar")
            .args([
                "-xzf",
                archive_path.to_str().unwrap_or_default(),
                "-C",
                extract_dir.to_str().unwrap_or_default(),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .await
            .map_err(|e| AppError::Internal(format!("Gagal menjalankan tar: {e}")))?;
        if !tar_status.success() {
            return Err(AppError::BadRequest("Arsip plugin (.tar.gz) tidak valid.".to_string()));
        }

        let source_dir = if extract_dir.join("manifest.json").is_file() {
            extract_dir.clone()
        } else if extract_dir.join(id).join("manifest.json").is_file() {
            extract_dir.join(id)
        } else {
            return Err(AppError::BadRequest(
                "Paket plugin tidak berisi manifest.json yang valid.".to_string(),
            ));
        };

        let manifest_raw = fs::read_to_string(source_dir.join("manifest.json"))
            .map_err(|e| AppError::BadRequest(format!("Gagal membaca manifest.json: {e}")))?;
        let manifest: PluginManifest = serde_json::from_str(&manifest_raw)
            .map_err(|e| AppError::BadRequest(format!("Format manifest.json tidak valid: {e}")))?;
        if manifest.id != id {
            return Err(AppError::BadRequest(
                "ID pada manifest.json tidak cocok dengan ID katalog.".to_string(),
            ));
        }

        copy_dir_recursive(&source_dir, &final_dir)
            .map_err(|e| AppError::Internal(format!("Gagal menyalin plugin ke {id}: {e}")))?;

        Ok(())
    }

    pub fn plugin_dir_path(&self, id: &str) -> Result<PathBuf, AppError> {
        self.plugin_dir(id)
    }

    fn plugin_dir(&self, id: &str) -> Result<PathBuf, AppError> {
        let canonical_root = fs::canonicalize(&self.root)
            .map_err(|_| AppError::NotFound("Direktori plugins belum tersedia.".to_string()))?;
        let candidate = canonical_root.join(id);
        let canonical = fs::canonicalize(&candidate)
            .map_err(|_| AppError::NotFound(format!("Plugin '{id}' tidak ditemukan.")))?;
        if !canonical.starts_with(&canonical_root) || !canonical.is_dir() {
            return Err(AppError::Forbidden("Path plugin tidak valid.".to_string()));
        }
        Ok(canonical)
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let target = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else if file_type.is_file() {
            fs::copy(entry.path(), &target)?;
            if let Ok(meta) = fs::metadata(entry.path()) {
                let mode = meta.permissions().mode();
                let _ = fs::set_permissions(&target, fs::Permissions::from_mode(mode));
            }
        }
    }
    Ok(())
}

fn sanitize_rel_path(raw: &str) -> Result<PathBuf, AppError> {
    if raw.contains('\0') {
        return Err(AppError::BadRequest("Path aset tidak valid.".to_string()));
    }
    let trimmed = raw.trim().trim_start_matches('/');
    let mut out = PathBuf::new();
    for comp in Path::new(trimmed).components() {
        match comp {
            Component::Normal(seg) => out.push(seg),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::Forbidden(
                    "Path traversal pada aset plugin ditolak.".to_string(),
                ));
            }
        }
    }
    Ok(out)
}

async fn probe_transport(transport: &PluginTransport) -> bool {
    match transport {
        PluginTransport::Unix { socket } => {
            tokio::time::timeout(PROBE_TIMEOUT, UnixStream::connect(socket))
                .await
                .map(|r| r.is_ok())
                .unwrap_or(false)
        }
        PluginTransport::Tcp { port } => {
            if *port == 0 {
                return false;
            }
            tokio::time::timeout(PROBE_TIMEOUT, TcpStream::connect(("127.0.0.1", *port)))
                .await
                .map(|r| r.is_ok())
                .unwrap_or(false)
        }
        PluginTransport::None => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn discovers_valid_plugin_and_blocks_ui_traversal() {
        let root = std::env::temp_dir().join(format!("panerust_plugins_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let pdir = root.join("sample-pkg");
        fs::create_dir_all(pdir.join("ui")).unwrap();
        fs::write(pdir.join("ui/index.html"), "<h1>Plugin OK</h1>").unwrap();
        fs::write(
            pdir.join("manifest.json"),
            r#"{"id":"sample-pkg","name":"Sample Pkg","version":"0.1.0","transport":{"kind":"none"},"ui_entry":"ui/index.html"}"#,
        )
        .unwrap();

        let reg = PluginRegistry::new(root.clone());
        let listed = reg.list(&[]).await;
        assert_eq!(listed.plugins.len(), 1);
        assert_eq!(listed.plugins[0].id, "sample-pkg");
        assert!(listed.plugins[0].has_ui);
        assert!(listed.plugins[0].reachable);

        let manifest = reg.load_manifest("sample-pkg").unwrap();
        assert!(reg.resolve_ui_path(&manifest, "ui/index.html").is_ok());
        assert!(reg.resolve_ui_path(&manifest, "../../etc/passwd").is_err());

        reg.uninstall("sample-pkg").unwrap();
        assert!(reg.list(&[]).await.plugins.is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
