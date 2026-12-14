//! The Data screen: running SQL, reading the schema and loading practice databases.

use crate::mariadb::{self, MariaDb};
use crate::mongo::MongoDb;
use crate::mssql::{self, Mssql};
use crate::paths::{self, inside};
use crate::sql::{self, Dialect};
use crate::sqlite;
use mysql::prelude::Queryable;
use rusqlite::{Connection, InterruptHandle};
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Instant;
use tauri::State;

/// Rows kept for CSV export, and the memory they may take
const KEPT_ROWS: usize = 100_000;
const KEPT_BYTES: usize = 32 * 1024 * 1024;
/// Rows and characters per cell sent to the grid
const SHOWN_ROWS: usize = 1000;
const SHOWN_CHARS: usize = 500;
/// A long import should not list thousands of lines
const LISTED_STATEMENTS: usize = 200;
const LISTED_RESULTS: usize = 20;
const MAX_IMPORT_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Sqlite,
    Mysql,
    Mssql,
}

#[derive(Clone, Serialize)]
pub struct Column {
    name: String,
    /// Numbers are lined up on the right
    pub numeric: bool,
}

pub struct Rows {
    pub columns: Vec<Column>,
    rows: Vec<Vec<Option<String>>>,
    bytes: usize,
    /// There were more than we keep
    truncated: bool,
}

impl Rows {
    pub fn new(names: impl Iterator<Item = String>) -> Rows {
        let columns = names.map(|name| Column { name, numeric: true }).collect();
        Rows { columns, rows: Vec::new(), bytes: 0, truncated: false }
    }

    /// False once no more rows should be read.
    pub fn push(&mut self, row: Vec<Option<String>>) -> bool {
        if self.rows.len() == KEPT_ROWS || self.bytes >= KEPT_BYTES {
            self.truncated = true;
            return false;
        }
        self.bytes += row.iter().flatten().map(String::len).sum::<usize>() + 16 * row.len();
        self.rows.push(row);
        true
    }
}

pub enum Outcome {
    Rows(Rows),
    /// Rows changed by a statement that returns none
    Changed(u64),
    /// Something the server printed
    Note(String),
}

pub struct Failure {
    pub message: String,
    /// Lines below the start of the statement
    pub line: usize,
}

#[derive(Serialize)]
pub struct Field {
    pub name: String,
    pub kind: String,
    pub pk: bool,
    /// "table.column" this one points to
    pub fk: Option<String>,
}

#[derive(Serialize)]
pub struct Table {
    pub name: String,
    pub view: bool,
    pub columns: Vec<Field>,
}

#[derive(Serialize)]
pub struct Message {
    pub line: usize,
    pub statement: String,
    pub text: String,
    pub ok: bool,
}

impl Message {
    pub fn new(line: usize, statement: String, text: String, ok: bool) -> Message {
        Message { line, statement, text, ok }
    }
}

#[derive(Serialize)]
struct ResultView {
    columns: Vec<Column>,
    rows: Vec<Vec<Option<String>>>,
    total: usize,
    truncated: bool,
}

#[derive(Default, Serialize)]
pub struct Report {
    messages: Vec<Message>,
    results: Vec<ResultView>,
    /// Statements that ran, which can be more than are listed
    ran: usize,
    failed: bool,
    ms: u64,
    /// The database in use afterwards on a server, as a script may switch it
    database: Option<String>,
}

enum Cancel {
    Sqlite(InterruptHandle),
    Mysql(u32),
    Mssql,
}

#[derive(Default)]
pub struct Data {
    /// Full results of the last run, in the order of Report.results
    kept: Mutex<Vec<Rows>>,
    cancel: Mutex<Option<Cancel>>,
    cancelled: AtomicBool,
}

impl Data {
    fn set_cancel(&self, cancel: Option<Cancel>) {
        if cancel.is_some() {
            self.cancelled.store(false, Ordering::SeqCst);
        }
        *self.cancel.lock().unwrap_or_else(PoisonError::into_inner) = cancel;
    }
}

fn plural(count: u64, word: &str) -> String {
    format!("{count} {word}{}", if count == 1 { "" } else { "s" })
}

fn view(rows: &Rows) -> ResultView {
    let shorten = |cell: &Option<String>| {
        cell.as_ref().map(|text| match text.char_indices().nth(SHOWN_CHARS) {
            Some((end, _)) => format!("{}...", &text[..end]),
            None => text.clone(),
        })
    };
    ResultView {
        columns: rows.columns.clone(),
        rows: rows.rows.iter().take(SHOWN_ROWS).map(|row| row.iter().map(shorten).collect()).collect(),
        total: rows.rows.len(),
        truncated: rows.truncated,
    }
}

/// Run statements in order and stop at the first that fails.
fn run_script(
    script: &str,
    dialect: Dialect,
    first_line: usize,
    cancelled: &AtomicBool,
    mut execute: impl FnMut(&str) -> Result<Vec<Outcome>, Failure>,
) -> (Report, Vec<Rows>) {
    let started = Instant::now();
    let mut report = Report::default();
    let mut kept: Vec<Rows> = Vec::new();

    for statement in sql::split(script, dialect) {
        let mut line = first_line + statement.line - 1;
        let summary: String = statement.text.lines().next().unwrap_or_default().chars().take(80).collect();
        let outcomes = if cancelled.load(Ordering::SeqCst) {
            Err(Failure { message: "Stopped.".into(), line: 0 })
        } else {
            execute(statement.text)
        };

        let (text, ok) = match outcomes {
            Ok(outcomes) => {
                report.ran += 1;
                let mut text = Vec::new();
                for outcome in outcomes {
                    match outcome {
                        Outcome::Rows(rows) => {
                            let more = if rows.truncated { "more than " } else { "" };
                            text.push(format!("{more}{}", plural(rows.rows.len() as u64, "row")));
                            if kept.len() == LISTED_RESULTS {
                                kept.remove(0);
                            }
                            kept.push(rows);
                        }
                        Outcome::Note(note) => text.push(note),
                        Outcome::Changed(count) => {
                            let counted = ["INSERT", "UPDATE", "DELETE", "REPLACE", "WITH"];
                            // SQL Server only counts what it changed
                            let server = dialect == Dialect::SqlServer;
                            text.push(if server || counted.contains(&sql::keyword(statement.text).as_str()) {
                                format!("{} changed", plural(count, "row"))
                            } else {
                                "Done".into()
                            });
                        }
                    }
                }
                if text.is_empty() {
                    text.push("Done".into());
                }
                // A procedure ends with an empty "done" after its results
                if text.len() > 1 {
                    text.retain(|part| part != "Done");
                }
                (text.join(", "), true)
            }
            Err(failure) => {
                line += failure.line;
                report.failed = true;
                let stopped = cancelled.load(Ordering::SeqCst);
                (if stopped { "Stopped.".into() } else { failure.message }, false)
            }
        };

        if !ok || report.messages.len() < LISTED_STATEMENTS {
            report.messages.push(Message { line, statement: summary, text, ok });
        }
        if !ok {
            break;
        }
    }

    report.results = kept.iter().map(view).collect();
    report.ms = started.elapsed().as_millis() as u64;
    (report, kept)
}

fn run_sqlite(data: &Data, connection: &Connection, script: &str, first_line: usize) -> (Report, Vec<Rows>) {
    data.set_cancel(Some(Cancel::Sqlite(connection.get_interrupt_handle())));
    let (mut report, kept) = run_script(script, Dialect::Sqlite, first_line, &data.cancelled, |statement| {
        sqlite::execute(connection, statement)
    });
    data.set_cancel(None);
    if !connection.is_autocommit() {
        report.messages.push(Message {
            line: first_line,
            statement: String::new(),
            text: "The open transaction was rolled back. Put COMMIT in the same run.".into(),
            ok: false,
        });
    }
    (report, kept)
}

fn run_mysql(
    data: &Data,
    maria: &MariaDb,
    database: &str,
    script: &str,
    first_line: usize,
) -> Result<(Report, Vec<Rows>), String> {
    let mut session = maria.session()?;
    let connection = session.as_mut().ok_or("MariaDB is not connected.")?;
    if !database.is_empty() {
        // It may have been dropped since it was picked
        let _ = connection.query_drop(format!("USE {}", mariadb::quoted(database)));
    }
    data.set_cancel(Some(Cancel::Mysql(connection.connection_id())));
    let (mut report, kept) = run_script(script, Dialect::MariaDb, first_line, &data.cancelled, |statement| {
        mariadb::execute(connection, statement)
    });
    data.set_cancel(None);
    report.database = connection.query_first::<Option<String>, _>("SELECT DATABASE()").ok().flatten().flatten();
    Ok((report, kept))
}

fn run_mssql(
    data: &Data,
    mssql: &Mssql,
    database: &str,
    script: &str,
    first_line: usize,
) -> Result<(Report, Vec<Rows>), String> {
    let session = mssql.session()?;
    let connection = session.as_ref().ok_or("Not connected to SQL Server.")?;
    if !database.is_empty() {
        // It may have been dropped since it was picked
        let _ = mssql.execute(connection, &format!("USE {}", mssql::quoted(database)));
    }
    data.set_cancel(Some(Cancel::Mssql));
    let (mut report, kept) = run_script(script, Dialect::SqlServer, first_line, &data.cancelled, |batch| {
        mssql.execute(connection, batch)
    });
    data.set_cancel(None);
    report.database = mssql::current_database(connection);
    Ok((report, kept))
}

/// SQLite runs inside Quadra, the other two are servers.
struct Servers<'a> {
    maria: &'a MariaDb,
    mssql: &'a Mssql,
}

fn run(
    data: &Data,
    servers: Servers,
    engine: Engine,
    root: &str,
    database: &str,
    script: &str,
    first_line: usize,
) -> Result<Report, String> {
    let (report, kept) = match engine {
        Engine::Sqlite => run_sqlite(data, &sqlite::open(root, database)?, script, first_line),
        Engine::Mysql => run_mysql(data, servers.maria, database, script, first_line)?,
        Engine::Mssql => run_mssql(data, servers.mssql, database, script, first_line)?,
    };
    *data.kept.lock().unwrap_or_else(PoisonError::into_inner) = kept;
    Ok(report)
}

#[tauri::command(async)]
pub fn db_run(
    data: State<'_, Data>,
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
    root: String,
    database: String,
    script: String,
    first_line: usize,
) -> Result<Report, String> {
    let servers = Servers { maria: &maria, mssql: &mssql };
    run(&data, servers, engine, &root, &database, &script, first_line)
}

#[tauri::command(async)]
pub fn db_import(
    data: State<'_, Data>,
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
    root: String,
    database: String,
    path: String,
) -> Result<Report, String> {
    let read = |error: std::io::Error| format!("Could not read the file: {error}");
    if fs::metadata(&path).map_err(read)?.len() > MAX_IMPORT_BYTES {
        return Err("This file is larger than 20 MB.".into());
    }
    let text = String::from_utf8(fs::read(&path).map_err(read)?)
        .map_err(|_| "This file is not UTF-8 text.".to_string())?;
    let script = text.strip_prefix('\u{feff}').unwrap_or(&text);
    match engine {
        Engine::Sqlite => {
            let connection = sqlite::open(&root, &database)?;
            // Waiting for the disk after every row would take minutes
            let _ = connection.pragma_update(None, "synchronous", false);
            let (report, kept) = run_sqlite(&data, &connection, script, 1);
            *data.kept.lock().unwrap_or_else(PoisonError::into_inner) = kept;
            Ok(report)
        }
        Engine::Mysql | Engine::Mssql => {
            let servers = Servers { maria: &maria, mssql: &mssql };
            run(&data, servers, engine, &root, &database, script, 1)
        }
    }
}

#[tauri::command(async)]
pub fn db_cancel(data: State<'_, Data>, mssql: State<'_, Mssql>, mongo: State<'_, MongoDb>) {
    data.cancelled.store(true, Ordering::SeqCst);
    mongo.cancel();
    let mysql = match &*data.cancel.lock().unwrap_or_else(PoisonError::into_inner) {
        Some(Cancel::Sqlite(handle)) => {
            handle.interrupt();
            None
        }
        Some(Cancel::Mysql(id)) => Some(*id),
        Some(Cancel::Mssql) => {
            mssql.cancel();
            None
        }
        None => None,
    };
    if let (Some(id), Ok(mut connection)) = (mysql, mariadb::connect()) {
        let _ = connection.query_drop(format!("KILL QUERY {id}"));
    }
}

/// For the sidebar's status dot.
#[tauri::command]
pub fn db_status(
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    mongo: State<'_, MongoDb>,
    engine: String,
) -> &'static str {
    match engine.as_str() {
        "mysql" => maria.status(),
        "mongodb" => mongo.status(),
        "mssql" if mssql.connected() => "running",
        _ => "stopped",
    }
}

#[tauri::command(async)]
pub fn db_databases(
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
) -> Result<Vec<String>, String> {
    if let Engine::Mssql = engine {
        return mssql::databases(mssql.session()?.as_ref().ok_or("Not connected to SQL Server.")?);
    }
    let mut session = maria.session()?;
    let connection = session.as_mut().ok_or("MariaDB is not connected.")?;
    mariadb::databases(connection).map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn db_create(
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
    name: String,
) -> Result<(), String> {
    if let Engine::Mssql = engine {
        let session = mssql.session()?;
        let connection = session.as_ref().ok_or("Not connected to SQL Server.")?;
        let create = format!("CREATE DATABASE {}", mssql::quoted(&name));
        return mssql.execute(connection, &create).map(drop).map_err(|failure| failure.message);
    }
    let mut session = maria.session()?;
    let connection = session.as_mut().ok_or("MariaDB is not connected.")?;
    connection
        .query_drop(format!("CREATE DATABASE {}", mariadb::quoted(&name)))
        .map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn db_schema(
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
    root: String,
    database: String,
) -> Result<Vec<Table>, String> {
    match engine {
        Engine::Sqlite => sqlite::schema(&sqlite::open(&root, &database)?).map_err(|error| error.to_string()),
        Engine::Mysql => {
            let mut session = maria.session()?;
            let connection = session.as_mut().ok_or("MariaDB is not connected.")?;
            mariadb::schema(connection, &database).map_err(|error| error.to_string())
        }
        Engine::Mssql => {
            let session = mssql.session()?;
            let connection = session.as_ref().ok_or("Not connected to SQL Server.")?;
            let switch = format!("USE {}", mssql::quoted(&database));
            mssql.execute(connection, &switch).map_err(|failure| failure.message)?;
            mssql::schema(connection)
        }
    }
}

/// The practice database's name, which is also its file name, and its script.
fn practice(name: &str) -> Result<&'static str, String> {
    match name {
        "library" => Ok(include_str!("practice/library.sql")),
        "hospital" => Ok(include_str!("practice/hospital.sql")),
        "online_shop" => Ok(include_str!("practice/online_shop.sql")),
        _ => Err("There is no such practice database.".into()),
    }
}

/// Create a practice database, replacing one of the same name. Returns what to open.
#[tauri::command(async)]
pub fn db_practice(
    data: State<'_, Data>,
    maria: State<'_, MariaDb>,
    mssql: State<'_, Mssql>,
    engine: Engine,
    root: String,
    name: String,
) -> Result<String, String> {
    let script = practice(&name)?;
    let failed = |report: Report| {
        let error = report.messages.into_iter().find(|message| !message.ok);
        error.map(|message| format!("Could not load it: {}", message.text))
    };
    let (database, report) = match engine {
        Engine::Sqlite => {
            let database = format!("{name}.db");
            let file = inside(&root, &database)?;
            // To the Recycle Bin, in case it held the user's own changes
            if file.exists() {
                trash::delete(&file).map_err(|error| format!("Could not replace {database}: {error}"))?;
            }
            fs::create_dir_all(paths::resolve_root(&root)).map_err(|error| error.to_string())?;
            let connection = Connection::open(&file).map_err(|error| error.to_string())?;
            sqlite::prepare(&connection).map_err(|error| error.to_string())?;
            let (report, _) = run_sqlite(&data, &connection, &format!("BEGIN;\n{script}\nCOMMIT;"), 1);
            (database, report)
        }
        Engine::Mysql => {
            let script = format!("DROP DATABASE IF EXISTS {name};\nCREATE DATABASE {name};\nUSE {name};\n{script}");
            let (report, _) = run_mysql(&data, &maria, "", &script, 1)?;
            (name, report)
        }
        Engine::Mssql => {
            let script = format!(
                "USE master;\nIF DB_ID('{name}') IS NOT NULL DROP DATABASE {name};\nCREATE DATABASE {name};\n\
                 GO\nUSE {name};\nGO\n{script}"
            );
            let (report, _) = run_mssql(&data, &mssql, "", &script, 1)?;
            (name, report)
        }
    };
    failed(report).map_or(Ok(database), Err)
}

/// Fields with commas, quotes or line breaks are quoted, as Excel expects.
fn csv(result: &Rows) -> String {
    let field = |text: &str| {
        if text.contains([',', '"', '\n', '\r']) {
            format!("\"{}\"", text.replace('"', "\"\""))
        } else {
            text.to_string()
        }
    };
    // The mark tells Excel the file is UTF-8
    let mut out = String::from('\u{feff}');
    let header: Vec<String> = result.columns.iter().map(|column| field(&column.name)).collect();
    out += &header.join(",");
    out += "\r\n";
    for row in &result.rows {
        let cells: Vec<String> = row.iter().map(|cell| cell.as_deref().map_or_else(String::new, field)).collect();
        out += &cells.join(",");
        out += "\r\n";
    }
    out
}

#[tauri::command(async)]
pub fn db_export(data: State<'_, Data>, result: usize, path: String) -> Result<(), String> {
    let kept = data.kept.lock().unwrap_or_else(PoisonError::into_inner);
    let rows = kept.get(result).ok_or("Run the query again, then export.")?;
    fs::write(path, csv(rows)).map_err(|error| format!("Could not save the file: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn database() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        sqlite::prepare(&connection).unwrap();
        connection
    }

    #[test]
    fn practice_databases_load_and_have_keys() {
        for name in ["library", "hospital", "online_shop"] {
            let connection = database();
            let (report, _) = run_sqlite(&Data::default(), &connection, practice(name).unwrap(), 1);
            assert!(!report.failed, "{name}: {}", report.messages.last().unwrap().text);
            let tables = sqlite::schema(&connection).unwrap();
            assert!(tables.len() >= 3, "{name}");
            assert!(tables.iter().any(|t| t.columns.iter().any(|c| c.fk.is_some())), "{name}");
        }
    }

    #[test]
    fn a_script_stops_at_the_first_error_and_names_its_line() {
        let script = "CREATE TABLE t (n INTEGER, s TEXT);\nINSERT INTO t VALUES (1, 'a'), (2, NULL);\n\
                      SELECT * FROM t;\nSELECT *\nFROM nowhere;\nSELECT 1;";
        let (report, kept) = run_sqlite(&Data::default(), &database(), script, 10);
        let messages: Vec<(usize, &str)> = report.messages.iter().map(|m| (m.line, m.text.as_str())).collect();
        assert_eq!(&messages[..3], [(10, "Done"), (11, "2 rows changed"), (12, "2 rows")]);
        assert!(report.failed && messages.len() == 4);
        // SQLite does not say where a table is missing, so it is the statement's first line
        assert_eq!(messages[3].0, 13, "{}", messages[3].1);
        assert!(report.results[0].columns[0].numeric && !report.results[0].columns[1].numeric);
        assert_eq!(kept[0].rows[1], [Some("2".into()), None]);
    }

    #[test]
    fn an_unknown_column_is_named_on_its_own_line() {
        let (report, _) = run_sqlite(&Data::default(), &database(), "SELECT 1,\n  nope;", 5);
        assert_eq!(report.messages[0].line, 6, "{}", report.messages[0].text);
    }

    #[test]
    fn csv_quotes_what_needs_it() {
        let mut rows = Rows::new(["a".to_string(), "b, c".to_string()].into_iter());
        rows.push(vec![Some("say \"hi\"".into()), None]);
        assert_eq!(csv(&rows), "\u{feff}a,\"b, c\"\r\n\"say \"\"hi\"\"\",\r\n");
    }
}
