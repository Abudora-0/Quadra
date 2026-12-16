//! Extensions: folders in <app>/extensions, each described by an extension.json.
//! They add snippets, project templates and run commands for other file types.
//! Nothing from an extension runs inside Quadra, and each is off until turned on.

use crate::paths;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const EXAMPLE: &str = include_str!("example_extension.json");
const MAX_BYTES: u64 = 1024 * 1024;

#[derive(Serialize, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Manifest {
    name: String,
    description: String,
    /// By file extension, such as "py"
    snippets: BTreeMap<String, Vec<Snippet>>,
    templates: Vec<Template>,
    runners: Vec<Runner>,
    /// Colours for more file types
    languages: Vec<Language>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Snippet {
    prefix: String,
    #[serde(default)]
    detail: String,
    /// ${name} marks a field, Tab moves to the next one
    body: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Template {
    name: String,
    files: BTreeMap<String, String>,
}

/// Each command is a program and its arguments. {file}, {stem} and {build} are filled in.
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Runner {
    pub name: String,
    pub extensions: Vec<String>,
    #[serde(default)]
    pub compile: Vec<String>,
    pub run: Vec<String>,
}

/// Which of Quadra's built-in syntax colourings a file type gets
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Language {
    name: String,
    extensions: Vec<String>,
    syntax: String,
}

#[derive(Serialize)]
pub struct Extension {
    id: String,
    enabled: bool,
    /// Why extension.json could not be read
    error: Option<String>,
    #[serde(flatten)]
    manifest: Manifest,
}

#[derive(Serialize)]
pub struct Extensions {
    folder: String,
    items: Vec<Extension>,
}

fn folder() -> PathBuf {
    paths::app_dir().join("extensions")
}

fn enabled_path() -> PathBuf {
    paths::app_dir().join("data").join("extensions.json")
}

fn enabled() -> BTreeSet<String> {
    fs::read(enabled_path()).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default()
}

fn manifest(path: &Path) -> Result<Manifest, String> {
    let size = fs::metadata(path).map_err(|_| "There is no extension.json in this folder.")?.len();
    if size > MAX_BYTES {
        return Err("extension.json is larger than 1 MB.".into());
    }
    let text = fs::read_to_string(path).map_err(|error| format!("Could not read extension.json: {error}"))?;
    // Notepad likes to add a byte order mark
    serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|error| format!("extension.json: {error}"))
}

fn load(dir: &Path, on: &BTreeSet<String>) -> Vec<Extension> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    let mut items: Vec<Extension> = entries
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .map(|entry| {
            let id = entry.file_name().to_string_lossy().into_owned();
            let (mut manifest, error) = match manifest(&entry.path().join("extension.json")) {
                Ok(manifest) => (manifest, None),
                Err(error) => (Manifest::default(), Some(error)),
            };
            if manifest.name.is_empty() {
                manifest.name = id.clone();
            }
            Extension { enabled: error.is_none() && on.contains(&id), id, error, manifest }
        })
        .collect();
    items.sort_by(|a, b| a.id.to_lowercase().cmp(&b.id.to_lowercase()));
    items
}

/// The runner an enabled extension offers for files with this extension.
pub fn runner_for(extension: &str) -> Option<Runner> {
    load(&folder(), &enabled())
        .into_iter()
        .filter(|item| item.enabled)
        .flat_map(|item| item.manifest.runners)
        .find(|runner| runner.extensions.iter().any(|each| each.eq_ignore_ascii_case(extension)))
}

#[tauri::command(async)]
pub fn list_extensions() -> Extensions {
    Extensions { folder: folder().to_string_lossy().into_owned(), items: load(&folder(), &enabled()) }
}

#[tauri::command(async)]
pub fn set_extension(id: String, on: bool) -> Result<(), String> {
    let mut list = enabled();
    if on {
        list.insert(id);
    } else {
        list.remove(&id);
    }
    let save = || {
        let path = enabled_path();
        fs::create_dir_all(path.parent().unwrap_or(&path))?;
        paths::write_atomic(&path, &serde_json::to_vec_pretty(&list)?)
    };
    save().map_err(|error: std::io::Error| format!("Could not save that: {error}"))
}

/// Creates the folder, with the example in it when asked.
#[tauri::command(async)]
pub fn open_extensions(example: bool) -> Result<(), String> {
    let failed = |error| format!("Could not open the extensions folder: {error}");
    let target = prepare(&folder(), example).map_err(failed)?;
    Command::new("explorer").arg(&target).spawn().map(drop).map_err(failed)
}

/// The folder to show, made if it is not there yet.
fn prepare(root: &Path, example: bool) -> std::io::Result<PathBuf> {
    let target = if example { root.join("example") } else { root.to_path_buf() };
    fs::create_dir_all(&target)?;
    let file = target.join("extension.json");
    // Never written over changes already made to it
    if example && !file.exists() {
        fs::write(file, EXAMPLE)?;
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_example_is_valid_and_mistakes_are_explained() {
        let example: Manifest = serde_json::from_str(EXAMPLE).unwrap();
        assert!(!example.snippets.is_empty() && !example.templates.is_empty() && !example.runners.is_empty());

        let dir = std::env::temp_dir().join(format!("quadra-extensions-{}", std::process::id()));
        for (name, text) in [("good", "\u{feff}{\"name\": \"Good\"}"), ("typo", "{\"snipets\": {}}"), ("empty", "")] {
            fs::create_dir_all(dir.join(name)).unwrap();
            fs::write(dir.join(name).join("extension.json"), text).unwrap();
        }
        let found = load(&dir, &BTreeSet::from(["good".to_string(), "typo".to_string()]));

        // Adding the example writes it once and keeps later changes
        let example = prepare(&dir, true).unwrap().join("extension.json");
        assert_eq!(fs::read_to_string(&example).unwrap(), EXAMPLE);
        fs::write(&example, "changed").unwrap();
        prepare(&dir, true).unwrap();
        assert_eq!(fs::read_to_string(&example).unwrap(), "changed");
        let _ = fs::remove_dir_all(&dir);

        let state: Vec<_> = found.iter().map(|item| (item.id.as_str(), item.enabled, item.error.is_some())).collect();
        assert_eq!(state, [("empty", false, true), ("good", true, false), ("typo", false, true)]);
    }
}
