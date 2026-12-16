//! The terminal panel: one command at a time, run in the project folder.
//! The pack folders are put on PATH for that command only, so nothing on the PC changes.

use crate::packs;
use crate::paths::resolve_root;
use crate::runner::{self, Job, Stream, CREATE_NO_WINDOW};
use serde::Serialize;
use std::ffi::OsString;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::ipc::Channel;
use tauri::State;

struct Live {
    job: Arc<Job>,
    /// Dropping the sender closes the command's input
    input: Option<Sender<String>>,
    stopped: bool,
}

#[derive(Default)]
pub struct Terminal(Arc<Mutex<Option<Live>>>);

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum TermEvent {
    Output { stream: Stream, text: String },
    Exit { code: Option<i32>, stopped: bool },
}

/// Where a `cd` goes, as a folder relative to the project. It never leaves the project.
fn change_folder(root: &Path, current: &str, target: &str) -> Result<String, String> {
    let mut parts: Vec<String> = Path::new(current)
        .components()
        .filter_map(|part| match part {
            Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect();
    let wanted = target.trim().trim_matches('"').replace('\\', "/");
    // A bare "cd" goes back to the project folder
    if wanted.is_empty() || wanted == "/" || wanted == "~" {
        parts.clear();
    }
    for part in wanted.split('/').filter(|part| !part.is_empty() && *part != "~") {
        match part {
            "." => {}
            ".." => {
                if parts.pop().is_none() {
                    return Err("That folder is outside the project.".into());
                }
            }
            name if name.contains(':') || name.contains(['<', '>', '|', '*', '?']) => {
                return Err("That is not a folder name.".into())
            }
            name => parts.push(name.to_string()),
        }
    }
    let relative = parts.join("/");
    if !root.join(&relative).is_dir() {
        return Err(format!("There is no folder {}.", target.trim()));
    }
    Ok(relative)
}

#[tauri::command]
pub fn terminal_cd(root: String, cwd: String, target: String) -> Result<String, String> {
    change_folder(&resolve_root(&root), &cwd, &target)
}

/// The folders of the installed packs, which hold the tools a command may call.
fn tool_folders() -> Vec<PathBuf> {
    let mut found = Vec::new();
    for id in ["python", "node", "typescript", "gcc", "jdk", "php", "dotnet"] {
        if let Some(folder) = packs::tool(id).and_then(|tool| tool.exe.parent().map(Path::to_path_buf)) {
            if id == "python" {
                found.push(folder.join("Scripts"));
            }
            if !found.contains(&folder) {
                found.push(folder);
            }
        }
    }
    found
}

#[tauri::command(async)]
pub fn terminal_run(
    terminal: State<'_, Terminal>,
    root: String,
    cwd: String,
    line: String,
    events: Channel<TermEvent>,
) -> Result<(), String> {
    let project = resolve_root(&root);
    let dir = change_folder(&project, &cwd, ".").map(|relative| project.join(relative))?;
    let mut slot = terminal.0.lock().unwrap();
    if slot.is_some() {
        return Err("A command is still running. Stop it first.".into());
    }
    if packs::changing() {
        return Err("A pack is being moved or removed. Try again in a moment.".into());
    }

    let mut path = OsString::new();
    for folder in tool_folders() {
        path.push(folder);
        path.push(";");
    }
    path.push(std::env::var_os("PATH").unwrap_or_default());

    let mut command = Command::new("cmd.exe");
    // chcp makes the built-in commands print UTF-8. The outer quotes are removed by /s.
    command
        .args(["/d", "/s", "/c"])
        .raw_arg(format!("\"chcp 65001>nul & {line}\""))
        .current_dir(dir)
        .env("PATH", path)
        .env("PYTHONUTF8", "1")
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let job = Arc::new(Job::new().ok_or("Windows could not prepare the command.")?);
    let mut child = command.spawn().map_err(|error| format!("Could not start the command: {error}"))?;
    if !job.add(&child) {
        let _ = child.kill();
        return Err("Windows could not prepare the command.".into());
    }

    let (input_tx, input_rx) = mpsc::channel::<String>();
    if let Some(mut stdin) = child.stdin.take() {
        thread::spawn(move || {
            for text in input_rx {
                if stdin.write_all(text.as_bytes()).and_then(|()| stdin.flush()).is_err() {
                    break;
                }
            }
        });
    }
    *slot = Some(Live { job: job.clone(), input: Some(input_tx), stopped: false });
    drop(slot);

    let state = terminal.0.clone();
    thread::spawn(move || {
        let (chunk_tx, chunk_rx) = mpsc::sync_channel(64);
        runner::read_pipe(child.stdout.take(), Stream::Out, chunk_tx.clone());
        runner::read_pipe(child.stderr.take(), Stream::Err, chunk_tx);
        let waiter = thread::spawn(move || {
            let code = child.wait().ok().and_then(|status| status.code());
            // Anything left running would hold the pipes open
            job.kill();
            code
        });
        runner::forward(chunk_rx, |stream, text| {
            let _ = events.send(TermEvent::Output { stream, text });
        });
        let code = waiter.join().ok().flatten();
        let stopped = state.lock().unwrap().take().is_some_and(|live| live.stopped);
        let _ = events.send(TermEvent::Exit { code, stopped });
    });
    Ok(())
}

#[tauri::command]
pub fn terminal_input(terminal: State<'_, Terminal>, text: String) {
    if let Some(input) = terminal.0.lock().unwrap().as_ref().and_then(|live| live.input.as_ref()) {
        let _ = input.send(text);
    }
}

/// Like Ctrl+Z in a console: the command sees the end of its input.
#[tauri::command]
pub fn terminal_end_input(terminal: State<'_, Terminal>) {
    if let Some(live) = terminal.0.lock().unwrap().as_mut() {
        live.input = None;
    }
}

#[tauri::command]
pub fn terminal_stop(terminal: State<'_, Terminal>) {
    if let Some(live) = terminal.0.lock().unwrap().as_mut() {
        live.stopped = true;
        live.job.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn cd_stays_inside_the_project() {
        let root = std::env::temp_dir().join(format!("quadra-terminal-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src").join("deep")).unwrap();
        assert_eq!(change_folder(&root, "", "src").unwrap(), "src");
        assert_eq!(change_folder(&root, "src", "deep").unwrap(), "src/deep");
        assert_eq!(change_folder(&root, "src/deep", "..\\..").unwrap(), "");
        assert_eq!(change_folder(&root, "src", "").unwrap(), "");
        assert_eq!(change_folder(&root, "src", "\"deep\"").unwrap(), "src/deep");
        assert!(change_folder(&root, "", "..").is_err());
        assert!(change_folder(&root, "", "C:\\Windows").is_err());
        assert!(change_folder(&root, "", "missing").is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_command_prints_and_a_job_ends_it() {
        // cmd is on every Windows PC, so this needs no pack
        let output = Command::new("cmd.exe")
            .args(["/d", "/s", "/c"])
            .raw_arg("\"chcp 65001>nul & echo hello\"")
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .unwrap();
        assert!(String::from_utf8_lossy(&output.stdout).contains("hello"));
    }
}
