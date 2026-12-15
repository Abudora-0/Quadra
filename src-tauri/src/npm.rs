//! Packages for the user's own Node projects. A run can start with "npm install"
//! when package.json asks for something that is not there yet.

use crate::languages::{prepend_path, Step};
use crate::packs;
use crate::paths::{self, inside};
use std::fs;
use std::path::Path;
use std::process::Command;

/// Names listed beside the script that no node_modules above it provides.
fn missing(script: &Path) -> Vec<String> {
    let Some(folder) = script.parent() else { return Vec::new() };
    let manifest: serde_json::Value = fs::read_to_string(folder.join("package.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    ["dependencies", "devDependencies"]
        .iter()
        .filter_map(|key| manifest.get(key)?.as_object())
        .flat_map(|listed| listed.keys())
        // Node looks in every folder above, so a package found there is not missing
        .filter(|name| !folder.ancestors().any(|above| above.join("node_modules").join(name).is_dir()))
        .cloned()
        .collect()
}

#[tauri::command(async)]
pub fn missing_packages(root: String, path: String) -> Result<Vec<String>, String> {
    Ok(missing(&inside(&root, &path)?))
}

/// The step that installs what package.json lists, run with the npm that came with Node.
pub fn install_step(script: &Path) -> Result<Step, String> {
    let node = packs::tool("node").ok_or("Node is not installed.")?;
    let bin = node.exe.parent().ok_or("Node has no folder.")?;
    let npm = bin.join("node_modules").join("npm").join("bin").join("npm-cli.js");
    if !npm.is_file() {
        return Err("This Node install has no npm, so packages cannot be installed.".into());
    }

    let mut command = Command::new(&node.exe);
    command
        .arg(npm)
        .args(["install", "--no-audit", "--no-fund"])
        .current_dir(script.parent().ok_or("The file has no folder.")?)
        // Keep downloads inside the Quadra folder, not in AppData
        .env("npm_config_cache", paths::app_dir().join("data").join("npm-cache"))
        .env("npm_config_update_notifier", "false");
    // Some packages run "node" while installing
    prepend_path(&mut command, bin);
    Ok(Step { command, quiet: false })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packages_are_missing_until_a_folder_above_has_them() {
        let root = std::env::temp_dir().join("quadra-npm-test");
        let project = root.join("app");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("node_modules").join("found")).unwrap();
        fs::create_dir_all(&project).unwrap();
        let script = project.join("server.js");
        assert!(missing(&script).is_empty(), "no package.json");

        let manifest = r#"{ "dependencies": { "found": "1", "gone": "1" }, "devDependencies": { "@scope/gone": "1" } }"#;
        fs::write(project.join("package.json"), manifest).unwrap();
        assert_eq!(missing(&script), ["gone", "@scope/gone"]);
        fs::remove_dir_all(&root).unwrap();
    }
}
