//! Downloads a pack from its publisher, checks it, and unpacks it into packs/<name>/.
//! Only Python for now, the full pack manager is the next milestone.

use crate::paths;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use ureq::tls::{RootCerts, TlsConfig};

pub struct Pack {
    pub id: &'static str,
    version: &'static str,
    url: &'static str,
    /// Published by python.org in https://www.python.org/ftp/python/index-windows.json
    sha256: &'static str,
    bytes: u64,
    pub exe: &'static str,
}

pub const PYTHON: Pack = Pack {
    id: "python",
    version: "3.14.11",
    url: "https://www.python.org/ftp/python/3.14.11/python-3.14.11-amd64.zip",
    sha256: "3cc72b5a42e613a1927f9fcf8c595760164fb488ec86db37bda4d6c6f0e75d6e",
    bytes: 33_331_552,
    exe: "python.exe",
};

#[derive(Serialize)]
pub struct PackStatus {
    installed: bool,
    version: &'static str,
    download_bytes: u64,
    disk_bytes: u64,
}

#[derive(Serialize, Clone)]
pub struct Progress {
    stage: &'static str,
    done: u64,
    total: u64,
}

static BUSY: AtomicBool = AtomicBool::new(false);
static CANCEL: AtomicBool = AtomicBool::new(false);

fn packs_dir() -> PathBuf {
    paths::app_dir().join("packs")
}

pub fn exe_path(pack: &Pack) -> PathBuf {
    packs_dir().join(pack.id).join(pack.exe)
}

#[tauri::command(async)]
pub fn python_status() -> PackStatus {
    status(&PYTHON)
}

fn status(pack: &Pack) -> PackStatus {
    let installed = exe_path(pack).is_file();
    PackStatus {
        installed,
        version: pack.version,
        download_bytes: pack.bytes,
        disk_bytes: if installed { folder_bytes(&packs_dir().join(pack.id)) } else { 0 },
    }
}

fn folder_bytes(dir: &Path) -> u64 {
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

#[tauri::command]
pub async fn install_python(progress: Channel<Progress>) -> Result<(), String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("An install is already running.".into());
    }
    CANCEL.store(false, Ordering::SeqCst);
    let result = tauri::async_runtime::spawn_blocking(move || install(&PYTHON, &progress)).await;
    BUSY.store(false, Ordering::SeqCst);
    result.map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn cancel_install() {
    CANCEL.store(true, Ordering::SeqCst);
}

fn install(pack: &Pack, progress: &Channel<Progress>) -> Result<(), String> {
    let report = |stage, done, total| {
        let _ = progress.send(Progress { stage, done, total });
    };
    let disk = |error: io::Error| format!("Could not write to the app folder: {error}");

    let downloads = packs_dir().join(".downloads");
    fs::create_dir_all(&downloads).map_err(disk)?;
    let archive = downloads.join(format!("{}-{}.zip", pack.id, pack.version));
    download(pack, &archive, &|done| report("download", done, pack.bytes))?;

    report("verify", pack.bytes, pack.bytes);
    if sha256_of(&archive).map_err(disk)? != pack.sha256 {
        let _ = fs::remove_file(&archive);
        return Err("The download does not match the publisher's checksum, so it was deleted. Please try again.".into());
    }

    // Unpack beside the final folder, so a half finished install is never used
    report("unpack", pack.bytes, pack.bytes);
    let target = packs_dir().join(pack.id);
    let staging = packs_dir().join(format!("{}.partial", pack.id));
    let _ = fs::remove_dir_all(&staging);
    let file = File::open(&archive).map_err(disk)?;
    zip::ZipArchive::new(file)
        .and_then(|mut zip| zip.extract(&staging))
        .map_err(|error| format!("Could not unpack the download: {error}"))?;
    if !staging.join(pack.exe).is_file() {
        return Err(format!("The download did not contain {}.", pack.exe));
    }
    let _ = fs::remove_dir_all(&target);
    fs::rename(&staging, &target).map_err(disk)?;
    let _ = fs::remove_dir_all(&downloads);

    write_manifest(pack, folder_bytes(&target)).map_err(disk)
}

fn write_manifest(pack: &Pack, disk_bytes: u64) -> io::Result<()> {
    let path = packs_dir().join("manifest.json");
    let mut manifest: serde_json::Map<String, serde_json::Value> = fs::read(&path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    manifest.insert(
        pack.id.to_string(),
        serde_json::json!({ "version": pack.version, "bytes": disk_bytes }),
    );
    paths::write_atomic(&path, &serde_json::to_vec_pretty(&manifest)?)
}

/// Download with resume: a dropped connection continues where it stopped.
fn download(pack: &Pack, target: &Path, report: &dyn Fn(u64)) -> Result<(), String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(30)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        // A stalled connection is dropped and resumed, and Cancel stays responsive
        .timeout_recv_body(Some(Duration::from_secs(30)))
        // Trust the same certificates as Windows does
        .tls_config(TlsConfig::builder().root_certs(RootCerts::PlatformVerifier).build())
        .build()
        .into();

    let mut failures = 0;
    loop {
        let have = fs::metadata(target).map(|meta| meta.len()).unwrap_or(0);
        if have >= pack.bytes {
            return Ok(());
        }
        let error = match fetch(&agent, pack.url, target, have, report) {
            Ok(()) => continue,
            Err(error) => error,
        };
        if CANCEL.load(Ordering::SeqCst) {
            return Err("Install cancelled.".into());
        }
        // Only count attempts that made no progress
        let now = fs::metadata(target).map(|meta| meta.len()).unwrap_or(0);
        failures = if now > have { 0 } else { failures + 1 };
        if failures >= 3 {
            return Err(format!("Download failed. Check your internet connection and try again. ({error})"));
        }
        std::thread::sleep(Duration::from_secs(2));
    }
}

fn fetch(
    agent: &ureq::Agent,
    url: &str,
    target: &Path,
    have: u64,
    report: &dyn Fn(u64),
) -> Result<(), Box<dyn std::error::Error>> {
    let mut request = agent.get(url);
    if have > 0 {
        request = request.header("Range", format!("bytes={have}-"));
    }
    let mut response = request.call()?;
    // A server that ignores Range sends the whole file again
    let resumed = response.status().as_u16() == 206;
    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .append(resumed)
        .truncate(!resumed)
        .open(target)?;

    let mut done = if resumed { have } else { 0 };
    let mut reader = response.body_mut().with_config().limit(u64::MAX).reader();
    let mut buffer = vec![0; 64 * 1024];
    let mut last_report = Instant::now();
    loop {
        if CANCEL.load(Ordering::SeqCst) {
            return Err("cancelled".into());
        }
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        file.write_all(&buffer[..count])?;
        done += count as u64;
        if last_report.elapsed() > Duration::from_millis(150) {
            report(done);
            last_report = Instant::now();
        }
    }
    report(done);
    if done == 0 {
        return Err("the server sent an empty file".into());
    }
    Ok(())
}

fn sha256_of(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 64 * 1024];
    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checksum_is_lowercase_hex() {
        let file = std::env::temp_dir().join("quadra-checksum-test");
        fs::write(&file, "abc").unwrap();
        assert_eq!(
            sha256_of(&file).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        fs::remove_file(file).unwrap();
    }
}
