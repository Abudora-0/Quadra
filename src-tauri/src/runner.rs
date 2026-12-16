//! Compiles and runs the user's program and streams its output to the interface.
//!
//! Each run gets a Windows job object. Stop ends the whole process tree, and
//! because the job dies with its last handle, nothing survives if Quadra crashes.

use crate::debug::{self, Breakpoint, Frame};
use crate::languages::{self, Step};
use crate::npm;
use crate::packs;
use crate::paths::{self, inside, resolve_root};
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// Output is sent in batches, so a runaway print loop cannot freeze the window.
const BATCH_TIME: Duration = Duration::from_millis(40);
const BATCH_BYTES: usize = 64 * 1024;

pub struct Job(HANDLE);

// SAFETY: a job handle may be used from any thread
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Job {
    pub fn new() -> Option<Job> {
        // SAFETY: the handle is checked, and the struct is passed with its own size
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return None;
            }
            let job = Job(handle);
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let set = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            (set != 0).then_some(job)
        }
    }

    pub fn add(&self, child: &Child) -> bool {
        // SAFETY: both handles are alive for the duration of the call
        unsafe { AssignProcessToJobObject(self.0, child.as_raw_handle() as HANDLE) != 0 }
    }

    pub fn kill(&self) {
        // SAFETY: the handle is valid until drop
        unsafe { TerminateJobObject(self.0, 1) };
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        // SAFETY: closed exactly once
        unsafe { CloseHandle(self.0) };
    }
}

struct Running {
    job: Arc<Job>,
    pid: u32,
    /// Dropping the sender closes the program's input
    input: Option<Sender<String>>,
    stopped: Arc<AtomicBool>,
    /// Steps and breakpoint changes, when debugging
    debug: Option<Sender<String>>,
}

#[derive(Default)]
pub struct Runner(Arc<Mutex<Option<Running>>>);

impl Runner {
    /// The running program, so its memory is not counted as Quadra's.
    pub fn child_pid(&self) -> Option<u32> {
        self.0.lock().unwrap().as_ref().map(|running| running.pid)
    }
}

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum RunEvent {
    Output { stream: Stream, text: String },
    /// Compiling is over and the program itself has started
    Started,
    /// The debugger stopped on a line
    Paused { reason: String, message: String, frames: Vec<Frame> },
    Exit { code: Option<i32>, ms: u64, stopped: bool },
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Stream {
    Out,
    Err,
}

#[tauri::command(async)]
pub fn run_file(
    runner: State<'_, Runner>,
    root: String,
    path: String,
    input: String,
    install: bool,
    breakpoints: Option<Vec<Breakpoint>>,
    events: Channel<RunEvent>,
) -> Result<(), String> {
    let script = inside(&root, &path)?;

    let mut slot = runner.0.lock().unwrap();
    if slot.is_some() {
        return Err("A program is already running. Stop it first.".into());
    }
    if packs::changing() {
        return Err("A pack is being moved or removed. Try again in a moment.".into());
    }
    let build = paths::app_dir().join("data").join("build");
    let _ = fs::remove_dir_all(&build);
    fs::create_dir_all(&build).map_err(|error| format!("Could not prepare the build folder: {error}"))?;
    let mut steps = languages::plan(&script, &build, breakpoints.is_some())?;
    let debugger = match &breakpoints {
        Some(points) => {
            let first = debug::breakpoint_message(&root, points)?;
            let (session, commands) = debug::Session::new(&resolve_root(&root), first)?;
            session.prepare(&mut steps.last_mut().ok_or(NOT_PREPARED)?.command)?;
            Some((session, commands))
        }
        None => None,
    };
    if install {
        steps.insert(0, npm::install_step(&script)?);
    }

    // Typed while compiling is kept here until the program starts
    let (input_tx, input_rx) = mpsc::channel::<String>();
    if !input.is_empty() {
        let _ = input_tx.send(input);
    }
    let stopped = Arc::new(AtomicBool::new(false));
    let (session, commands) = debugger.unzip();
    *slot = Some(Running {
        job: Arc::new(Job::new().ok_or(NOT_PREPARED)?),
        pid: 0,
        input: Some(input_tx),
        stopped: stopped.clone(),
        debug: commands,
    });
    drop(slot);

    let done = Arc::new(AtomicBool::new(false));
    let relay = session.map(|session| {
        let (events, done) = (events.clone(), done.clone());
        thread::spawn(move || session.serve(events, done))
    });

    let slot = runner.0.clone();
    thread::spawn(move || {
        let (code, ms) = run_steps(steps, &slot, input_rx, &events);
        done.store(true, Ordering::SeqCst);
        // Whatever the debugger last said arrives before the exit
        if let Some(relay) = relay {
            let _ = relay.join();
        }
        *slot.lock().unwrap() = None;
        let stopped = stopped.load(Ordering::SeqCst);
        let _ = events.send(RunEvent::Exit { code, ms, stopped });
    });
    Ok(())
}

const NOT_PREPARED: &str = "Windows could not prepare the program.";

type Slot = Mutex<Option<Running>>;

/// Run each step in turn, stopping at the first that fails.
/// Returns the last exit code and how long that step took.
fn run_steps(steps: Vec<Step>, slot: &Slot, input: Receiver<String>, events: &Channel<RunEvent>) -> (Option<i32>, u64) {
    let output = |stream, text| {
        let _ = events.send(RunEvent::Output { stream, text });
    };
    let count = steps.len();
    let mut input = Some(input);
    let mut result = (None, 0);

    for (index, mut step) in steps.into_iter().enumerate() {
        let is_program = index + 1 == count;
        let (mut child, job) = match start(&mut step.command, slot, if is_program { input.take() } else { None }) {
            Ok(Some(started)) => started,
            // Stopped between two steps
            Ok(None) => break,
            Err(error) => {
                output(Stream::Err, format!("{error}\n"));
                return (None, 0);
            }
        };
        let started = Instant::now();
        if is_program {
            let _ = events.send(RunEvent::Started);
        }

        let (chunk_tx, chunk_rx) = mpsc::sync_channel(64);
        read_pipe(child.stdout.take(), Stream::Out, chunk_tx.clone());
        read_pipe(child.stderr.take(), Stream::Err, chunk_tx);

        let waiter = thread::spawn(move || {
            let code = child.wait().ok().and_then(|status| status.code());
            let ms = started.elapsed().as_millis() as u64;
            // Anything left running would hold the pipes open
            job.kill();
            (code, ms)
        });

        let mut held = Vec::new();
        forward(chunk_rx, |stream, text| {
            if step.quiet {
                held.push((stream, text));
            } else {
                output(stream, text);
            }
        });
        result = waiter.join().unwrap_or((None, 0));
        if result.0 != Some(0) {
            held.into_iter().for_each(|(stream, text)| output(stream, text));
            break;
        }
    }
    result
}

/// Start a step inside its own job. None means Stop was pressed first.
fn start(
    command: &mut Command,
    slot: &Slot,
    input: Option<Receiver<String>>,
) -> Result<Option<(Child, Arc<Job>)>, String> {
    // Held while starting, so Stop always finds the job that is running
    let mut slot = slot.lock().unwrap();
    let Some(running) = slot.as_mut().filter(|running| !running.stopped.load(Ordering::SeqCst)) else {
        return Ok(None);
    };

    command
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let job = Arc::new(Job::new().ok_or(NOT_PREPARED)?);
    let mut child = command.spawn().map_err(|error| {
        let program = command.get_program().to_string_lossy();
        format!("Could not start {program}: {error}")
    })?;
    if !job.add(&child) {
        let _ = child.kill();
        return Err(NOT_PREPARED.into());
    }

    // A separate thread writes input, so a program that never reads cannot block us
    if let (Some(input), Some(mut stdin)) = (input, child.stdin.take()) {
        thread::spawn(move || {
            for text in input {
                if stdin.write_all(text.as_bytes()).and_then(|()| stdin.flush()).is_err() {
                    break;
                }
            }
        });
    }

    running.job = job.clone();
    running.pid = child.id();
    Ok(Some((child, job)))
}

pub(crate) fn read_pipe(pipe: Option<impl Read + Send + 'static>, stream: Stream, chunks: SyncSender<(Stream, Vec<u8>)>) {
    let Some(mut pipe) = pipe else { return };
    thread::spawn(move || {
        let mut buffer = [0; 8 * 1024];
        while let Ok(count @ 1..) = pipe.read(&mut buffer) {
            if chunks.send((stream, buffer[..count].to_vec())).is_err() {
                break;
            }
        }
    });
}

/// Group chunks into batches until both pipes close.
pub(crate) fn forward(chunks: Receiver<(Stream, Vec<u8>)>, mut send: impl FnMut(Stream, String)) {
    let mut out = Decoder::default();
    let mut err = Decoder::default();
    let mut emit = |stream: Stream, bytes: &[u8]| {
        let decoder = if stream == Stream::Out { &mut out } else { &mut err };
        let text = decoder.decode(bytes);
        if !text.is_empty() {
            send(stream, text);
        }
    };

    while let Ok((mut stream, mut batch)) = chunks.recv() {
        let deadline = Instant::now() + BATCH_TIME;
        while batch.len() < BATCH_BYTES {
            match chunks.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok((next, bytes)) if next == stream => batch.extend(bytes),
                Ok((next, bytes)) => {
                    emit(stream, &batch);
                    (stream, batch) = (next, bytes);
                }
                Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => break,
            }
        }
        emit(stream, &batch);
        // Pace a flood of output, the full channel then slows the program down
        thread::sleep(deadline.saturating_duration_since(Instant::now()));
    }
}

/// UTF-8 decoding that keeps a character split between two chunks together.
#[derive(Default)]
struct Decoder {
    pending: Vec<u8>,
}

impl Decoder {
    fn decode(&mut self, bytes: &[u8]) -> String {
        self.pending.extend_from_slice(bytes);
        let mut text = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(valid) => {
                    text.push_str(valid);
                    self.pending.clear();
                    break;
                }
                Err(error) => {
                    let end = error.valid_up_to();
                    text.push_str(&String::from_utf8_lossy(&self.pending[..end]));
                    match error.error_len() {
                        Some(bad) => {
                            text.push('\u{fffd}');
                            self.pending.drain(..end + bad);
                        }
                        // The rest of this character is still on its way
                        None => {
                            self.pending.drain(..end);
                            break;
                        }
                    }
                }
            }
        }
        // Windows programs end lines with \r\n
        text.retain(|c| c != '\r');
        text
    }
}

#[tauri::command]
pub fn send_input(runner: State<'_, Runner>, text: String) {
    if let Some(input) = runner.0.lock().unwrap().as_ref().and_then(|r| r.input.as_ref()) {
        let _ = input.send(text);
    }
}

/// Like pressing Ctrl+Z in a console: the program sees the end of its input.
#[tauri::command]
pub fn end_input(runner: State<'_, Runner>) {
    if let Some(running) = runner.0.lock().unwrap().as_mut() {
        running.input = None;
    }
}

fn debug_send(runner: &Runner, message: String) {
    if let Some(debug) = runner.0.lock().unwrap().as_ref().and_then(|running| running.debug.as_ref()) {
        let _ = debug.send(message);
    }
}

#[tauri::command]
pub fn debug_step(runner: State<'_, Runner>, step: String) -> Result<(), String> {
    debug_send(&runner, debug::step_message(&step)?);
    Ok(())
}

#[tauri::command]
pub fn debug_breakpoints(runner: State<'_, Runner>, root: String, breakpoints: Vec<Breakpoint>) -> Result<(), String> {
    debug_send(&runner, debug::breakpoint_message(&root, &breakpoints)?);
    Ok(())
}

#[tauri::command]
pub fn stop_run(runner: State<'_, Runner>) {
    if let Some(running) = runner.0.lock().unwrap().as_ref() {
        running.stopped.store(true, Ordering::SeqCst);
        running.job.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decoder_joins_split_characters() {
        let bytes = "é€\r\n".as_bytes();
        let mut decoder = Decoder::default();
        let text: String = bytes.iter().map(|byte| decoder.decode(&[*byte])).collect();
        assert_eq!(text, "é€\n");
        assert_eq!(decoder.decode(&[b'a', 0xff, b'b']), "a\u{fffd}b");
    }

    #[test]
    fn forward_keeps_stream_order() {
        let (tx, rx) = mpsc::sync_channel(8);
        for chunk in [(Stream::Out, "a"), (Stream::Out, "b"), (Stream::Err, "c"), (Stream::Out, "d")] {
            tx.send((chunk.0, chunk.1.as_bytes().to_vec())).unwrap();
        }
        drop(tx);
        let mut seen = Vec::new();
        forward(rx, |stream, text| seen.push((stream, text)));
        assert_eq!(
            seen,
            [(Stream::Out, "ab".into()), (Stream::Err, "c".into()), (Stream::Out, "d".into())]
        );
    }

    #[test]
    fn stopping_a_job_ends_grandchildren() {
        let job = Job::new().unwrap();
        // cmd starts ping, which would keep running for 30 seconds on its own
        let mut child = Command::new("cmd")
            .args(["/c", "ping -n 30 127.0.0.1"])
            .stdout(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        assert!(job.add(&child));
        thread::sleep(Duration::from_millis(500));
        let started = Instant::now();
        job.kill();
        let mut output = Vec::new();
        // Reading ends only once every process holding the pipe is gone
        child.stdout.take().unwrap().read_to_end(&mut output).unwrap();
        child.wait().unwrap();
        assert!(started.elapsed() < Duration::from_secs(5));
    }
}
