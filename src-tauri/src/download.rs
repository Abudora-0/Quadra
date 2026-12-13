//! Downloads a pack from its publisher, checks it, and unpacks it into <packs>/<id>/.

use crate::packs::Pack;
use crate::paths;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use ureq::tls::{RootCerts, TlsConfig};

pub static CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
pub struct Progress {
    stage: &'static str,
    done: u64,
    total: u64,
}

/// Returns the size of the installed pack on disk.
pub fn install(pack: &Pack, packs_dir: &Path, progress: &Channel<Progress>) -> Result<u64, String> {
    let report = |stage, done, total| {
        let _ = progress.send(Progress { stage, done, total });
    };
    let disk = |error: io::Error| format!("Could not write to the pack folder: {error}");

    let downloads = packs_dir.join(".downloads");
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
    let target = packs_dir.join(pack.id);
    let staging = packs_dir.join(format!("{}.partial", pack.id));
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

    Ok(paths::folder_bytes(&target))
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
        // Shown at once, so a resumed download does not look like it restarted
        report(have);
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
