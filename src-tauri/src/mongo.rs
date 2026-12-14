//! MongoDB from the pack: the server runs only while it is wanted, and each run
//! of the query box is one run of MongoDB's own shell.
//!
//! The server starts on first use, stops after ten idle minutes and when Quadra
//! closes. The job object ends it even if Quadra crashes.

use crate::data::Message;
use crate::mongo_script;
use crate::packs;
use crate::paths;
use crate::runner::{Job, CREATE_NO_WINDOW};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::{self, Read};
use std::net::{Ipv4Addr, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};
use tauri::State;
use windows_sys::Win32::Foundation::CloseHandle;
use windows_sys::Win32::System::Threading::{OpenEventW, SetEvent, EVENT_MODIFY_STATE};

/// Not MongoDB's usual port, so a MongoDB the user installed is left alone
pub const PORT: u16 = 27018;
const IDLE: Duration = Duration::from_secs(10 * 60);
const PREAMBLE: &str = include_str!("mongo_run.js");
/// Starts every line the shell prints for Quadra rather than for the user
const MARK: &str = "@@quadra@@";
const OUTPUT_LIMIT: u64 = 8 * 1024 * 1024;
const LISTED_STATEMENTS: usize = 200;
const LISTED_RESULTS: usize = 20;

struct Server {
    child: Child,
    job: Job,
}

#[derive(Default)]
pub struct MongoDb {
    server: Mutex<Option<Server>>,
    /// Held while the shell runs, so the server is not put to sleep under it
    busy: Mutex<()>,
    /// The shell running the user's script, for Stop
    shell: Mutex<Option<Arc<Job>>>,
    cancelled: AtomicBool,
    used: Mutex<Option<Instant>>,
    starting: AtomicBool,
    /// Mirrors `server`, so asking for the status never waits for a start or stop
    running: AtomicBool,
    /// The documents of the last run, for Export JSON
    kept: Mutex<Vec<Vec<Value>>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The databases live apart from the pack, so removing it keeps them.
fn data_dir() -> PathBuf {
    paths::app_dir().join("data").join("mongodb")
}

/// MongoDB 5 and later use AVX instructions, which older and very low end CPUs lack.
pub fn missing_avx() -> bool {
    !std::arch::is_x86_feature_detected!("avx")
}

#[derive(Serialize)]
pub struct Collection {
    name: String,
    /// None for a view, which has no quick count
    count: Option<u64>,
}

/// What one statement gave back
#[derive(Serialize)]
pub struct Documents {
    docs: Vec<Value>,
    /// There were more than the shell sends
    more: bool,
    /// Came from a search, so it is counted rather than shown as one value
    found: bool,
}

#[derive(Default, Serialize)]
pub struct MongoReport {
    messages: Vec<Message>,
    results: Vec<Documents>,
    ran: usize,
    failed: bool,
    ms: u64,
    /// The database in use afterwards, as a script may switch it
    database: String,
    databases: Vec<String>,
    collections: Vec<Collection>,
}

/// What the shell printed, and whether it ended well
struct Output {
    out: String,
    err: String,
    ok: bool,
}

impl MongoDb {
    pub fn status(&self) -> &'static str {
        if self.starting.load(Ordering::SeqCst) {
            "starting"
        } else if self.running.load(Ordering::SeqCst) {
            "running"
        } else {
            "stopped"
        }
    }

    /// Start the server if needed. Returns the shell's path.
    fn start(&self) -> Result<PathBuf, String> {
        let mut server = lock(&self.server);
        let tool = packs::tool("mongodb").ok_or("MongoDB is not installed. Get it on the Packs screen.")?;
        // <pack>/bin/mongod.exe and <pack>/shell/bin/mongosh.exe
        let pack = tool.exe.ancestors().nth(2).ok_or("MongoDB's folder is damaged.")?;
        let shell = pack.join("shell").join("bin").join("mongosh.exe");
        if let Some(running) = server.as_mut() {
            if matches!(running.child.try_wait(), Ok(None)) {
                return Ok(shell);
            }
            *server = None;
            self.running.store(false, Ordering::SeqCst);
        }
        if packs::changing() {
            return Err("Wait for the current pack task to finish.".into());
        }
        if missing_avx() {
            return Err("This PC's processor has no AVX instructions, so MongoDB cannot run on it.".into());
        }
        if TcpStream::connect((Ipv4Addr::LOCALHOST, PORT)).is_ok() {
            return Err(format!("Another program is using port {PORT}, which MongoDB needs."));
        }

        self.starting.store(true, Ordering::SeqCst);
        let started = launch(&tool.exe);
        self.starting.store(false, Ordering::SeqCst);
        *server = Some(started?);
        self.running.store(true, Ordering::SeqCst);
        Ok(shell)
    }

    /// Shut down cleanly, or end it if that takes too long.
    pub fn stop(&self) {
        self.cancel();
        let mut server = lock(&self.server);
        let Some(mut running) = server.take() else { return };
        ask_to_stop(running.child.id());
        let deadline = Instant::now() + Duration::from_secs(15);
        while matches!(running.child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(100));
        }
        running.job.kill();
        let _ = running.child.wait();
        self.running.store(false, Ordering::SeqCst);
    }

    /// End the user's script. The server drops the work of a client that has gone.
    pub fn cancel(&self) {
        if let Some(job) = lock(&self.shell).as_ref() {
            self.cancelled.store(true, Ordering::SeqCst);
            job.kill();
        }
    }

    /// Called now and then. Stops the server once nothing has used it for a while.
    pub fn sleep_if_idle(&self) {
        if !self.running.load(Ordering::SeqCst) || lock(&self.used).is_some_and(|used| used.elapsed() < IDLE) {
            return;
        }
        // Busy running a script
        let Ok(_busy) = self.busy.try_lock() else { return };
        // The user's own programs may be connected too
        let others = "print('@@quadra@@' + db.getSiblingDB('admin').aggregate([\
             { $currentOp: { allUsers: true, idleConnections: true } },\
             { $match: { 'clientMetadata.driver': { $exists: true }, appName: { $ne: 'quadra' } } }]).toArray().length)";
        let count = self.start().and_then(|shell| self.shell_run(&shell, "admin", others, false));
        if count.is_ok_and(|output| output.out.lines().any(|line| line.starts_with(MARK) && !line.ends_with("@0"))) {
            *lock(&self.used) = Some(Instant::now());
            return;
        }
        self.stop();
    }

    /// Run one file in the shell and wait for it.
    fn shell_run(&self, shell: &Path, database: &str, script: &str, can_stop: bool) -> Result<Output, String> {
        let failed = |error: io::Error| format!("Could not run the MongoDB shell: {error}");
        let data = paths::app_dir().join("data");
        // The shell's settings and files, kept out of the Windows user folders
        let home = data.join("mongosh");
        let settings = home.join("mongodb").join("mongosh");
        fs::create_dir_all(&settings).map_err(failed)?;
        let quiet = r#"{"enableTelemetry":false,"disableLogging":true,"updateURL":""}"#;
        fs::write(settings.join("config"), quiet).map_err(failed)?;
        // Its own name each time: the sidebar may ask while a script is still running
        static RUNS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let file = home.join(format!("run{}.js", RUNS.fetch_add(1, Ordering::SeqCst)));
        fs::write(&file, script).map_err(failed)?;

        let url = format!("mongodb://127.0.0.1:{PORT}/?directConnection=true&serverSelectionTimeoutMS=10000&appName=quadra");
        let spawned = Command::new(shell)
            .arg(url)
            .args(["--quiet", "--norc", "--file"])
            .arg(&file)
            .envs(["APPDATA", "LOCALAPPDATA", "USERPROFILE"].map(|name| (name, &home)))
            .env("QUADRA_DB", database)
            .current_dir(&home)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        let mut child = spawned.map_err(failed)?;

        // In a job of its own, so it ends with Stop, or if Quadra crashes
        let job = Arc::new(Job::new().ok_or("Could not run the MongoDB shell.")?);
        if !job.add(&child) {
            let _ = child.kill();
            return Err("Could not run the MongoDB shell.".into());
        }
        if can_stop {
            self.cancelled.store(false, Ordering::SeqCst);
            *lock(&self.shell) = Some(job.clone());
        }
        let errors = child.stderr.take().map(|pipe| thread::spawn(move || read_capped(pipe)));
        let out = child.stdout.take().map(read_capped).unwrap_or_default();
        let ok = child.wait().is_ok_and(|status| status.success());
        let err = errors.and_then(|thread| thread.join().ok()).unwrap_or_default();
        if can_stop {
            *lock(&self.shell) = None;
        }
        let _ = fs::remove_file(file);
        Ok(Output { out, err, ok })
    }

    fn run(&self, database: &str, script: &str, first_line: usize) -> Result<MongoReport, String> {
        let _busy = lock(&self.busy);
        let shell = self.start()?;
        *lock(&self.used) = Some(Instant::now());
        let started = Instant::now();
        self.cancelled.store(false, Ordering::SeqCst);

        let marked = format!(
            "{PREAMBLE}try {{\n{}\n}} catch (error) {{ __quadra.fail(error) }}\n__quadra.end();\n",
            mongo_script::mark(script)
        );
        let mut output = self.shell_run(&shell, database, &marked, true)?;
        // Nothing of ours came out, so the shell could not read the file at all
        let unread = |output: &Output| !output.ok && !output.out.contains(MARK);
        let mut plain = false;
        if unread(&output) && !self.cancelled.load(Ordering::SeqCst) {
            // Run it as typed, for the shell's own words and the right column
            plain = true;
            let script = format!("{PREAMBLE}{script}\n__quadra.end();\n");
            output = self.shell_run(&shell, database, &script, true)?;
        }

        let stopped = self.cancelled.load(Ordering::SeqCst);
        let mut report = if unread(&output) && !stopped {
            let (text, line) = shell_error(&output, PREAMBLE.lines().count());
            let message = Message::new(first_line + line, String::new(), text, false);
            MongoReport { messages: vec![message], failed: true, database: database.to_string(), ..Default::default() }
        } else {
            report(if plain { "" } else { script }, first_line, &output, stopped)
        };
        report.ms = started.elapsed().as_millis() as u64;
        // A script that was stopped never got to say which database it was in
        if report.database.is_empty() {
            report.database = database.to_string();
        }
        *lock(&self.kept) = report.results.iter().map(|result| result.docs.clone()).collect();
        *lock(&self.used) = Some(Instant::now());
        Ok(report)
    }

    /// Load a practice database, replacing one of the same name.
    pub fn practice(&self, name: &str) -> Result<String, String> {
        let report = self.run(name, practice(name)?, 1)?;
        match report.messages.into_iter().find(|message| !message.ok) {
            Some(failure) => Err(format!("Could not load it: {}", failure.text)),
            None => Ok(name.to_string()),
        }
    }
}

fn practice(name: &str) -> Result<&'static str, String> {
    match name {
        "library" => Ok(include_str!("practice/library.mongodb.js")),
        "hospital" => Ok(include_str!("practice/hospital.mongodb.js")),
        "online_shop" => Ok(include_str!("practice/online_shop.mongodb.js")),
        _ => Err("There is no such practice database.".into()),
    }
}

fn read_capped(mut from: impl Read) -> String {
    let mut bytes = Vec::new();
    let _ = (&mut from).take(OUTPUT_LIMIT).read_to_end(&mut bytes);
    // The rest still has to be read, or the shell would wait for it forever
    let _ = io::copy(&mut from, &mut io::sink());
    String::from_utf8_lossy(&bytes).into_owned()
}

/// The message and line of an error the shell printed itself, such as bad syntax.
/// `above` is how many lines came before the user's script.
fn shell_error(output: &Output, above: usize) -> (String, usize) {
    let text = format!("{}\n{}", output.err, output.out);
    let line = text.lines().find(|line| line.contains("Error")).or_else(|| text.lines().find(|line| !line.is_empty()));
    let line = line.unwrap_or("The shell stopped without saying why.").trim();
    // "SyntaxError: Unexpected token (12:4)"
    let at = line.rsplit_once(" (").and_then(|(message, place)| {
        let number: usize = place.strip_suffix(')')?.split_once(':')?.0.parse().ok()?;
        Some((message, number.saturating_sub(above + 1)))
    });
    at.map_or_else(|| (line.to_string(), 0), |(message, line)| (message.to_string(), line))
}

fn plural(count: u64, word: &str) -> String {
    format!("{count} {word}{}", if count == 1 { "" } else { "s" })
}

/// One line that says what a result was.
fn summary(result: &Documents) -> String {
    if result.found {
        let word = if result.docs.iter().all(Value::is_object) { "document" } else { "result" };
        let more = if result.more { "more than " } else { "" };
        return format!("{more}{}", plural(result.docs.len() as u64, word));
    }
    let Some(value) = result.docs.first() else { return "Done".into() };
    let count = |name: &str| value.get(name).and_then(Value::as_u64);
    if let Some(ids) = value.get("insertedIds").and_then(Value::as_object) {
        format!("{} inserted", plural(ids.len() as u64, "document"))
    } else if let Some(matched) = count("matchedCount") {
        let added = count("upsertedCount").filter(|&added| added > 0);
        let added = added.map_or_else(String::new, |added| format!(", {added} added"));
        format!("{matched} matched, {} changed{added}", count("modifiedCount").unwrap_or(0))
    } else if let Some(deleted) = count("deletedCount") {
        format!("{} deleted", plural(deleted, "document"))
    } else if value.get("insertedId").is_some() {
        "1 document inserted".into()
    } else {
        match value {
            Value::Null => "Nothing found".into(),
            Value::String(text) => text.clone(),
            Value::Object(_) => "1 document".into(),
            other => other.to_string(),
        }
    }
}

/// Turn what the shell printed into the messages and results of each statement.
fn report(script: &str, first_line: usize, output: &Output, stopped: bool) -> MongoReport {
    let statements = mongo_script::split(script);
    let mut report = MongoReport::default();
    // Printed text and results of the statement now running
    let (mut printed, mut said) = (Vec::new(), Vec::new());
    let mut running: Option<usize> = None;
    let mut failure = None;
    let mut finished = false;

    let finish = |report: &mut MongoReport, index: Option<usize>, parts: Vec<String>, ok: bool| {
        let statement = index.and_then(|index| statements.get(index));
        let line = statement.map_or(first_line, |statement| first_line + statement.line - 1);
        let first = statement.and_then(|statement| statement.text.lines().next()).unwrap_or_default();
        let text = if parts.is_empty() { "Done".to_string() } else { parts.join("\n") };
        if statement.is_some() && ok {
            report.ran += 1;
        }
        if !ok || report.messages.len() < LISTED_STATEMENTS {
            report.messages.push(Message::new(line, first.chars().take(80).collect(), text, ok));
        }
    };

    for line in output.out.lines() {
        let data = line.strip_prefix(MARK).and_then(|json| serde_json::from_str::<Value>(json).ok());
        let Some(mut data) = data else {
            printed.push(line.to_string());
            continue;
        };
        if let Some(index) = data.get("at").and_then(Value::as_u64) {
            if running.is_some() || !printed.is_empty() {
                let parts = printed.drain(..).chain(said.drain(..)).collect();
                finish(&mut report, running, parts, true);
            }
            running = Some(index as usize);
        } else if let Some(error) = data.get("error").and_then(Value::as_str) {
            failure = Some(error.to_string());
        } else if let Some(docs) = data.get_mut("docs").and_then(Value::as_array_mut) {
            let docs = std::mem::take(docs);
            let flag = |name: &str| data.get(name).and_then(Value::as_bool).unwrap_or(false);
            let result = Documents { more: flag("more"), found: flag("found"), docs };
            said.push(summary(&result));
            if report.results.len() == LISTED_RESULTS {
                report.results.remove(0);
            }
            report.results.push(result);
        } else {
            finished = true;
            report.database = data["database"].as_str().unwrap_or_default().to_string();
            report.databases = strings(&data["databases"]);
            report.collections = data["collections"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|found| Collection {
                    name: found["name"].as_str().unwrap_or_default().to_string(),
                    count: found["count"].as_u64(),
                })
                .collect();
        }
    }

    if stopped {
        failure = Some("Stopped.".into());
    } else if !finished && failure.is_none() {
        failure = Some(shell_error(output, 0).0);
    }
    let mut parts: Vec<String> = printed.into_iter().chain(said).collect();
    match failure {
        Some(error) => {
            report.failed = true;
            parts.push(error);
            finish(&mut report, running, parts, false);
        }
        None if running.is_some() || !parts.is_empty() => finish(&mut report, running, parts, true),
        None => {}
    }
    report
}

fn strings(list: &Value) -> Vec<String> {
    list.as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string).collect()
}

/// The event MongoDB on Windows waits on to shut down cleanly.
fn ask_to_stop(process: u32) {
    let name: Vec<u16> = format!("Global\\Mongo_{process}").encode_utf16().chain([0]).collect();
    // SAFETY: a terminated name, and the handle is closed once
    unsafe {
        let event = OpenEventW(EVENT_MODIFY_STATE, 0, name.as_ptr());
        if !event.is_null() {
            SetEvent(event);
            CloseHandle(event);
        }
    }
}

/// Start the server process and wait until it answers.
fn launch(server: &Path) -> Result<Server, String> {
    let data = data_dir();
    let log = data.with_file_name("mongodb.log");
    fs::create_dir_all(&data).map_err(|error| format!("Could not prepare MongoDB: {error}"))?;
    // Otherwise every start keeps the old log under a new name
    let _ = fs::remove_file(&log);

    let child = Command::new(server)
        .arg("--dbpath")
        .arg(&data)
        .arg("--logpath")
        .arg(&log)
        .args(["--bind_ip", "127.0.0.1", "--port", &PORT.to_string()])
        // Small enough for an 8 GB laptop, and no diagnostic files
        .args(["--wiredTigerCacheSizeGB", "0.25", "--setParameter", "diagnosticDataCollectionEnabled=false"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|error| format!("Could not start MongoDB: {error}"))?;

    let job = Job::new().ok_or("Could not start MongoDB.")?;
    let mut server = Server { child, job };
    if !server.job.add(&server.child) {
        let _ = server.child.kill();
        return Err("Could not start MongoDB.".into());
    }

    let deadline = Instant::now() + Duration::from_secs(90);
    loop {
        if TcpStream::connect((Ipv4Addr::LOCALHOST, PORT)).is_ok() {
            return Ok(server);
        }
        let exited = server.child.try_wait().ok().flatten();
        if exited.is_some() || Instant::now() > deadline {
            server.job.kill();
            // STATUS_DLL_NOT_FOUND
            if exited.and_then(|status| status.code()) == Some(0xC000_0135_u32 as i32) {
                return Err("MongoDB needs the Microsoft Visual C++ Redistributable, which this PC lacks.".into());
            }
            return Err(format!("MongoDB did not start. {}", log_error(&fs::read_to_string(&log).unwrap_or_default())));
        }
        thread::sleep(Duration::from_millis(200));
    }
}

/// The first serious entry of the server's log, which is one JSON object a line.
fn log_error(log: &str) -> String {
    let entry = log
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .find(|entry| matches!(entry["s"].as_str(), Some("E" | "F")));
    let Some(entry) = entry else { return "It did not answer.".into() };
    let message = entry["msg"].as_str().unwrap_or_default();
    match entry["attr"]["error"].as_str() {
        Some(detail) => format!("{message}: {detail}"),
        None => message.to_string(),
    }
}

#[tauri::command(async)]
pub fn mongo_run(
    mongo: State<'_, MongoDb>,
    database: String,
    script: String,
    first_line: usize,
) -> Result<MongoReport, String> {
    mongo.run(&database, &script, first_line)
}

/// The databases and collections, for the sidebar. Kept results are left alone.
#[tauri::command(async)]
pub fn mongo_browse(mongo: State<'_, MongoDb>, database: String) -> Result<MongoReport, String> {
    let shell = mongo.start()?;
    *lock(&mongo.used) = Some(Instant::now());
    let output = mongo.shell_run(&shell, &database, &format!("{PREAMBLE}__quadra.end();\n"), false)?;
    if !output.ok {
        return Err(shell_error(&output, 0).0);
    }
    Ok(report("", 1, &output, false))
}

#[tauri::command(async)]
pub fn mongo_practice(mongo: State<'_, MongoDb>, name: String) -> Result<String, String> {
    mongo.practice(&name)
}

#[tauri::command(async)]
pub fn mongo_export(mongo: State<'_, MongoDb>, result: usize, path: String) -> Result<(), String> {
    let kept = lock(&mongo.kept);
    let docs = kept.get(result).ok_or("Run the query again, then export.")?;
    let text = serde_json::to_string_pretty(docs).map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| format!("Could not save the file: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(lines: &[&str]) -> Output {
        Output { out: lines.join("\n"), err: String::new(), ok: true }
    }

    #[test]
    fn each_statement_gets_its_own_message_and_result() {
        let script = "const x = 1\nprint(x)\ndb.a.find()\ndb.a.drop(";
        let shown = report(
            script,
            10,
            &output(&[
                r#"@@quadra@@{"at":0}"#,
                r#"@@quadra@@{"at":1}"#,
                "1",
                r#"@@quadra@@{"at":2}"#,
                r#"@@quadra@@{"statement":2,"docs":[{"b":1,"a":2}],"more":false,"found":true}"#,
                r#"@@quadra@@{"at":3}"#,
                r#"@@quadra@@{"statement":3,"error":"nope"}"#,
                r#"@@quadra@@{"database":"uni","databases":["uni"],"collections":[{"name":"a","count":1}]}"#,
            ]),
            false,
        );
        let messages: Vec<(usize, &str, bool)> =
            shown.messages.iter().map(|m| (m.line, m.text.as_str(), m.ok)).collect();
        assert_eq!(messages, [(10, "Done", true), (11, "1", true), (12, "1 document", true), (13, "nope", false)]);
        assert!(shown.failed && shown.ran == 3 && shown.database == "uni");
        // Fields stay in the order the database gave them
        assert_eq!(shown.results[0].docs[0].to_string(), r#"{"b":1,"a":2}"#);
    }

    #[test]
    fn writes_are_summed_up() {
        let one = |value: &str| summary(&Documents { docs: vec![serde_json::from_str(value).unwrap()], more: false, found: false });
        assert_eq!(one(r#"{"acknowledged":true,"insertedIds":{"0":1,"1":2}}"#), "2 documents inserted");
        assert_eq!(one(r#"{"insertedId":null,"matchedCount":2,"modifiedCount":1,"upsertedCount":0}"#), "2 matched, 1 changed");
        assert_eq!(one(r#"{"acknowledged":true,"deletedCount":1}"#), "1 document deleted");
        assert_eq!(one("null"), "Nothing found");
        assert_eq!(one("5"), "5");
    }

    #[test]
    fn reads_the_line_of_a_syntax_error() {
        let at = |text: &str| shell_error(&output(&[text]), 40);
        assert_eq!(at("SyntaxError: Unexpected token (44:3)\n> 44 |"), ("SyntaxError: Unexpected token".into(), 3));
        assert_eq!(at("MongoServerError: bad (thing)"), ("MongoServerError: bad (thing)".into(), 0));
    }
}
