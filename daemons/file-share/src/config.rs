use std::{env, path::PathBuf};

#[derive(Debug, Clone)]
pub struct Config {
    pub port: u16,
    pub data_dir: PathBuf,
    pub default_root: PathBuf,
}

impl Config {
    pub fn from_env() -> Self {
        let port = env::var("FILE_SHARE_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .filter(|&p| p > 0)
            .unwrap_or(9923);

        let data_dir = env::var("FILE_SHARE_DATA_DIR")
            .or_else(|_| env::var("PANERUST_PLUGIN_DIR"))
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("."));

        let default_root = env::var("FILE_SHARE_DEFAULT_ROOT")
            .or_else(|_| env::var("PANERUST_DATA_DIR"))
            .map(PathBuf::from)
            .unwrap_or_else(|_| data_dir.join("shared"));

        Self {
            port,
            data_dir,
            default_root,
        }
    }
}
