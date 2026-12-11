pub mod manifest;
pub mod proxy;

use std::{
    fs,
    path::{Component, Path, PathBuf},
    time::Duration,
};

use tokio::net::{TcpStream, UnixStream};

use crate::error::AppError;

pub use manifest::{PluginInfo, PluginManifest, PluginTransport, PluginsListResponse, validate_plugin_id};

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
