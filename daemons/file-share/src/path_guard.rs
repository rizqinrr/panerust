use std::{
    fs,
    path::{Component, Path, PathBuf},
};

use crate::error::AppError;

/// Normalize a user-supplied relative path into a clean relative `PathBuf`,
/// rejecting null bytes, backslashes, absolute paths, and `..` traversal.
pub fn sanitize_rel_path(raw: &str) -> Result<PathBuf, AppError> {
    if raw.contains('\0') || raw.contains('\\') {
        return Err(AppError::BadRequest("Invalid characters in path.".to_string()));
    }
    let trimmed = raw.trim().trim_start_matches('/');
    if trimmed.is_empty() {
        return Ok(PathBuf::new());
    }
    let mut out = PathBuf::new();
    for comp in Path::new(trimmed).components() {
        match comp {
            Component::Normal(seg) => {
                let s = seg.to_string_lossy();
                if s.is_empty() || s == "." || s == ".." {
                    return Err(AppError::BadRequest("Invalid path segment.".to_string()));
                }
                out.push(seg);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::Forbidden("Path traversal is not allowed.".to_string()));
            }
        }
    }
    Ok(out)
}

/// Validate a single file or folder name (no `/` or `..`).
pub fn validate_entry_name(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
    {
        return Err(AppError::BadRequest("Invalid file or folder name.".to_string()));
    }
    Ok(trimmed.to_string())
}

/// Canonicalize `root` and resolve an existing `rel_path` inside it,
/// guaranteeing no symlink can escape outside `root`.
pub fn resolve_existing_in_root(root: &Path, rel_path: &str) -> Result<PathBuf, AppError> {
    let canon_root = fs::canonicalize(root)
        .map_err(|_| AppError::NotFound("Root directory does not exist on host.".to_string()))?;
    let clean_rel = sanitize_rel_path(rel_path)?;
    let joined = canon_root.join(&clean_rel);
    let canon_target = fs::canonicalize(&joined)
        .map_err(|_| AppError::NotFound("Requested path does not exist.".to_string()))?;
    if !canon_target.starts_with(&canon_root) {
        return Err(AppError::Forbidden("Access outside root directory is denied.".to_string()));
    }
    Ok(canon_target)
}

/// Resolve a destination path inside `root` for creating a new file or folder.
/// Canonicalizes the existing parent directory to prevent symlink escape.
pub fn resolve_new_in_root(root: &Path, rel_dir: &str, name: &str) -> Result<PathBuf, AppError> {
    let safe_name = validate_entry_name(name)?;
    let canon_dir = resolve_existing_in_root(root, rel_dir)?;
    if !canon_dir.is_dir() {
        return Err(AppError::BadRequest("Destination parent is not a directory.".to_string()));
    }
    let target = canon_dir.join(&safe_name);
    if target.exists() {
        // If target already exists (e.g. symlink), ensure it does not escape root.
        let canon_target = fs::canonicalize(&target)
            .map_err(|e| AppError::Internal(format!("Failed to inspect destination: {e}")))?;
        let canon_root = fs::canonicalize(root)
            .map_err(|e| AppError::Internal(format!("Failed to inspect root: {e}")))?;
        if !canon_target.starts_with(&canon_root) {
            return Err(AppError::Forbidden("Destination escapes root directory.".to_string()));
        }
    }
    Ok(target)
}

pub fn join_rel(base: &str, child: &str) -> String {
    let b = base.trim_matches('/');
    let c = child.trim_matches('/');
    if b.is_empty() {
        c.to_string()
    } else if c.is_empty() {
        b.to_string()
    } else {
        format!("{b}/{c}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;

    #[test]
    fn rejects_traversal_and_symlink_escape() {
        assert!(sanitize_rel_path("../etc/passwd").is_err());
        assert!(sanitize_rel_path("a/../../b").is_err());
        assert!(sanitize_rel_path("a\\b").is_err());
        assert_eq!(sanitize_rel_path("/docs/2026/").unwrap(), PathBuf::from("docs/2026"));

        let base = std::env::temp_dir().join(format!("fs_guard_test_{}", std::process::id()));
        let root = base.join("root");
        let outside = base.join("outside.txt");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&root).unwrap();
        fs::write(&outside, b"secret").unwrap();
        symlink(&outside, root.join("escape.txt")).unwrap();

        let err = resolve_existing_in_root(&root, "escape.txt");
        assert!(err.is_err());

        fs::write(root.join("ok.txt"), b"hello").unwrap();
        assert!(resolve_existing_in_root(&root, "ok.txt").is_ok());

        let _ = fs::remove_dir_all(&base);
    }
}
