//! Checks made before the window opens: one copy per folder, somewhere to write,
//! and a web view to draw with. A problem is told in a message box, because
//! there is no window yet and the release build has no console.

use crate::paths;
use std::collections::hash_map::DefaultHasher;
use std::env;
use std::ffi::OsString;
use std::fs;
use std::hash::{Hash, Hasher};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HWND};
use windows_sys::Win32::System::Threading::{
    CreateMutexW, OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, MessageBoxW, SetForegroundWindow,
    ShowWindow, MB_ICONWARNING, MB_OK, SW_RESTORE,
};

const WEBVIEW2_DOWNLOAD: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

/// False when the app should not start. The reason has been dealt with.
pub fn ready() -> bool {
    let folder = paths::app_dir();
    if already_running(&folder) {
        show_running_window();
        return false;
    }
    if let Some(problem) = problem(&folder) {
        tell(&problem);
        return false;
    }
    true
}

fn problem(folder: &Path) -> Option<String> {
    // Windows opens a zip by unpacking to the temporary folder, and anything saved there gets cleared out
    if inside(folder, &env::temp_dir()) {
        return Some(
            "Quadra is running from a temporary folder, usually because it was opened from inside a zip.\n\n\
             Unzip the Quadra folder somewhere you can keep it, then start it from there."
                .into(),
        );
    }
    if !writable(&folder.join("data")) {
        return Some(format!(
            "Quadra keeps everything in its own folder, and it cannot write there:\n{}\n\n\
             Move the Quadra folder somewhere you own, such as Documents or a USB drive.",
            folder.display()
        ));
    }
    if tauri::webview_version().is_err() {
        return Some(format!(
            "Quadra needs the Microsoft Edge WebView2 Runtime, which up to date Windows already has.\n\n\
             Install it from {WEBVIEW2_DOWNLOAD} and start Quadra again."
        ));
    }
    None
}

fn inside(folder: &Path, parent: &Path) -> bool {
    // Both sides in the same form, TEMP is often given in the short 8.3 style
    let full = |path: &Path| fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    full(folder).starts_with(full(parent))
}

fn writable(data: &Path) -> bool {
    let probe = data.join(".write-check");
    let done = fs::create_dir_all(data).and_then(|()| fs::write(&probe, b""));
    let _ = fs::remove_file(probe);
    done.is_ok()
}

fn wide(text: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain([0]).collect()
}

/// Two copies in one folder would overwrite each other's settings. Copies in
/// different folders are separate, so the name carries the folder.
fn already_running(folder: &Path) -> bool {
    let mut hasher = DefaultHasher::new();
    folder.to_string_lossy().to_lowercase().hash(&mut hasher);
    let name = wide(format!("Local\\Quadra-{:x}", hasher.finish()));
    // The handle is never closed: Windows releases it when this process ends
    unsafe {
        let handle = CreateMutexW(null(), 0, name.as_ptr());
        !handle.is_null() && GetLastError() == ERROR_ALREADY_EXISTS
    }
}

fn show_running_window() {
    let Ok(own) = env::current_exe() else { return };
    let title = wide("Quadra");
    let mut window: HWND = null_mut();
    loop {
        window = unsafe { FindWindowExW(null_mut(), window, null(), title.as_ptr()) };
        if window.is_null() {
            return;
        }
        // A hidden window is one that is still starting, it will show itself
        if unsafe { IsWindowVisible(window) } != 0 && program_of(window).is_some_and(|exe| exe == own) {
            unsafe {
                if IsIconic(window) != 0 {
                    ShowWindow(window, SW_RESTORE);
                }
                SetForegroundWindow(window);
            }
            return;
        }
    }
}

/// The exe that owns a window.
fn program_of(window: HWND) -> Option<PathBuf> {
    let mut id = 0;
    let mut buffer = [0u16; 1024];
    let mut length = buffer.len() as u32;
    unsafe {
        GetWindowThreadProcessId(window, &mut id);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, id);
        if process.is_null() {
            return None;
        }
        let read = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length);
        CloseHandle(process);
        (read != 0).then(|| OsString::from_wide(&buffer[..length as usize]).into())
    }
}

pub fn tell(message: &str) {
    unsafe {
        MessageBoxW(null_mut(), wide(message).as_ptr(), wide("Quadra").as_ptr(), MB_OK | MB_ICONWARNING);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_a_temporary_folder() {
        assert!(inside(&env::temp_dir(), &env::temp_dir()));
        assert!(!inside(Path::new("C:\\Windows"), &env::temp_dir()));
    }

    #[test]
    fn a_folder_that_cannot_be_made_is_not_writable() {
        // A file where the folder should be
        let file = env::temp_dir().join(format!("quadra-writable-{}", std::process::id()));
        fs::write(&file, b"").unwrap();
        assert!(!writable(&file));
        fs::remove_file(file).unwrap();
    }
}
