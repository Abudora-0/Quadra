//! Asks GitHub whether a newer Quadra release exists. It only runs when the user presses
//! the button, or has turned on "check when Quadra starts". Nothing is sent but the request.

use serde::Serialize;
use std::time::Duration;
use ureq::tls::{RootCerts, TlsConfig};

const LATEST: &str = "https://api.github.com/repos/Abudora-0/Quadra/releases/latest";

#[derive(Serialize)]
pub struct Update {
    latest: String,
    newer: bool,
    url: String,
    notes: String,
}

/// "v0.2.0" as [0, 2, 0], so versions compare number by number
fn numbers(tag: &str) -> Vec<u64> {
    let mut parts: Vec<u64> = tag
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|part| part.chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap_or(0))
        .collect();
    parts.resize(3, 0);
    parts
}

fn is_newer(latest: &str, current: &str) -> bool {
    numbers(latest) > numbers(current)
}

fn fetch(current: &str) -> Result<Update, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        // Trust the same certificates as Windows does
        .tls_config(TlsConfig::builder().root_certs(RootCerts::PlatformVerifier).build())
        .build()
        .into();
    let mut response = agent
        .get(LATEST)
        .header("User-Agent", "Quadra")
        .header("Accept", "application/vnd.github+json")
        .call()
        .map_err(|error| match error {
            ureq::Error::StatusCode(404) => "No release has been published yet.".to_string(),
            other => format!("Could not reach GitHub. Check your internet connection. ({other})"),
        })?;
    let body = response.body_mut().read_to_string().map_err(|error| error.to_string())?;
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|error| error.to_string())?;
    let text = |key: &str| json[key].as_str().unwrap_or_default().to_string();
    let latest = text("tag_name");
    Ok(Update { newer: is_newer(&latest, current), latest, url: text("html_url"), notes: text("body") })
}

#[tauri::command]
pub async fn check_update(current: String) -> Result<Update, String> {
    tauri::async_runtime::spawn_blocking(move || fetch(&current)).await.map_err(|error| error.to_string())?
}

/// Opens the release page in the user's browser. Only Quadra's own page is allowed.
#[tauri::command]
pub fn open_release_page(url: String) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    if !url.starts_with("https://github.com/Abudora-0/Quadra/") {
        return Err("That is not a Quadra page.".into());
    }
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, target) = (wide("open"), wide(&url));
    // SAFETY: both strings end in a zero and outlive the call
    let result = unsafe {
        ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL)
    };
    if result as usize > 32 {
        Ok(())
    } else {
        Err("Windows could not open the browser.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn compares_versions_by_number() {
        assert!(is_newer("v0.2.0", "0.1.1"));
        assert!(is_newer("v0.10.0", "0.9.5"));
        assert!(!is_newer("v0.1.1", "0.1.1"));
        assert!(!is_newer("v0.1.0", "0.1.1"));
        assert!(is_newer("v1.0", "0.9.9"));
    }
}
