use std::{
    ffi::CString,
    fs,
    os::unix::ffi::OsStrExt,
    path::{Component, Path, PathBuf},
    time::UNIX_EPOCH,
};

use serde::Serialize;

use crate::error::AppError;

pub const MIN_FREE_DISK_BYTES: u64 = 500 * 1024 * 1024; // 500 MiB safety floor
pub const TEMP_UPLOAD_PREFIX: &str = ".panerust.tmp.";

#[derive(Debug, Clone, Serialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_epoch: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileListResponse {
    pub path: String,
    pub free_bytes: u64,
    pub total_bytes: u64,
    pub entries: Vec<FileEntry>,
}

/// Deep module owning all sandbox path resolution, symlink blocking, and disk guard rules.
#[derive(Debug, Clone)]
pub struct FileVault {
    root: PathBuf,
}

impl FileVault {
    pub fn new(canonical_root: PathBuf) -> Self {
        Self {
            root: canonical_root,
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Clean and validate a user-supplied relative path (no `..`, no null bytes).
    fn clean_rel_path(raw: &str) -> Result<PathBuf, AppError> {
        if raw.contains('\0') {
            return Err(AppError::BadRequest("Path tidak valid.".to_string()));
        }
        let trimmed = raw.trim().trim_start_matches('/');
        let mut clean = PathBuf::new();
        for comp in Path::new(trimmed).components() {
            match comp {
                Component::Normal(seg) => {
                    let s = seg.to_string_lossy();
                    if s.starts_with(TEMP_UPLOAD_PREFIX) {
                        return Err(AppError::Forbidden(
                            "Akses ke file sementara upload ditolak.".to_string(),
                        ));
                    }
                    clean.push(seg);
                }
                Component::CurDir => {}
                Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                    return Err(AppError::Forbidden(
                        "Akses keluar dari direktori root ditolak.".to_string(),
                    ));
                }
            }
        }
        Ok(clean)
    }

    /// Validate a single file or folder name (no slashes, no `.` or `..`).
    pub fn validate_entry_name(name: &str) -> Result<String, AppError> {
        let trimmed = name.trim();
        if trimmed.is_empty()
            || trimmed == "."
            || trimmed == ".."
            || trimmed.contains('/')
            || trimmed.contains('\\')
            || trimmed.contains('\0')
            || trimmed.starts_with(TEMP_UPLOAD_PREFIX)
        {
            return Err(AppError::BadRequest(format!(
                "Nama file/folder tidak valid: '{name}'."
            )));
        }
        Ok(trimmed.to_string())
    }

    /// Resolve an existing path inside `root`, rejecting any symlink escape.
    pub fn resolve_existing(&self, rel: &str) -> Result<PathBuf, AppError> {
        let clean = Self::clean_rel_path(rel)?;
        let candidate = self.root.join(&clean);
        if !candidate.exists() {
            return Err(AppError::NotFound("File atau folder tidak ditemukan.".to_string()));
        }
        let canonical = fs::canonicalize(&candidate)
            .map_err(|e| AppError::NotFound(format!("Gagal membaca path: {e}")))?;
        if !canonical.starts_with(&self.root) {
            return Err(AppError::Forbidden(
                "Symlink atau path di luar root backup ditolak.".to_string(),
            ));
        }
        Ok(canonical)
    }

    /// Resolve a new child entry inside an existing parent directory.
    pub fn resolve_new_entry(&self, parent_rel: &str, name: &str) -> Result<PathBuf, AppError> {
        let valid_name = Self::validate_entry_name(name)?;
        let parent = self.resolve_existing(parent_rel)?;
        if !parent.is_dir() {
            return Err(AppError::BadRequest("Target tujuan bukan direktori.".to_string()));
        }
        Ok(parent.join(valid_name))
    }

    /// Query available and total disk bytes on the filesystem containing `root`.
    pub fn disk_space(&self) -> Result<(u64, u64), AppError> {
        let c_path = CString::new(self.root.as_os_str().as_bytes())
            .map_err(|_| AppError::Internal("Root path mengandung null byte".to_string()))?;
        let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
        let rc = unsafe { libc::statvfs(c_path.as_ptr(), &mut stat) };
        if rc != 0 {
            return Err(AppError::Internal(
                "Gagal membaca kapasitas disk partisi backup.".to_string(),
            ));
        }
        let block_size = stat.f_frsize as u64;
        let free = (stat.f_bavail as u64).saturating_mul(block_size);
        let total = (stat.f_blocks as u64).saturating_mul(block_size);
        Ok((free, total))
    }

    /// Enforce the 500 MiB minimum free-space guard before/during uploads.
    pub fn ensure_disk_space(&self) -> Result<u64, AppError> {
        let (free, _) = self.disk_space()?;
        if free < MIN_FREE_DISK_BYTES {
            return Err(AppError::InsufficientStorage(
                "Sisa ruang disk di bawah batas aman 500 MiB. Upload dibatalkan agar server tetap stabil."
                    .to_string(),
            ));
        }
        Ok(free)
    }

    pub fn list_dir(&self, rel: &str) -> Result<FileListResponse, AppError> {
        let target = self.resolve_existing(rel)?;
        if !target.is_dir() {
            return Err(AppError::BadRequest("Path yang diminta bukan direktori.".to_string()));
        }

        let rel_display = target
            .strip_prefix(&self.root)
            .unwrap_or(Path::new(""))
            .to_string_lossy()
            .to_string();

        let (free_bytes, total_bytes) = self.disk_space().unwrap_or((0, 0));
        let mut entries = Vec::new();

        let read_dir = fs::read_dir(&target)
            .map_err(|e| AppError::Internal(format!("Gagal membaca direktori: {e}")))?;

        for item in read_dir.flatten() {
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with(TEMP_UPLOAD_PREFIX) {
                continue;
            }
            let item_path = item.path();
            // Skip any symlink that escapes the sandbox root.
            let Ok(canonical) = fs::canonicalize(&item_path) else {
                continue;
            };
            if !canonical.starts_with(&self.root) {
                continue;
            }
            let Ok(meta) = fs::metadata(&canonical) else {
                continue;
            };
            let is_dir = meta.is_dir();
            let size_bytes = if is_dir { 0 } else { meta.len() };
            let modified_epoch = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);

            let entry_rel = if rel_display.is_empty() {
                name.clone()
            } else {
                format!("{rel_display}/{name}")
            };

            entries.push(FileEntry {
                name,
                path: entry_rel,
                is_dir,
                size_bytes,
                modified_epoch,
            });
        }

        entries.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(FileListResponse {
            path: rel_display,
            free_bytes,
            total_bytes,
            entries,
        })
    }

    pub fn mkdir(&self, parent_rel: &str, name: &str) -> Result<String, AppError> {
        let target = self.resolve_new_entry(parent_rel, name)?;
        if target.exists() {
            return Err(AppError::Conflict(format!("Folder '{name}' sudah ada.")));
        }
        fs::create_dir(&target)
            .map_err(|e| AppError::Internal(format!("Gagal membuat folder: {e}")))?;
        let rel = target
            .strip_prefix(&self.root)
            .unwrap_or(Path::new(""))
            .to_string_lossy()
            .to_string();
        Ok(rel)
    }

    pub fn rename(&self, rel: &str, new_name: &str) -> Result<String, AppError> {
        let source = self.resolve_existing(rel)?;
        if source == self.root {
            return Err(AppError::Forbidden(
                "Direktori root backup tidak boleh diubah namanya.".to_string(),
            ));
        }
        let valid_name = Self::validate_entry_name(new_name)?;
        let parent = source
            .parent()
            .ok_or_else(|| AppError::BadRequest("Parent path tidak valid.".to_string()))?;
        let dest = parent.join(valid_name);
        if dest.exists() {
            return Err(AppError::Conflict(format!(
                "Nama '{new_name}' sudah digunakan."
            )));
        }
        fs::rename(&source, &dest)
            .map_err(|e| AppError::Internal(format!("Gagal mengubah nama: {e}")))?;
        let rel = dest
            .strip_prefix(&self.root)
            .unwrap_or(Path::new(""))
            .to_string_lossy()
            .to_string();
        Ok(rel)
    }

    pub fn delete(&self, rel: &str) -> Result<(), AppError> {
        let target = self.resolve_existing(rel)?;
        if target == self.root {
            return Err(AppError::Forbidden(
                "Direktori root backup tidak boleh dihapus.".to_string(),
            ));
        }
        if target.is_dir() {
            fs::remove_dir_all(&target)
                .map_err(|e| AppError::Internal(format!("Gagal menghapus folder: {e}")))?;
        } else {
            fs::remove_file(&target)
                .map_err(|e| AppError::Internal(format!("Gagal menghapus file: {e}")))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;

    fn temp_vault(tag: &str) -> (PathBuf, FileVault) {
        let dir = std::env::temp_dir().join(format!(
            "panerust_test_{}_{}",
            tag,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let canonical = fs::canonicalize(&dir).unwrap();
        (canonical.clone(), FileVault::new(canonical))
    }

    #[test]
    fn rejects_path_traversal_and_symlink_escape() {
        let (root, vault) = temp_vault("security");
        assert!(vault.resolve_existing("../../etc/passwd").is_err());
        assert!(vault.resolve_existing("a/../../etc").is_err());

        let link = root.join("escape_link");
        let _ = symlink("/etc", &link);
        assert!(vault.resolve_existing("escape_link").is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn mkdir_list_rename_delete_roundtrip() {
        let (root, vault) = temp_vault("crud");
        let created = vault.mkdir("", "backups").expect("mkdir should work");
        assert_eq!(created, "backups");

        let renamed = vault.rename("backups", "archives").expect("rename should work");
        assert_eq!(renamed, "archives");

        let list = vault.list_dir("").expect("list should work");
        assert_eq!(list.entries.len(), 1);
        assert_eq!(list.entries[0].name, "archives");
        assert!(list.entries[0].is_dir);

        assert!(vault.delete("").is_err()); // root cannot be deleted
        vault.delete("archives").expect("delete should work");
        assert!(vault.list_dir("").unwrap().entries.is_empty());

        let _ = fs::remove_dir_all(&root);
    }
}
