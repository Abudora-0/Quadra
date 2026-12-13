//! The MySQL side: a MariaDB server from the pack, run only while it is wanted.
//!
//! It starts on first use, stops after ten idle minutes and when Quadra closes.
//! The job object ends it even if Quadra crashes.

use crate::data::{Failure, Field, Outcome, Rows, Table};
use crate::packs;
use crate::paths;
use crate::runner::{Job, CREATE_NO_WINDOW};
use mysql::consts::ColumnType;
use mysql::prelude::Queryable;
use mysql::{Conn, OptsBuilder, Value};
use std::fs;
use std::net::{Ipv4Addr, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

pub const PORT: u16 = 3307;
const IDLE: Duration = Duration::from_secs(10 * 60);

struct Server {
    child: Child,
    job: Job,
}

#[derive(Default)]
pub struct MariaDb {
    server: Mutex<Option<Server>>,
    /// One connection, so USE, variables and temporary tables last between runs
    session: Mutex<Option<Conn>>,
    used: Mutex<Option<Instant>>,
    starting: AtomicBool,
    /// Mirrors `server`, so asking for the status never waits for a start or stop
    running: AtomicBool,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The databases live apart from the pack, so removing it keeps them.
fn data_dir() -> PathBuf {
    paths::app_dir().join("data").join("mariadb")
}

fn options() -> OptsBuilder {
    OptsBuilder::new()
        .ip_or_hostname(Some("127.0.0.1"))
        .tcp_port(PORT)
        .user(Some("root"))
        .prefer_socket(false)
        .tcp_connect_timeout(Some(Duration::from_secs(5)))
}

pub fn connect() -> mysql::Result<Conn> {
    Conn::new(options())
}

impl MariaDb {
    pub fn status(&self) -> &'static str {
        if self.starting.load(Ordering::SeqCst) {
            "starting"
        } else if self.running.load(Ordering::SeqCst) {
            "running"
        } else {
            "stopped"
        }
    }

    /// A connection to the running server, which is started if needed.
    pub fn session(&self) -> Result<MutexGuard<'_, Option<Conn>>, String> {
        let mut session = lock(&self.session);
        self.start()?;
        *lock(&self.used) = Some(Instant::now());
        if session.as_mut().map_or(true, |connection| connection.ping().is_err()) {
            *session = Some(connect().map_err(|error| format!("Could not connect to MariaDB: {error}"))?);
        }
        Ok(session)
    }

    fn start(&self) -> Result<(), String> {
        let mut server = lock(&self.server);
        if let Some(running) = server.as_mut() {
            if matches!(running.child.try_wait(), Ok(None)) {
                return Ok(());
            }
            *server = None;
            self.running.store(false, Ordering::SeqCst);
        }
        if packs::changing() {
            return Err("Wait for the current pack task to finish.".into());
        }
        let tool = packs::tool("mariadb").ok_or("MariaDB is not installed. Get it on the Packs screen.")?;
        if TcpStream::connect((Ipv4Addr::LOCALHOST, PORT)).is_ok() {
            return Err(format!("Another program is using port {PORT}, which MariaDB needs."));
        }

        self.starting.store(true, Ordering::SeqCst);
        let started = launch(&tool.exe);
        self.starting.store(false, Ordering::SeqCst);
        *server = Some(started?);
        self.running.store(true, Ordering::SeqCst);
        Ok(())
    }

    /// Shut down cleanly, or end it if that takes too long.
    pub fn stop(&self) {
        let mut server = lock(&self.server);
        let Some(mut running) = server.take() else { return };
        if let Ok(mut connection) = connect() {
            let _ = connection.query_drop("SHUTDOWN");
        }
        let deadline = Instant::now() + Duration::from_secs(15);
        while matches!(running.child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(100));
        }
        running.job.kill();
        let _ = running.child.wait();
        self.running.store(false, Ordering::SeqCst);
    }

    /// Called now and then. Stops the server once nothing has used it for a while.
    pub fn sleep_if_idle(&self) {
        if !self.running.load(Ordering::SeqCst) || lock(&self.used).is_some_and(|used| used.elapsed() < IDLE) {
            return;
        }
        // Busy running a query
        let Ok(mut session) = self.session.try_lock() else { return };
        // The user's own programs may be connected too
        if session.as_mut().is_some_and(|connection| others_connected(connection)) {
            *lock(&self.used) = Some(Instant::now());
            return;
        }
        *session = None;
        self.stop();
    }
}

fn others_connected(connection: &mut Conn) -> bool {
    let count = "SELECT COUNT(*) FROM information_schema.PROCESSLIST \
                 WHERE ID <> CONNECTION_ID() AND USER <> 'system user' AND COMMAND <> 'Daemon'";
    matches!(connection.query_first::<u64, _>(count), Ok(Some(others)) if others > 0)
}

/// Start the server process and wait until it answers.
fn launch(server: &Path) -> Result<Server, String> {
    let data = data_dir();
    let temp = data.with_file_name("mariadb-temp");
    let log = data.with_file_name("mariadb.log");
    fs::create_dir_all(&temp).map_err(|error| format!("Could not prepare MariaDB: {error}"))?;
    if !data.join("mysql").is_dir() {
        create_system_tables(server, &data, &temp)?;
    }
    let _ = fs::remove_file(&log);

    let path = |name: &str, value: &Path| format!("--{name}={}", value.display());
    let child = Command::new(server)
        // Must come first: no settings from any other MySQL on this PC
        .arg("--no-defaults")
        .arg(path("datadir", &data))
        .arg(path("tmpdir", &temp))
        .arg(path("log-error", &log))
        .arg(path("pid-file", &data.join("quadra.pid")))
        .arg(format!("--port={PORT}"))
        .args(["--bind-address=127.0.0.1", "--skip-name-resolve"])
        // Small enough for an 8 GB laptop
        .args(["--performance-schema=OFF", "--innodb-buffer-pool-size=64M"])
        .args(["--innodb-log-file-size=24M", "--key-buffer-size=8M"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|error| format!("Could not start MariaDB: {error}"))?;

    let job = Job::new().ok_or("Could not start MariaDB.")?;
    let mut server = Server { child, job };
    if !server.job.add(&server.child) {
        let _ = server.child.kill();
        return Err("Could not start MariaDB.".into());
    }

    let deadline = Instant::now() + Duration::from_secs(90);
    loop {
        if connect().is_ok() {
            return Ok(server);
        }
        if !matches!(server.child.try_wait(), Ok(None)) || Instant::now() > deadline {
            server.job.kill();
            let text = fs::read_to_string(&log).unwrap_or_default();
            let reason = text.lines().find(|line| line.contains("[ERROR]")).unwrap_or("It did not answer.");
            return Err(format!("MariaDB did not start. {reason}"));
        }
        thread::sleep(Duration::from_millis(200));
    }
}

/// First run only. Built under another name, so a half made folder is never used.
fn create_system_tables(server: &Path, data: &Path, temp: &Path) -> Result<(), String> {
    let fresh = data.with_file_name("mariadb-new");
    let _ = fs::remove_dir_all(&fresh);
    let output = Command::new(server.with_file_name("mariadb-install-db.exe"))
        .arg(format!("--datadir={}", fresh.display()))
        .envs([("TEMP", temp), ("TMP", temp)])
        .stdin(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| format!("Could not set up MariaDB: {error}"))?;
    if !output.status.success() {
        let text = String::from_utf8_lossy(&output.stdout) + String::from_utf8_lossy(&output.stderr);
        let reason = text.lines().filter(|line| !line.trim().is_empty()).last().unwrap_or_default();
        return Err(format!("Could not set up MariaDB. {reason}"));
    }
    let _ = fs::remove_dir_all(data);
    fs::rename(&fresh, data).map_err(|error| format!("Could not set up MariaDB: {error}"))
}

/// A name in backticks, whatever it contains.
pub fn quoted(name: &str) -> String {
    format!("`{}`", name.replace('`', "``"))
}

pub fn databases(connection: &mut Conn) -> mysql::Result<Vec<String>> {
    let system = ["information_schema", "mysql", "performance_schema", "sys"];
    let all: Vec<String> = connection.query("SHOW DATABASES")?;
    Ok(all.into_iter().filter(|name| !system.contains(&name.as_str())).collect())
}

pub fn execute(connection: &mut Conn, statement: &str) -> Result<Vec<Outcome>, Failure> {
    run(connection, statement).map_err(|error| match error {
        mysql::Error::MySqlError(error) => {
            // Syntax errors end with "at line N", counted within the statement
            let line = error.message.rsplit_once(" at line ").and_then(|(_, n)| n.parse::<usize>().ok());
            Failure {
                message: format!("Error {}: {}", error.code, error.message),
                line: line.map_or(0, |n| n.saturating_sub(1)),
            }
        }
        other => Failure { message: other.to_string(), line: 0 },
    })
}

fn run(connection: &mut Conn, statement: &str) -> mysql::Result<Vec<Outcome>> {
    let mut outcomes = Vec::new();
    let mut result = connection.query_iter(statement)?;
    // CALL can return several result sets
    while let Some(set) = result.iter() {
        let columns = set.columns();
        let columns = columns.as_ref();
        if columns.is_empty() {
            let changed = set.affected_rows();
            set.for_each(drop);
            outcomes.push(Outcome::Changed(changed));
            continue;
        }

        let mut rows = Rows::new(columns.iter().map(|column| column.name_str().into_owned()));
        for (i, column) in columns.iter().enumerate() {
            rows.columns[i].numeric = is_number(column.column_type());
        }
        // Character set 63 means raw bytes rather than text
        let binary: Vec<bool> = columns
            .iter()
            .map(|column| {
                use ColumnType::*;
                let bytes = matches!(
                    column.column_type(),
                    MYSQL_TYPE_BLOB | MYSQL_TYPE_TINY_BLOB | MYSQL_TYPE_MEDIUM_BLOB | MYSQL_TYPE_LONG_BLOB
                        | MYSQL_TYPE_STRING | MYSQL_TYPE_VAR_STRING | MYSQL_TYPE_BIT | MYSQL_TYPE_GEOMETRY
                );
                bytes && column.character_set() == 63
            })
            .collect();

        let mut full = false;
        // The rest of a huge result still has to be read off the connection
        for row in set {
            let row = row?;
            if full {
                continue;
            }
            let cells = row.unwrap().into_iter().zip(&binary).map(|(value, &binary)| match value {
                Value::NULL => None,
                Value::Bytes(bytes) if binary => Some(format!("<{} bytes>", bytes.len())),
                Value::Bytes(bytes) => Some(String::from_utf8_lossy(&bytes).into_owned()),
                other => Some(other.as_sql(true)),
            });
            full = !rows.push(cells.collect());
        }
        outcomes.push(Outcome::Rows(rows));
    }
    Ok(outcomes)
}

fn is_number(kind: ColumnType) -> bool {
    use ColumnType::*;
    matches!(
        kind,
        MYSQL_TYPE_DECIMAL | MYSQL_TYPE_NEWDECIMAL | MYSQL_TYPE_TINY | MYSQL_TYPE_SHORT | MYSQL_TYPE_LONG
            | MYSQL_TYPE_LONGLONG | MYSQL_TYPE_INT24 | MYSQL_TYPE_FLOAT | MYSQL_TYPE_DOUBLE | MYSQL_TYPE_YEAR
    )
}

pub fn schema(connection: &mut Conn, database: &str) -> mysql::Result<Vec<Table>> {
    let mut tables: Vec<Table> = connection.exec_map(
        "SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME",
        (database,),
        |(name, kind): (String, String)| Table { name, view: kind == "VIEW", columns: Vec::new() },
    )?;
    let links: Vec<(String, String, String, String)> = connection.exec(
        "SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME \
         FROM information_schema.KEY_COLUMN_USAGE \
         WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL",
        (database,),
    )?;
    let columns: Vec<(String, String, String, String)> = connection.exec(
        "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_KEY FROM information_schema.COLUMNS \
         WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION",
        (database,),
    )?;
    for (table, column, kind, key) in columns {
        let fk = links
            .iter()
            .find(|link| link.0 == table && link.1 == column)
            .map(|link| format!("{}.{}", link.2, link.3));
        if let Some(found) = tables.iter_mut().find(|found| found.name == table) {
            found.columns.push(Field { name: column, kind, pk: key == "PRI", fk });
        }
    }
    Ok(tables)
}
