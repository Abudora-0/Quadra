//! Finds compilers and runtimes already installed on this PC, so they can be
//! used without a download. Only reads: PATH, a few usual folders, `--version`.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::env;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const IDS: [&str; 6] = ["python", "gcc", "dotnet", "jdk", "node", "php"];

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Found {
    pub path: String,
    pub version: String,
}

/// Every tool that is present. `skip` holds Quadra's own folders.
pub fn find_all(skip: &[PathBuf]) -> BTreeMap<&'static str, Found> {
    thread::scope(|scope| {
        let searches: Vec<_> = IDS.map(|id| (id, scope.spawn(move || find(id, skip)))).into();
        searches
            .into_iter()
            .filter_map(|(id, search)| Some((id, search.join().ok()??)))
            .collect()
    })
}

pub fn find(id: &str, skip: &[PathBuf]) -> Option<Found> {
    let (exe, args): (&str, &[&str]) = match id {
        "python" => ("python.exe", &["--version"]),
        "gcc" => ("gcc.exe", &["-dumpfullversion", "-dumpversion"]),
        "dotnet" => ("dotnet.exe", &["--list-sdks"]),
        "jdk" => ("javac.exe", &["-version"]),
        "node" => ("node.exe", &["--version"]),
        "php" => ("php.exe", &["-v"]),
        _ => return None,
    };
    let on_path: Vec<PathBuf> = env::var_os("PATH")
        .map(|path| env::split_paths(&path).collect())
        .unwrap_or_default();

    let mut folders: Vec<PathBuf> = on_path.into_iter().chain(usual_folders(id)).collect();
    // MSYS2 ships a Python beside gcc for its own tools. A normal install is the better pick.
    folders.sort_by_key(|folder| id == "python" && folder.join("gcc.exe").is_file());

    folders
        .into_iter()
        .filter(|folder| !is_store_alias(folder) && !skip.iter().any(|own| is_inside(folder, own)))
        .map(|folder| folder.join(exe))
        .filter(|path| path.is_file())
        .find_map(|path| {
            let version = version_in(&run(&path, args)?, id)?;
            Some(Found { path: path.to_string_lossy().into_owned(), version })
        })
}

/// The Microsoft Store puts fake python.exe files on PATH that only open the Store.
fn is_store_alias(folder: &Path) -> bool {
    folder.to_string_lossy().to_lowercase().contains(r"\windowsapps")
}

fn is_inside(folder: &Path, parent: &Path) -> bool {
    let lower = |path: &Path| PathBuf::from(path.to_string_lossy().to_lowercase());
    lower(folder).starts_with(lower(parent))
}

/// Folders inside `parent` whose name starts with `prefix`, newest names first.
fn matching(parent: PathBuf, prefix: &str) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = std::fs::read_dir(parent)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_name().to_string_lossy().to_lowercase().starts_with(prefix))
        .map(|entry| entry.path())
        .collect();
    found.sort();
    found.reverse();
    found
}

/// Installers that do not add themselves to PATH.
fn usual_folders(id: &str) -> Vec<PathBuf> {
    let var = |name: &str| env::var_os(name).map(PathBuf::from).unwrap_or_default();
    let programs = var("ProgramFiles");
    let drive = PathBuf::from(format!(r"{}\", env::var("SystemDrive").unwrap_or("C:".into())));
    match id {
        "python" => {
            let mut folders = matching(var("LOCALAPPDATA").join(r"Programs\Python"), "python3");
            folders.extend(matching(programs, "python3"));
            folders.extend(matching(drive, "python3"));
            folders
        }
        "jdk" => {
            let mut homes = vec![var("JAVA_HOME")];
            homes.extend(matching(programs.join("Java"), "jdk"));
            homes.extend(matching(programs.join("Eclipse Adoptium"), "jdk"));
            homes.extend(matching(programs.join("Microsoft"), "jdk"));
            homes.into_iter().map(|home| home.join("bin")).collect()
        }
        "gcc" => [r"msys64\ucrt64\bin", r"msys64\mingw64\bin", r"MinGW\bin", r"mingw64\bin"]
            .map(|folder| drive.join(folder))
            .into(),
        "node" => vec![programs.join("nodejs")],
        "dotnet" => vec![programs.join("dotnet")],
        "php" => vec![drive.join("php"), drive.join(r"xampp\php")],
        _ => Vec::new(),
    }
}

/// Run a version command, giving up if the program hangs.
fn run(exe: &Path, args: &[&str]) -> Option<String> {
    let mut child = Command::new(exe)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .ok()?;
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        if let Some(status) = child.try_wait().ok()? {
            if !status.success() {
                return None;
            }
            break;
        }
        if Instant::now() > deadline {
            let _ = child.kill();
            return None;
        }
        thread::sleep(Duration::from_millis(15));
    }
    let mut text = String::new();
    child.stdout.take()?.read_to_string(&mut text).ok()?;
    // javac 8 and older print their version to stderr
    child.stderr.take()?.read_to_string(&mut text).ok()?;
    Some(text)
}

/// The first thing that looks like 1.2 or 1.2.3 in a version message.
fn version_in(output: &str, id: &str) -> Option<String> {
    // dotnet lists every SDK, oldest first
    let line = if id == "dotnet" { output.lines().last()? } else { output };
    let version = line
        .split_whitespace()
        .map(|word| word.trim_start_matches('v'))
        .find(|word| word.starts_with(|c: char| c.is_ascii_digit()) && word.contains('.'))?
        .trim_end_matches(|c: char| !c.is_ascii_digit());
    // Python 2 cannot run today's programs, and running a lone .cs file needs .NET 10
    let major: u32 = version.split('.').next()?.parse().ok()?;
    if (id == "python" && major != 3) || (id == "dotnet" && major < 10) {
        return None;
    }
    Some(version.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_versions() {
        let read = |text, id| version_in(text, id);
        assert_eq!(read("Python 3.12.1\n", "python").as_deref(), Some("3.12.1"));
        assert_eq!(read("Python 2.7.18\n", "python"), None);
        assert_eq!(read("v24.15.0\n", "node").as_deref(), Some("24.15.0"));
        assert_eq!(read("PHP 8.3.1 (cli) (built: Dec 19 2023)", "php").as_deref(), Some("8.3.1"));
        assert_eq!(read("javac 21.0.2\n", "jdk").as_deref(), Some("21.0.2"));
        let sdks = "8.0.100 [C:\\dotnet\\sdk]\n10.0.404 [C:\\dotnet\\sdk]\n";
        assert_eq!(read(sdks, "dotnet").as_deref(), Some("10.0.404"));
        assert_eq!(read("", "dotnet"), None);
        assert_eq!(read("8.0.100 [C:\\dotnet\\sdk]\n", "dotnet"), None);
    }
}
