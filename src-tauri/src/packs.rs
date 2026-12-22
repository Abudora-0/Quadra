//! The pack manager: what can be installed, what is, and where it lives.

use crate::catalog::{Pack, PACKS};
use crate::detect::{self, Found};
use crate::download::{self, Progress, CANCEL};
use crate::mariadb::MariaDb;
use crate::mongo::{self, MongoDb};
use crate::paths::{self, folder_bytes};
use crate::runner::Runner;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use tauri::ipc::Channel;
use tauri::State;

fn pack(id: &str) -> Result<&'static Pack, String> {
    PACKS.iter().find(|pack| pack.id == id).ok_or_else(|| "That pack is not available yet.".into())
}

// Settings, kept in data/packs.json

#[derive(Serialize, Deserialize)]
#[serde(default)]
struct Config {
    /// None means <app>/packs. Relative when inside the app folder, so a USB
    /// drive can change its letter.
    dir: Option<String>,
    use_existing: bool,
    portable: bool,
    /// Installs from this PC that the user chose to use
    external: BTreeMap<String, Found>,
}

impl Default for Config {
    fn default() -> Self {
        Config { dir: None, use_existing: true, portable: false, external: BTreeMap::new() }
    }
}

impl Config {
    fn load() -> Config {
        fs::read(config_path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn save(&self) -> Result<(), String> {
        let path = config_path();
        let write = || {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)?;
            }
            paths::write_atomic(&path, &serde_json::to_vec_pretty(self)?)
        };
        write().map_err(|error: io::Error| format!("Could not save the pack settings: {error}"))
    }

    /// Read, change and save as one step. A copy read before a long download
    /// would overwrite whatever was chosen while it ran.
    fn change(edit: impl FnOnce(&mut Config)) -> Result<(), String> {
        static TURN: Mutex<()> = Mutex::new(());
        let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
        let mut config = Config::load();
        edit(&mut config);
        config.save()
    }

    fn dir(&self) -> PathBuf {
        self.dir.as_deref().map(paths::resolve_root).unwrap_or_else(default_dir)
    }

    /// Portable mode ignores this PC's installs, they would not travel with the drive.
    fn detects(&self) -> bool {
        self.use_existing && !self.portable
    }

    fn external(&self, id: &str) -> Option<&Found> {
        let found = self.external.get(id).filter(|_| self.detects())?;
        Path::new(&found.path).is_file().then_some(found)
    }
}

fn config_path() -> PathBuf {
    paths::app_dir().join("data").join("packs.json")
}

fn default_dir() -> PathBuf {
    paths::app_dir().join("packs")
}

/// The program a pack provides, from this PC or from Quadra's own folder.
pub struct Tool {
    pub exe: PathBuf,
    /// Our own pack, which is kept apart from the rest of the PC
    pub own: bool,
}

pub fn tool(id: &str) -> Option<Tool> {
    let config = Config::load();
    if let Some(found) = config.external(id) {
        return Some(Tool { exe: found.path.clone().into(), own: false });
    }
    let pack = pack(id).ok()?;
    let exe = config.dir().join(pack.id).join(pack.exe);
    exe.is_file().then_some(Tool { exe, own: true })
}

// Only one install, removal or move at a time

static BUSY: AtomicBool = AtomicBool::new(false);
static CHANGING: AtomicBool = AtomicBool::new(false);

/// True while installed files are being removed or moved.
pub fn changing() -> bool {
    CHANGING.load(Ordering::SeqCst)
}

struct Busy;

impl Busy {
    fn start() -> Result<Busy, String> {
        if BUSY.swap(true, Ordering::SeqCst) {
            return Err("Wait for the current pack task to finish.".into());
        }
        Ok(Busy)
    }

    /// For tasks that pull files out from under a running program.
    fn changing_files(runner: &Runner) -> Result<Busy, String> {
        let busy = Busy::start()?;
        // Set before the check, so a program cannot start in between
        CHANGING.store(true, Ordering::SeqCst);
        if runner.child_pid().is_some() {
            return Err("Stop the running program first.".into());
        }
        Ok(busy)
    }
}

impl Drop for Busy {
    fn drop(&mut self) {
        CHANGING.store(false, Ordering::SeqCst);
        BUSY.store(false, Ordering::SeqCst);
    }
}

// What the Packs screen shows

#[derive(Serialize)]
pub struct PackStatus {
    id: &'static str,
    version: &'static str,
    download_bytes: u64,
    disk_bytes: u64,
    installed: bool,
    /// Set when an install from this PC is in use instead
    external: Option<Found>,
    /// Why this pack would not work on this PC
    warning: Option<&'static str>,
}

#[derive(Serialize)]
pub struct Overview {
    dir: String,
    custom_dir: bool,
    use_existing: bool,
    portable: bool,
    app_bytes: u64,
    packs_bytes: u64,
    packs: Vec<PackStatus>,
}

#[tauri::command(async)]
pub fn pack_overview() -> Overview {
    let config = Config::load();
    let dir = config.dir();
    let packs: Vec<PackStatus> = PACKS
        .iter()
        .map(|pack| {
            let folder = dir.join(pack.id);
            let installed = folder.join(pack.exe).is_file();
            PackStatus {
                id: pack.id,
                version: pack.version,
                download_bytes: pack.download_bytes(),
                disk_bytes: if installed { folder_bytes(&folder) } else { 0 },
                installed,
                external: config.external(pack.id).cloned(),
                warning: (pack.id == "mongodb" && mongo::missing_avx())
                    .then_some("This PC's processor has no AVX, so MongoDB will not start on it."),
            }
        })
        .collect();
    let exe_bytes = std::env::current_exe()
        .and_then(fs::metadata)
        .map(|meta| meta.len())
        .unwrap_or(0);

    Overview {
        dir: dir.to_string_lossy().into_owned(),
        custom_dir: config.dir.is_some(),
        use_existing: config.use_existing,
        portable: config.portable,
        app_bytes: exe_bytes + folder_bytes(&paths::app_dir().join("data")),
        // A paused download takes up space too
        packs_bytes: packs.iter().map(|pack| pack.disk_bytes).sum::<u64>()
            + folder_bytes(&dir.join(".downloads")),
        packs,
    }
}

fn own_folders(config: &Config) -> [PathBuf; 2] {
    [paths::app_dir(), config.dir()]
}

#[tauri::command(async)]
pub fn detect_installs() -> BTreeMap<&'static str, Found> {
    let config = Config::load();
    if !config.detects() {
        return BTreeMap::new();
    }
    detect::find_all(&own_folders(&config))
}

#[tauri::command(async)]
pub fn use_existing_install(id: String) -> Result<(), String> {
    let pack = pack(&id)?;
    // Searched again here, so the interface never decides which file gets run
    let found = detect::find(pack.id, &own_folders(&Config::load()))
        .ok_or("That install is no longer on this PC.")?;
    Config::change(|config| {
        config.external.insert(id, found);
    })
}

#[tauri::command]
pub fn forget_existing_install(id: String) -> Result<(), String> {
    Config::change(|config| {
        config.external.remove(&id);
    })
}

#[tauri::command]
pub async fn install_pack(id: String, progress: Channel<Progress>) -> Result<(), String> {
    let pack = pack(&id)?;
    let busy = Busy::start()?;
    CANCEL.store(false, Ordering::SeqCst);
    let task = tauri::async_runtime::spawn_blocking(move || {
        let _busy = busy;
        let dir = Config::load().dir();
        let bytes = download::install(pack, &dir, &progress)?;
        record(&dir, pack, Some(bytes))?;
        // Installing the pack means the user wants it over another install
        Config::change(|config| {
            config.external.remove(pack.id);
        })
    });
    task.await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn cancel_install() {
    CANCEL.store(true, Ordering::SeqCst);
}

/// Keep <packs>/manifest.json in step. None removes the entry.
fn record(dir: &Path, pack: &Pack, disk_bytes: Option<u64>) -> Result<(), String> {
    let path = dir.join("manifest.json");
    let mut manifest: serde_json::Map<String, serde_json::Value> = fs::read(&path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    match disk_bytes {
        Some(bytes) => manifest.insert(
            pack.id.to_string(),
            serde_json::json!({ "version": pack.version, "bytes": bytes }),
        ),
        None => manifest.remove(pack.id),
    };
    serde_json::to_vec_pretty(&manifest)
        .map_err(io::Error::from)
        .and_then(|bytes| paths::write_atomic(&path, &bytes))
        .map_err(|error| format!("Could not write to the pack folder: {error}"))
}

#[tauri::command(async)]
pub fn remove_pack(
    runner: State<'_, Runner>,
    maria: State<'_, MariaDb>,
    mongo: State<'_, MongoDb>,
    id: String,
) -> Result<(), String> {
    let pack = pack(&id)?;
    let _busy = Busy::changing_files(&runner)?;
    match pack.id {
        "mariadb" => maria.stop(),
        "mongodb" => mongo.stop(),
        _ => {}
    }
    let dir = Config::load().dir();
    let folder = dir.join(pack.id);
    let doomed = dir.join(format!("{}.removing", pack.id));
    let _ = fs::remove_dir_all(&doomed);
    // Renaming fails if a file is in use, so a pack is never left half removed
    fs::rename(&folder, &doomed)
        .map_err(|error| format!("Some of its files are in use. Close them and try again. ({error})"))?;
    fs::remove_dir_all(&doomed).map_err(|error| format!("Could not delete every file: {error}"))?;
    record(&dir, pack, None)
}

#[tauri::command(async)]
pub fn set_pack_options(use_existing: bool, portable: bool) -> Result<(), String> {
    if portable && !Config::load().dir().starts_with(paths::app_dir()) {
        return Err("Move the packs back inside the Quadra folder first.".into());
    }
    Config::change(|config| {
        config.use_existing = use_existing;
        config.portable = portable;
    })
}

/// Remove deletes pack folders, so packs never share a folder with other files.
fn destination(chosen: &Path) -> PathBuf {
    const OWN_NAME: &str = "Quadra packs";
    let empty = fs::read_dir(chosen).map(|mut entries| entries.next().is_none()).unwrap_or(true);
    if empty || chosen.file_name().is_some_and(|name| name == OWN_NAME) {
        chosen.to_path_buf()
    } else {
        chosen.join(OWN_NAME)
    }
}

fn copy_folder(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Copy everything first and switch over, so a failure leaves the old folder working.
fn move_packs(from: &Path, to: &Path, switch: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
    let installed: Vec<&Pack> = PACKS.iter().filter(|pack| from.join(pack.id).is_dir()).collect();
    let copy = || -> io::Result<()> {
        fs::create_dir_all(to)?;
        for pack in &installed {
            let target = to.join(pack.id);
            if target.exists() {
                fs::remove_dir_all(&target)?;
            }
            copy_folder(&from.join(pack.id), &target)?;
        }
        if from.join("manifest.json").is_file() {
            fs::copy(from.join("manifest.json"), to.join("manifest.json"))?;
        }
        Ok(())
    };
    let done = copy()
        .map_err(|error| format!("Could not move the packs: {error}"))
        .and_then(|()| switch());

    // Delete whichever copy is now unused
    let unused = if done.is_ok() { from } else { to };
    for pack in &installed {
        let _ = fs::remove_dir_all(unused.join(pack.id));
    }
    let _ = fs::remove_file(unused.join("manifest.json"));
    let _ = fs::remove_dir_all(unused.join(".downloads"));
    // Only succeeds when nothing is left in it
    let _ = fs::remove_dir(unused);
    done
}

/// None moves the packs back into the app folder.
#[tauri::command(async)]
pub fn set_packs_dir(
    runner: State<'_, Runner>,
    maria: State<'_, MariaDb>,
    mongo: State<'_, MongoDb>,
    path: Option<String>,
) -> Result<(), String> {
    let _busy = Busy::changing_files(&runner)?;
    // Their program files are about to move
    maria.stop();
    mongo.stop();
    let config = Config::load();
    let from = config.dir();
    let to = match path.map(PathBuf::from) {
        Some(chosen) if chosen != default_dir() && chosen != from => destination(&chosen),
        Some(chosen) => chosen,
        None => default_dir(),
    };
    if to == from {
        return Ok(());
    }
    if to.starts_with(&from) || from.starts_with(&to) {
        return Err("Pick a folder outside the current pack folder.".into());
    }
    if config.portable && !to.starts_with(paths::app_dir()) {
        return Err("Portable mode keeps the packs inside the Quadra folder.".into());
    }

    move_packs(&from, &to, || {
        Config::change(|config| {
            config.dir = (to != default_dir()).then(|| {
                let relative = to.strip_prefix(paths::app_dir()).unwrap_or(&to);
                relative.to_string_lossy().into_owned()
            });
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("quadra-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn packs_never_share_a_folder_with_other_files() {
        let dir = scratch("destination");
        assert_eq!(destination(&dir), dir);
        fs::write(dir.join("notes.txt"), "mine").unwrap();
        assert_eq!(destination(&dir), dir.join("Quadra packs"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn moving_keeps_the_old_folder_until_the_switch_succeeds() {
        let dir = scratch("move");
        let (from, to) = (dir.join("from"), dir.join("to"));
        fs::create_dir_all(from.join("python/Lib")).unwrap();
        fs::write(from.join("python/Lib/os.py"), "x").unwrap();
        fs::write(from.join("mine.txt"), "keep").unwrap();

        assert!(move_packs(&from, &to, || Err("nope".into())).is_err());
        assert!(from.join("python/Lib/os.py").is_file());
        assert!(!to.join("python").exists());

        move_packs(&from, &to, || Ok(())).unwrap();
        assert!(to.join("python/Lib/os.py").is_file());
        assert!(!from.join("python").exists());
        assert!(from.join("mine.txt").is_file());
        fs::remove_dir_all(dir).unwrap();
    }
}
