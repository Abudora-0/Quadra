//! Builds a program once, runs it with each input and hands back what it printed.
//! The practice exercises use this to compare the output with the expected one.

use crate::languages;
use crate::packs;
use crate::paths::{self, inside};
use crate::runner::{Job, CREATE_NO_WINDOW};
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::ipc::Channel;

/// A runaway loop must not hold up a check
const RUN_LIMIT: Duration = Duration::from_secs(8);
/// The first C# build on a slow PC takes a good while, and that is not the student's fault
const BUILD_LIMIT: Duration = Duration::from_secs(90);
const MAX_OUTPUT: usize = 256 * 1024;

#[derive(Serialize, Clone, Debug, Default)]
pub struct Checked {
    stdout: String,
    stderr: String,
    /// None when the time ran out or nothing could start
    code: Option<i32>,
    timed_out: bool,
}

fn read_all(pipe: Option<impl Read + Send + 'static>) -> thread::JoinHandle<String> {
    thread::spawn(move || {
        let mut kept = Vec::new();
        let mut buffer = [0; 8 * 1024];
        if let Some(mut pipe) = pipe {
            // Read to the end even when enough is kept, or an endless loop that
            // prints would stop with a broken pipe instead of running out of time
            while let Ok(count @ 1..) = pipe.read(&mut buffer) {
                let room = MAX_OUTPUT - kept.len();
                kept.extend_from_slice(&buffer[..count.min(room)]);
            }
        }
        String::from_utf8_lossy(&kept).replace("\r\n", "\n")
    })
}

fn run(command: &mut Command, input: &str, limit: Duration) -> Result<Checked, String> {
    // A job of its own for each process, so ending one never touches the next
    let job = Job::new().ok_or("Windows could not prepare the check.")?;
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let mut child = command.spawn().map_err(|error| format!("Could not start the program: {error}"))?;
    if !job.add(&child) {
        let _ = child.kill();
        return Err("Windows could not prepare the check.".into());
    }
    if let Some(mut stdin) = child.stdin.take() {
        let text = input.to_string();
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
    let timed_out = done_rx.recv_timeout(limit).is_err();
    // Also ends anything the program left running, which would keep the pipes open
    job.kill();
    let code = waiter.join().ok().flatten().filter(|_| !timed_out);
    Ok(Checked { stdout: out.join().unwrap_or_default(), stderr: err.join().unwrap_or_default(), code, timed_out })
}

/// Only one check at a time, they share the build folder
static BUSY: Mutex<()> = Mutex::new(());

/// Sends one result for each input, and stops at the first that does not end well.
#[tauri::command(async)]
pub fn check_run(root: String, path: String, inputs: Vec<String>, results: Channel<Checked>) -> Result<(), String> {
    let script = inside(&root, &path)?;
    let _turn = BUSY.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if packs::changing() {
        return Err("A pack is being moved or removed. Try again in a moment.".into());
    }
    let build = paths::app_dir().join("data").join("check");
    let _ = fs::remove_dir_all(&build);
    fs::create_dir_all(&build).map_err(|error| format!("Could not prepare the check: {error}"))?;
    let done = check(&script, &build, &inputs, |result| {
        let _ = results.send(result);
    });
    let _ = fs::remove_dir_all(&build);
    done
}

fn check(script: &std::path::Path, build: &std::path::Path, inputs: &[String], send: impl Fn(Checked)) -> Result<(), String> {
    let mut steps = languages::plan(script, build, false)?;
    let mut program = steps.pop().ok_or("Quadra cannot run this kind of file.")?;
    for mut step in steps {
        let mut built = run(&mut step.command, "", BUILD_LIMIT)?;
        if built.timed_out {
            return Err("The compiler took too long. Try again in a moment.".into());
        }
        if built.code != Some(0) {
            // Some compilers explain themselves on stdout
            if built.stderr.trim().is_empty() {
                built.stderr = std::mem::take(&mut built.stdout);
            }
            built.stdout.clear();
            send(built);
            return Ok(());
        }
    }
    for input in inputs {
        let result = run(&mut program.command, input, RUN_LIMIT)?;
        let ended_well = result.code == Some(0);
        send(result);
        if !ended_well {
            break;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_endless_loop_that_prints_runs_out_of_time() {
        let mut command = Command::new("cmd.exe");
        command.args(["/d", "/c", "for /l %i in (0,0,1) do @echo xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"]);
        let result = run(&mut command, "", Duration::from_secs(2)).unwrap();
        assert!(result.timed_out && result.code.is_none());
        assert!(result.stdout.len() <= MAX_OUTPUT);
    }

    #[test]
    fn a_program_can_run_again_with_other_input() {
        let mut command = Command::new("findstr");
        command.arg("^");
        for word in ["one", "two"] {
            let result = run(&mut command, &format!("{word}\r\n"), RUN_LIMIT).unwrap();
            assert_eq!((result.stdout.trim(), result.code), (word, Some(0)));
        }
    }
}
