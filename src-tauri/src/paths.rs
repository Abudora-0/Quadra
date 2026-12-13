//! Everything Quadra writes lives in the folder that holds the exe.

use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

pub fn app_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// A project root is stored relative to the app folder when it is inside it,
/// so a portable copy still works when the USB drive gets another letter.
pub fn resolve_root(root: &str) -> PathBuf {
    let path = Path::new(root);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        app_dir().join(path)
    }
}

/// Join a path inside a project, refusing anything that could climb out of it.
pub fn inside(root: &str, relative: &str) -> Result<PathBuf, String> {
    let relative = Path::new(relative);
    let safe = relative
        .components()
        .all(|part| matches!(part, Component::Normal(_)));
    if !safe || relative.as_os_str().is_empty() {
        return Err("That path is not inside the project.".into());
    }
    Ok(resolve_root(root).join(relative))
}

/// Write through a temporary file, so a crash never leaves a half written one.
/// Size of everything in a folder, 0 if it does not exist.
pub fn folder_bytes(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else { return 0 };
    entries
        .flatten()
        .map(|entry| match entry.metadata() {
            Ok(meta) if meta.is_dir() => folder_bytes(&entry.path()),
            Ok(meta) => meta.len(),
            Err(_) => 0,
        })
        .sum()
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut name = std::ffi::OsString::from(".");
    name.push(path.file_name().unwrap_or_default());
    name.push(".quadra-tmp");
    let temp = path.with_file_name(name);

    fs::write(&temp, bytes)?;
    fs::rename(&temp, path).or_else(|_| {
        // Some programs hold a file open in a way that blocks replacing it
        let result = fs::write(path, bytes);
        let _ = fs::remove_file(&temp);
        result
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_paths_that_leave_the_project() {
        for bad in ["", "..", "../x", "a/../../x", "/x", "C:\\x", "C:x", "\\\\server\\share"] {
            assert!(inside("projects/demo", bad).is_err(), "{bad} was accepted");
        }
        assert!(inside("projects/demo", "week-1/main.py").is_ok());
    }
}
