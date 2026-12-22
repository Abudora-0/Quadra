//! Project files. They are plain files in a folder the user can open anywhere.

use crate::paths::{self, inside, resolve_root};
use crate::preview::percent_decode;
use serde::Serialize;
use std::fs;
use std::path::Path;

pub(crate) const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_ENTRIES: usize = 2000;
const MAX_DEPTH: usize = 6;
pub(crate) const SKIPPED: [&str; 4] = ["node_modules", "__pycache__", "target", "venv"];

const STARTER: &str = "# Your first program. Press F5 to run it.\n\
name = input(\"What is your name? \")\n\
print(f\"Hello, {name}!\")\n";

#[derive(Serialize)]
pub struct Node {
    name: String,
    /// Relative to the project, with forward slashes
    path: String,
    dir: bool,
    children: Vec<Node>,
}

#[derive(Serialize)]
pub struct FileText {
    text: String,
    bom: bool,
    crlf: bool,
}

/// Windows' own words end in "(os error 5)", which helps nobody.
fn message(error: std::io::Error) -> String {
    use std::io::ErrorKind::*;
    let known = match (error.kind(), error.raw_os_error()) {
        (_, Some(32 | 33)) => "Another program is using this file. Close it there and try again.",
        (_, Some(123 | 206)) => "Windows does not allow that name.",
        (NotFound, _) => "It is no longer there. It may have been moved or deleted.",
        (PermissionDenied, _) => "Windows did not allow it. The file may be read-only or open in another program.",
        (StorageFull, _) => "The disk is full.",
        _ => {
            let text = error.to_string();
            return text.split(" (os error").next().unwrap_or(&text).to_string();
        }
    };
    known.into()
}

/// Create the folder, with a starter program if it is new.
#[tauri::command(async)]
pub fn ensure_project(root: String) -> Result<(), String> {
    let dir = resolve_root(&root);
    if dir.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(&dir).map_err(message)?;
    fs::write(dir.join("main.py"), STARTER).map_err(message)
}

/// Turn a folder chosen by the user into the form that gets saved.
#[tauri::command]
pub fn portable_path(path: String) -> String {
    match Path::new(&path).strip_prefix(paths::app_dir()) {
        Ok(relative) if !relative.as_os_str().is_empty() => relative.to_string_lossy().into_owned(),
        _ => path,
    }
}

#[tauri::command(async)]
pub fn list_tree(root: String) -> Result<Vec<Node>, String> {
    let dir = resolve_root(&root);
    if !dir.is_dir() {
        return Err("The project folder no longer exists.".into());
    }
    let mut budget = MAX_ENTRIES;
    Ok(read_folder(&dir, "", 0, &mut budget))
}

fn read_folder(dir: &Path, prefix: &str, depth: usize, budget: &mut usize) -> Vec<Node> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut nodes = Vec::new();
    for entry in entries.flatten() {
        if *budget == 0 {
            break;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let is_dir = entry.file_type().is_ok_and(|kind| kind.is_dir());
        if name.starts_with('.') || (is_dir && SKIPPED.contains(&name.as_str())) {
            continue;
        }
        *budget -= 1;
        let path = format!("{prefix}{name}");
        let children = if is_dir && depth < MAX_DEPTH {
            read_folder(&entry.path(), &format!("{path}/"), depth + 1, budget)
        } else {
            Vec::new()
        };
        nodes.push(Node { name, path, dir: is_dir, children });
    }
    // Folders first, then by name without caring about capitals
    nodes.sort_by_key(|node| (!node.dir, node.name.to_lowercase()));
    nodes
}

#[tauri::command(async)]
pub fn read_file(root: String, path: String) -> Result<FileText, String> {
    let file = inside(&root, &path)?;
    if fs::metadata(&file).map_err(message)?.len() > MAX_FILE_BYTES {
        return Err("This file is larger than 2 MB.".into());
    }
    let bytes = fs::read(&file).map_err(message)?;
    decode(bytes)
}

fn decode(bytes: Vec<u8>) -> Result<FileText, String> {
    let not_text = || "This is not a UTF-8 text file.".to_string();
    if bytes.contains(&0) {
        return Err(not_text());
    }
    let mut text = String::from_utf8(bytes).map_err(|_| not_text())?;
    let bom = text.starts_with('\u{feff}');
    if bom {
        text.remove(0);
    }
    // The editor works with \n, the original line ending is put back on save
    let crlf = text.contains("\r\n");
    if crlf {
        text = text.replace("\r\n", "\n");
    }
    Ok(FileText { text, bom, crlf })
}

fn encode(text: &str, bom: bool, crlf: bool) -> Vec<u8> {
    let mut out = if crlf { text.replace('\n', "\r\n") } else { text.to_string() };
    if bom {
        out.insert(0, '\u{feff}');
    }
    out.into_bytes()
}

#[tauri::command(async)]
pub fn write_file(root: String, path: String, text: String, bom: bool, crlf: bool) -> Result<(), String> {
    let file = inside(&root, &path)?;
    paths::write_atomic(&file, &encode(&text, bom, crlf)).map_err(message)
}

/// Write an exported picture where the user chose in the save dialog.
#[tauri::command(async)]
pub fn save_export(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Nothing to save.".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|value| value.to_str().ok())
        .and_then(percent_decode)
        .map(std::path::PathBuf::from)
        .ok_or("No place to save it.")?;
    let known = path
        .extension()
        .is_some_and(|ext| ["png", "svg", "pdf"].iter().any(|kind| ext.eq_ignore_ascii_case(kind)));
    if !known {
        return Err("Quadra exports PNG, SVG or PDF files.".into());
    }
    paths::write_atomic(&path, bytes).map_err(message)
}

#[tauri::command(async)]
pub fn create_entry(root: String, path: String, dir: bool) -> Result<(), String> {
    let target = inside(&root, &path)?;
    if target.exists() {
        return Err("Something with that name already exists.".into());
    }
    if dir {
        return fs::create_dir_all(target).map_err(message);
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(message)?;
    }
    fs::File::create_new(target).map(drop).map_err(message)
}

#[tauri::command(async)]
pub fn rename_entry(root: String, from: String, to: String) -> Result<(), String> {
    let source = inside(&root, &from)?;
    let target = inside(&root, &to)?;
    // Changing only the capitals of a name is allowed
    if target.exists() && from.to_lowercase() != to.to_lowercase() {
        return Err("Something with that name already exists.".into());
    }
    fs::rename(source, target).map_err(message)
}

/// Goes to the Recycle Bin, so a wrong click can be undone.
#[tauri::command(async)]
pub fn delete_entry(root: String, path: String) -> Result<(), String> {
    let target = inside(&root, &path)?;
    trash::delete(target).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saving_keeps_line_endings_and_bom() {
        let original = "\u{feff}a = 1\r\nb = 2\r\n".as_bytes().to_vec();
        let file = decode(original.clone()).unwrap();
        assert_eq!(file.text, "a = 1\nb = 2\n");
        assert_eq!(encode(&file.text, file.bom, file.crlf), original);
    }

    #[test]
    fn errors_read_like_sentences() {
        for code in [2, 5, 32, 123, 1117] {
            let text = message(std::io::Error::from_raw_os_error(code));
            assert!(text.ends_with('.') && !text.contains("os error"), "{text}");
        }
    }

    #[test]
    fn binary_files_are_refused() {
        assert!(decode(vec![0x50, 0x4b, 0x00, 0x01]).is_err());
        assert!(decode(vec![0xff, 0xfe, 0x41]).is_err());
    }
}
