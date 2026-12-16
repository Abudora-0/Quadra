//! Runs a program once with some input and hands back what it printed.
//! The practice exercises use this to compare the output with the expected one.

use crate::languages;
use crate::paths::{self, inside};
use crate::runner::{Job, CREATE_NO_WINDOW};
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::Stdio;
use std::sync::mpsc;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

/// A runaway loop must not hold up a check
const TIME_LIMIT: Duration = Duration::from_secs(8);
const MAX_OUTPUT: usize = 256 * 1024;

#[derive(Serialize, Debug, Default)]
pub struct Checked {
    stdout: String,
    stderr: String,
    /// None when the time ran out or nothing could start
    code: Option<i32>,
    timed_out: bool,
}

fn read_all(pipe: Option<impl Read + Send + 'static>) -> thread::JoinHandle<String> {
    thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(pipe) = pipe {
            let _ = pipe.take(MAX_OUTPUT as u64).read_to_end(&mut bytes);
        }
        String::from_utf8_lossy(&bytes).replace("\r\n", "\n")
    })
}

/// Only one check at a time, they share the build folder
static BUSY: Mutex<()> = Mutex::new(());

#[tauri::command(async)]
pub fn check_run(root: String, path: String, input: String) -> Result<Checked, String> {
    let script = inside(&root, &path)?;
    let _turn = BUSY.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let build = paths::app_dir().join("data").join("check");
    let _ = fs::remove_dir_all(&build);
    fs::create_dir_all(&build).map_err(|error| format!("Could not prepare the check: {error}"))?;
    let steps = languages::plan(&script, &build, false)?;
    let count = steps.len();
    let started = Instant::now();
    let mut result = Checked::default();

    for (index, mut step) in steps.into_iter().enumerate() {
        let last = index + 1 == count;
        // A job of its own for each step, so ending one never touches the next
        let job = Job::new().ok_or("Windows could not prepare the check.")?;
        step.command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW);
        let mut child = step.command.spawn().map_err(|error| format!("Could not start the program: {error}"))?;
        if !job.add(&child) {
            let _ = child.kill();
            return Err("Windows could not prepare the check.".into());
        }
        if let Some(mut stdin) = child.stdin.take() {
            let text = if last { input.clone() } else { String::new() };
            // Written on its own thread, a program that never reads cannot block us
            thread::spawn(move || {
                let _ = stdin.write_all(text.as_bytes());
            });
        }
        let (out, err) = (read_all(child.stdout.take()), read_all(child.stderr.take()));
        let (done_tx, done_rx) = mpsc::channel();
        let waiter = thread::spawn(move || {
            let code = child.wait().ok().and_then(|status| status.code());
            let _ = done_tx.send(());
            code
        });
        let left = TIME_LIMIT.saturating_sub(started.elapsed());
        if done_rx.recv_timeout(left).is_err() {
            job.kill();
            result.timed_out = true;
        }
        result.code = waiter.join().ok().flatten();
        // Anything the program left running would keep the pipes open
        job.kill();
        result.stdout = out.join().unwrap_or_default();
        result.stderr = err.join().unwrap_or_default();
        if result.timed_out || result.code != Some(0) {
            break;
        }
        // The compiler's chatter is not the program's output
        if !last {
            result.stdout.clear();
            result.stderr.clear();
        }
    }
    if result.timed_out {
        result.code = None;
    }
    let _ = fs::remove_dir_all(&build);
    Ok(result)
}
