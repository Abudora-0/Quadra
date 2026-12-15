//! Debugging. A small helper per language (debug_python.py, debug_node.cjs,
//! debug_gdb.py) controls the program and talks to Quadra over a local socket,
//! one JSON message per line. The program's own input and output stay as they are.

use crate::paths::inside;
use crate::runner::RunEvent;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::hash::{BuildHasher, RandomState};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::ipc::Channel;

#[derive(Deserialize)]
pub struct Breakpoint {
    /// Relative to the project
    file: String,
    line: u32,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Variable {
    name: String,
    value: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Frame {
    name: String,
    /// Relative to the project by the time it reaches the interface
    file: String,
    line: u32,
    locals: Vec<Variable>,
}

#[derive(Deserialize)]
#[serde(default)]
#[derive(Default)]
struct Message {
    token: String,
    reason: String,
    message: String,
    frames: Vec<Frame>,
}

/// The line that sets the helper's breakpoints.
pub fn breakpoint_message(root: &str, points: &[Breakpoint]) -> Result<String, String> {
    let list = points
        .iter()
        .map(|point| {
            let file = inside(root, &point.file)?.to_string_lossy().replace('/', "\\");
            Ok(json!({ "file": file, "line": point.line }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!({ "cmd": "breakpoints", "list": list }).to_string())
}

pub fn step_message(step: &str) -> Result<String, String> {
    match step {
        "continue" | "over" | "into" | "out" => Ok(json!({ "cmd": step }).to_string()),
        _ => Err("That is not a debugger step.".into()),
    }
}

pub struct Session {
    listener: TcpListener,
    token: String,
    root: String,
    first: String,
    commands: Receiver<String>,
}

impl Session {
    pub fn new(root: &Path, first: String) -> Result<(Session, Sender<String>), String> {
        let failed = |error| format!("Could not start the debugger: {error}");
        let listener = TcpListener::bind("127.0.0.1:0").map_err(failed)?;
        listener.set_nonblocking(true).map_err(failed)?;
        // So that nothing else on the PC can pose as the helper
        let token = format!("{:016x}", RandomState::new().hash_one(std::time::Instant::now()));
        let (sender, commands) = mpsc::channel();
        let root = root.to_string_lossy().replace('/', "\\");
        Ok((Session { listener, token, root, first, commands }, sender))
    }

    /// Tell the helper where to connect.
    pub fn prepare(&self, command: &mut Command) -> Result<(), String> {
        let port = self.listener.local_addr().map_err(|error| format!("Could not start the debugger: {error}"))?.port();
        command.env("QUADRA_DEBUG", format!("{port}:{}", self.token)).env("QUADRA_ROOT", &self.root);
        Ok(())
    }

    /// Relay until the program ends. `done` is set if it ends before connecting.
    pub fn serve(self, events: Channel<RunEvent>, done: Arc<AtomicBool>) {
        let stream = loop {
            match self.listener.accept() {
                Ok((stream, _)) => break stream,
                // A compile error means no helper will ever connect
                Err(_) if done.load(Ordering::SeqCst) => return,
                Err(_) => thread::sleep(Duration::from_millis(30)),
            }
        };
        if stream.set_nonblocking(false).is_err() {
            return;
        }
        let Ok(mut writer) = stream.try_clone() else { return };
        let mut lines = BufReader::new(stream).lines();

        let hello = lines.next().and_then(Result::ok).and_then(|line| serde_json::from_str::<Message>(&line).ok());
        if hello.is_none_or(|hello| hello.token != self.token) || send(&mut writer, &self.first).is_err() {
            return;
        }
        let commands = self.commands;
        thread::spawn(move || {
            for command in commands {
                if send(&mut writer, &command).is_err() {
                    break;
                }
            }
        });

        for line in lines.map_while(Result::ok) {
            let Ok(message) = serde_json::from_str::<Message>(&line) else { continue };
            let frames = message.frames.into_iter().map(|mut frame| {
                frame.file = relative(&self.root, &frame.file);
                frame
            });
            let _ = events.send(RunEvent::Paused {
                reason: message.reason,
                message: message.message,
                frames: frames.collect(),
            });
        }
    }
}

fn send(stream: &mut TcpStream, line: &str) -> std::io::Result<()> {
    writeln!(stream, "{line}")?;
    stream.flush()
}

/// The helpers report full paths, the interface knows project paths.
fn relative(root: &str, file: &str) -> String {
    let file = file.replace('/', "\\");
    let prefix = format!("{}\\", root.trim_end_matches('\\'));
    match file.get(..prefix.len()) {
        // Windows paths do not care about case
        Some(start) if start.to_lowercase() == prefix.to_lowercase() => file[prefix.len()..].replace('\\', "/"),
        _ => file,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_paths_become_project_paths() {
        assert_eq!(relative("D:\\p\\Demo", "d:/p/demo/src/main.c"), "src/main.c");
        assert_eq!(relative("D:\\p\\Demo\\", "D:\\p\\Demo\\a.py"), "a.py");
        assert_eq!(relative("D:\\p\\Demo", "D:\\p\\Demo2\\a.py"), "D:\\p\\Demo2\\a.py");
    }

    #[test]
    fn only_known_steps_are_passed_on() {
        assert_eq!(step_message("over").unwrap(), r#"{"cmd":"over"}"#);
        assert!(step_message("breakpoints").is_err());
    }
}
