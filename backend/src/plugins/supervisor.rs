use std::{
    collections::HashMap,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::Stdio,
};

use tokio::{
    process::{Child, Command},
    sync::Mutex,
};

use super::{PluginRegistry, manifest::PluginManifest};

/// Manages lifecycle of optional plugin daemon binaries (`manifest.daemon_bin`).
/// Zero overhead when no plugins declare `daemon_bin`.
pub struct PluginSupervisor {
    data_dir: PathBuf,
    children: Mutex<HashMap<String, Child>>,
}

impl PluginSupervisor {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            children: Mutex::new(HashMap::new()),
        }
    }

    /// Start the plugin's `daemon_bin` if declared and not already running.
    pub async fn ensure_started(
        &self,
        plugin_id: &str,
        plugin_dir: &Path,
        manifest: &PluginManifest,
    ) {
        let Some(ref bin_name) = manifest.daemon_bin else {
            return;
        };
        if !is_safe_bin_name(bin_name) {
            tracing::warn!(plugin = %plugin_id, bin = %bin_name, "Rejected unsafe daemon_bin name");
            return;
        }
        let bin_path = plugin_dir.join(bin_name);
        if !bin_path.is_file() {
            tracing::warn!(plugin = %plugin_id, ?bin_path, "Plugin daemon_bin not found on disk");
            return;
        }

        let mut guard = self.children.lock().await;
        if let Some(existing) = guard.get_mut(plugin_id) {
            if let Ok(None) = existing.try_wait() {
                return;
            }
            guard.remove(plugin_id);
        }

        // Ensure executable permission on Linux
        if let Ok(meta) = std::fs::metadata(&bin_path) {
            let mut perms = meta.permissions();
            if perms.mode() & 0o111 == 0 {
                perms.set_mode(0o755);
                let _ = std::fs::set_permissions(&bin_path, perms);
            }
        }

        let mut cmd = Command::new(&bin_path);
        cmd.args(&manifest.daemon_args)
            .current_dir(plugin_dir)
            .env("PANERUST_PLUGIN_DIR", plugin_dir)
            .env("PANERUST_DATA_DIR", &self.data_dir)
            .env("GIT_DEPLOY_DATA_DIR", plugin_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true);

        match cmd.spawn() {
            Ok(child) => {
                tracing::info!(plugin = %plugin_id, bin = %bin_name, "Started plugin daemon");
                guard.insert(plugin_id.to_string(), child);
            }
            Err(err) => {
                tracing::warn!(plugin = %plugin_id, ?bin_path, %err, "Failed to spawn plugin daemon");
            }
        }
    }

    /// Stop and reap a running plugin daemon if present.
    pub async fn stop(&self, plugin_id: &str) {
        let child_opt = {
            let mut guard = self.children.lock().await;
            guard.remove(plugin_id)
        };
        if let Some(mut child) = child_opt {
            let _ = child.kill().await;
            let _ = child.wait().await;
            tracing::info!(plugin = %plugin_id, "Stopped plugin daemon");
        }
    }

    /// Auto-start daemons for all enabled installed plugins on PaneRust startup.
    pub async fn sync_all(&self, registry: &PluginRegistry, disabled_ids: &[String]) {
        let list = registry.list(disabled_ids).await;
        for info in list.plugins {
            if !info.enabled {
                continue;
            }
            if let (Ok(manifest), Ok(dir)) = (
                registry.load_manifest(&info.id),
                registry.plugin_dir_path(&info.id),
            ) {
                if manifest.daemon_bin.is_some() {
                    self.ensure_started(&info.id, &dir, &manifest).await;
                }
            }
        }
    }
}

fn is_safe_bin_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.contains('\0')
}
