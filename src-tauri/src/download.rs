//! Downloads a pack from its publisher, checks it, and unpacks it into <packs>/<id>/.

use crate::catalog::{Pack, Part};
use crate::paths;
use flate2::read::GzDecoder;
use serde::Serialize;
use sha2::{Digest, Sha256, Sha512};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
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
    let total = pack.download_bytes();
    let report = |stage, done| {
        let _ = progress.send(Progress { stage, done, total });
    };
    let disk = |error: io::Error| format!("Could not write to the pack folder: {error}");

    let downloads = packs_dir.join(".downloads");
    fs::create_dir_all(&downloads).map_err(disk)?;

    let mut archives = Vec::new();
    let mut before = 0;
    for (index, part) in pack.parts.iter().enumerate() {
        let archive = downloads.join(format!("{}-{}-{index}.{}", pack.id, pack.version, extension(part)));
        download(part, &archive, &|done| report("download", before + done))?;
        before += part.bytes;

        report("verify", before);
        if checksum_of(&archive, part.checksum.len()).map_err(disk)? != part.checksum {
            let _ = fs::remove_file(&archive);
            return Err("The download does not match the publisher's checksum, so it was deleted. Please try again.".into());
        }
        archives.push(archive);
    }

    // Unpack beside the final folder, so a half finished install is never used
    report("unpack", total);
    let target = packs_dir.join(pack.id);
    let staging = packs_dir.join(format!("{}.partial", pack.id));
    let _ = fs::remove_dir_all(&staging);
    for (part, archive) in pack.parts.iter().zip(&archives) {
        unpack(part, archive, &staging)?;
    }
    if !staging.join(pack.exe).is_file() {
        return Err(format!("The download did not contain {}.", pack.exe));
    }
    if pack.id == "mariadb" {
        trim_mariadb(&staging);
    }
    let _ = fs::remove_dir_all(&target);
    fs::rename(&staging, &target).map_err(disk)?;
    let _ = fs::remove_dir_all(&downloads);

    Ok(paths::folder_bytes(&target))
}

/// Debug symbols, headers and link libraries are for building against MariaDB, not running it.
fn trim_mariadb(folder: &Path) {
    let _ = fs::remove_dir_all(folder.join("include"));
    for sub in ["bin", "lib", "lib/plugin"] {
        let Ok(entries) = fs::read_dir(folder.join(sub)) else { continue };
        for path in entries.flatten().map(|entry| entry.path()) {
            if path.extension().is_some_and(|end| end == "pdb" || end == "lib") {
                let _ = fs::remove_file(path);
            }
        }
    }
}

fn extension(part: &Part) -> &'static str {
    let url = part.urls[0];
    ["7z", "tgz"].into_iter().find(|end| url.ends_with(end)).unwrap_or("zip")
}

fn unpack(part: &Part, archive: &Path, staging: &Path) -> Result<(), String> {
    let failed = |error: String| format!("Could not unpack the download: {error}");
    // join("") would add a trailing slash
    let target = if part.into.is_empty() { staging.to_path_buf() } else { staging.join(part.into) };
    if !part.only.is_empty() {
        return unpack_only(part.only, archive, &target).map_err(|error| failed(error.to_string()));
    }
    // A wrapped archive is opened to one side, then its top folder is moved into place
    let opened = if part.strip {
        let aside = PathBuf::from(format!("{}.open", staging.display()));
        let _ = fs::remove_dir_all(&aside);
        aside
    } else {
        target.clone()
    };
    fs::create_dir_all(&opened).map_err(|error| failed(error.to_string()))?;

    let file = || File::open(archive).map_err(|error| failed(error.to_string()));
    match extension(part) {
        "7z" => sevenz_rust2::decompress_file(archive, &opened).map_err(|error| failed(error.to_string()))?,
        "tgz" => tar::Archive::new(GzDecoder::new(file()?))
            .unpack(&opened)
            .map_err(|error| failed(error.to_string()))?,
        _ => zip::ZipArchive::new(file()?)
            .and_then(|mut zip| zip.extract(&opened))
            .map_err(|error| failed(error.to_string()))?,
    }

    if part.strip {
        let top = fs::read_dir(&opened)
            .ok()
            .and_then(|mut entries| entries.next()?.ok())
            .ok_or_else(|| failed("it was empty".into()))?;
        fs::create_dir_all(target.parent().unwrap_or(staging)).map_err(|error| failed(error.to_string()))?;
        // Renaming onto an empty folder is not allowed on Windows
        let _ = fs::remove_dir(&target);
        fs::rename(top.path(), &target).map_err(|error| failed(error.to_string()))?;
        let _ = fs::remove_dir_all(&opened);
    }
    Ok(())
}

/// Takes the named files out of a zip, looking below its top folder.
fn unpack_only(names: &[&str], archive: &Path, target: &Path) -> io::Result<()> {
    let mut zip = zip::ZipArchive::new(File::open(archive)?)?;
    let below_top = |name: &str| name.split_once('/').map(|(_, rest)| rest.to_string()).unwrap_or_default();
    for name in names {
        let mut entries = zip.file_names().filter_map(Result::ok);
        let entry = entries.find(|entry| below_top(entry) == *name).map(|entry| entry.into_owned());
        drop(entries);
        let entry = entry.ok_or_else(|| io::Error::other(format!("{name} is missing")))?;
        let path = target.join(name);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        io::copy(&mut zip.by_name(&entry)?, &mut File::create(path)?)?;
    }
    Ok(())
}

/// Download with resume: a dropped connection continues where it stopped.
fn download(part: &Part, target: &Path, report: &dyn Fn(u64)) -> Result<(), String> {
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
    let mut url = 0;
    loop {
        let have = fs::metadata(target).map(|meta| meta.len()).unwrap_or(0);
        // Shown at once, so a resumed download does not look like it restarted
        report(have);
        if have >= part.bytes {
            return Ok(());
        }
        if CANCEL.load(Ordering::SeqCst) {
            return Err("Install cancelled.".into());
        }
        let error = match fetch(&agent, part.urls[url], target, have, report) {
            Ok(()) => continue,
            Err(error) => error,
        };
        if CANCEL.load(Ordering::SeqCst) {
            return Err("Install cancelled.".into());
        }
        // Some publishers move older releases, so try the next address
        if url + 1 < part.urls.len() {
            url += 1;
            continue;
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

/// SHA-512 when the expected value is that long, SHA-256 otherwise.
fn checksum_of(path: &Path, hex_length: usize) -> io::Result<String> {
    fn hash<D: Digest>(mut file: File) -> io::Result<String> {
        let mut hasher = D::new();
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
    let file = File::open(path)?;
    if hex_length == 128 {
        hash::<Sha512>(file)
    } else {
        hash::<Sha256>(file)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::PACKS;

    #[test]
    fn checksum_is_lowercase_hex() {
        let file = std::env::temp_dir().join("quadra-checksum-test");
        fs::write(&file, "abc").unwrap();
        assert_eq!(
            checksum_of(&file, 64).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert!(checksum_of(&file, 128).unwrap().starts_with("ddaf35a193617aba"));
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn only_the_named_files_are_unpacked() {
        let dir = std::env::temp_dir().join(format!("quadra-only-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let archive = dir.join("a.zip");
        let mut zip = zip::ZipWriter::new(File::create(&archive).unwrap());
        for name in ["top/bin/server.exe", "top/bin/server.pdb", "top/README"] {
            zip.start_file(name, zip::write::SimpleFileOptions::default()).unwrap();
            zip.write_all(b"x").unwrap();
        }
        zip.finish().unwrap();

        unpack_only(&["bin/server.exe"], &archive, &dir.join("out")).unwrap();
        assert!(dir.join("out/bin/server.exe").is_file());
        assert!(!dir.join("out/bin/server.pdb").exists() && !dir.join("out/README").exists());
        assert!(unpack_only(&["bin/other.exe"], &archive, &dir.join("out")).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn every_pin_is_complete() {
        for part in PACKS.iter().flat_map(|pack| pack.parts) {
            assert!(matches!(part.checksum.len(), 64 | 128), "{}", part.urls[0]);
            assert!(part.checksum.bytes().all(|byte| byte.is_ascii_hexdigit()));
            assert!(part.bytes > 0 && part.urls.iter().all(|url| url.starts_with("https://")));
        }
    }
}
