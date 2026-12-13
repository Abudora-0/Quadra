//! data/settings.json: open tabs, recent files and saved inputs.
//! The interface owns its shape, Rust only reads and writes it.

use crate::paths;
use std::fs;
use std::path::PathBuf;

fn file() -> PathBuf {
    paths::app_dir().join("data").join("settings.json")
}

#[tauri::command(async)]
pub fn load_settings() -> serde_json::Value {
    fs::read(file())
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

#[tauri::command(async)]
pub fn save_settings(settings: serde_json::Value) -> Result<(), String> {
    let path = file();
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    }
    let bytes = serde_json::to_vec_pretty(&settings).map_err(|error| error.to_string())?;
    paths::write_atomic(&path, &bytes).map_err(|error| error.to_string())
}
