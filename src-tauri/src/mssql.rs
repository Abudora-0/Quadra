//! SQL Server, connect only: a server the user already has, reached through the
//! ODBC drivers Windows already ships. Nothing is installed or started.

use crate::data::{Failure, Field, Outcome, Rows, Table};
use odbc_api::handles::{Record, SqlResult, SqlText, Statement, StatementImpl};
use odbc_api::sys::{HStmt, SQLCancel};
use odbc_api::{environment, Connection, ConnectionOptions, Cursor, CursorImpl, DataType, ResultSetMetadata};
use serde::Deserialize;
use std::sync::{Mutex, MutexGuard, PoisonError};
use tauri::State;

/// Newest first. The last one is old but part of every Windows.
const DRIVERS: [&str; 3] = ["ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server", "SQL Server"];

/// What the user types to reach their server.
#[derive(Deserialize)]
pub struct Login {
    server: String,
    /// Sign in as the Windows user, with no password
    windows: bool,
    user: String,
    password: String,
    /// Accept a certificate the server made for itself, as local servers do
    trust: bool,
}

#[derive(Default)]
pub struct Mssql {
    /// The connection string, in memory only, as it can hold the password
    login: Mutex<Option<String>>,
    /// One connection, so USE and temporary tables last between runs
    session: Mutex<Option<Connection<'static>>>,
    /// The statement being run, for Stop
    running: Mutex<Option<usize>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A value in braces, so it cannot add settings of its own.
fn braced(value: &str) -> String {
    format!("{{{}}}", value.replace('}', "}}"))
}

fn connection_string(login: &Login, driver: &str) -> String {
    let mut text = format!("Driver={};Server={};APP=Quadra;", braced(driver), braced(login.server.trim()));
    if login.windows {
        text += "Trusted_Connection=yes;";
    } else {
        text += &format!("Uid={};Pwd={};", braced(&login.user), braced(&login.password));
    }
    // The old driver has no certificate settings
    if driver != "SQL Server" {
        let trust = if login.trust { "yes" } else { "no" };
        text += &format!("Encrypt=yes;TrustServerCertificate={trust};");
    }
    text
}

fn driver() -> Result<&'static str, String> {
    let installed = environment().and_then(|environment| environment.drivers()).map_err(|error| readable(&error))?;
    DRIVERS
        .into_iter()
        .find(|name| installed.iter().any(|driver| driver.description == *name))
        .ok_or_else(|| "Windows has no ODBC driver for SQL Server.".into())
}

fn open(text: &str) -> Result<Connection<'static>, String> {
    let options = ConnectionOptions { login_timeout_sec: Some(10), ..Default::default() };
    environment()
        .and_then(|environment| environment.connect_with_connection_string(text, options))
        .map_err(|error| format!("Could not connect to SQL Server. {}", readable(&error)))
}

/// The server's own words, without the names of the layers they came through.
fn message_of(record: &Record) -> String {
    let text = String::from_utf16_lossy(&record.message);
    let mut rest = text.as_str();
    while rest.starts_with('[') {
        let Some(end) = rest.find(']') else { break };
        rest = &rest[end + 1..];
    }
    rest.to_string()
}

fn readable(error: &odbc_api::Error) -> String {
    match error {
        odbc_api::Error::Diagnostics { record, .. } => message_of(record),
        other => other.to_string(),
    }
}

fn failure(error: odbc_api::Error) -> Failure {
    Failure { message: readable(&error), line: 0 }
}

impl Mssql {
    /// Returns the server's version.
    pub fn connect(&self, login: &Login) -> Result<String, String> {
        if login.server.trim().is_empty() {
            return Err("Enter the server's name.".into());
        }
        let text = connection_string(login, driver()?);
        let connection = open(&text)?;
        let version = "SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(40))";
        let version = first_column(&connection, version)?.into_iter().next().unwrap_or_default();
        *lock(&self.session) = Some(connection);
        *lock(&self.login) = Some(text);
        Ok(version)
    }

    pub fn disconnect(&self) {
        *lock(&self.login) = None;
        *lock(&self.session) = None;
    }

    pub fn connected(&self) -> bool {
        lock(&self.login).is_some()
    }

    /// The connection, opened again if it was lost.
    pub fn session(&self) -> Result<MutexGuard<'_, Option<Connection<'static>>>, String> {
        let mut session = lock(&self.session);
        if session.as_ref().is_none_or(|connection| connection.is_dead().unwrap_or(true)) {
            let text = lock(&self.login).clone().ok_or("Not connected to SQL Server.")?;
            *session = Some(open(&text)?);
        }
        Ok(session)
    }

    /// Run one batch and collect everything it gives back.
    pub fn execute(&self, connection: &Connection, batch: &str) -> Result<Vec<Outcome>, Failure> {
        let mut statement = connection.preallocate().map_err(failure)?.into_handle();
        *lock(&self.running) = Some(statement.as_sys().0 as usize);
        let outcomes = drain(&mut statement, batch);
        // Before the statement is freed, so Stop never reaches a freed one
        *lock(&self.running) = None;
        outcomes
    }

    pub fn cancel(&self) {
        let running = lock(&self.running);
        if let Some(statement) = *running {
            // SAFETY: the statement is alive while `running` is locked, and ODBC
            // allows cancelling it from another thread
            let _ = unsafe { SQLCancel(HStmt(statement as *mut _)) };
        }
    }
}

/// A batch can answer many times: a count or a table for each statement in it,
/// and errors only when their turn comes. All of it is read, so none is lost.
fn drain(statement: &mut StatementImpl, batch: &str) -> Result<Vec<Outcome>, Failure> {
    let mut outcomes = Vec::new();
    let mut failed: Option<Failure> = None;
    let mut errors = 0;
    // SAFETY: no parameters or column buffers are bound to the statement
    let mut state = unsafe { statement.exec_direct(&SqlText::new(batch)) };
    loop {
        match state {
            SqlResult::Success(()) | SqlResult::SuccessWithInfo(()) | SqlResult::NoData => {
                if matches!(state, SqlResult::SuccessWithInfo(())) {
                    outcomes.extend(printed(statement));
                }
                if let Err(error) = read(statement, &mut outcomes) {
                    failed.get_or_insert(failure(error));
                }
            }
            SqlResult::Error { .. } => {
                failed.get_or_insert_with(|| Failure { message: first_error(statement), line: 0 });
                errors += 1;
                // After a Stop every further call fails as well
                if errors > 50 {
                    break;
                }
            }
            _ => break,
        }
        // SAFETY: as above
        state = unsafe { statement.more_results() };
        if state == SqlResult::NoData {
            break;
        }
    }
    match failed {
        Some(failure) => Err(failure),
        None => Ok(outcomes),
    }
}

fn records<'a>(statement: &'a StatementImpl<'_>) -> impl Iterator<Item = Record> + 'a {
    (1..100).map_while(|number| {
        let mut record = Record::with_capacity(512);
        record.fill_from(statement, number).then_some(record)
    })
}

/// State 01000 is what PRINT and RAISERROR below level 11 come back as.
fn printed(statement: &StatementImpl) -> Vec<Outcome> {
    records(statement)
        // 5701 and 5703 only say that USE changed the database or the language
        .filter(|record| record.state.as_str() == "01000" && ![5701, 5703].contains(&record.native_error))
        .map(|record| Outcome::Note(message_of(&record)))
        .collect()
}

fn first_error(statement: &StatementImpl) -> String {
    let record = records(statement).find(|record| !record.state.as_str().starts_with("01"));
    match record {
        Some(record) if record.native_error > 0 => format!("Msg {}: {}", record.native_error, message_of(&record)),
        Some(record) => message_of(&record),
        None => "SQL Server gave no reason.".into(),
    }
}

/// The answer the statement is on: a table, or how many rows were changed.
fn read(statement: &mut StatementImpl, outcomes: &mut Vec<Outcome>) -> Result<(), odbc_api::Error> {
    let width = statement.num_result_cols().into_result(statement)?;
    if width == 0 {
        // -1 means there is nothing to count, as after CREATE TABLE
        let changed = statement.row_count().into_result(statement)?;
        outcomes.extend(u64::try_from(changed).ok().map(Outcome::Changed));
        return Ok(());
    }

    // SAFETY: the statement has a result set open, and into_stmt below keeps it open
    let mut cursor = unsafe { CursorImpl::new(statement.as_stmt_ref()) };
    let rows = read_rows(&mut cursor, width as u16);
    // Dropping the cursor would throw away the answers after this one
    cursor.into_stmt();
    outcomes.push(Outcome::Rows(rows?));
    Ok(())
}

fn read_rows(cursor: &mut impl Cursor, width: u16) -> Result<Rows, odbc_api::Error> {
    let mut names = Vec::new();
    let mut kinds = Vec::new();
    for column in 1..=width {
        let name = cursor.col_name(column)?;
        names.push(if name.is_empty() { "(no name)".into() } else { name });
        kinds.push(cursor.col_data_type(column)?);
    }
    let mut rows = Rows::new(names.into_iter());
    for (i, kind) in kinds.iter().enumerate() {
        rows.columns[i].numeric = is_number(kind);
    }

    let mut buffer = Vec::new();
    while let Some(mut row) = cursor.next_row()? {
        let mut cells = Vec::with_capacity(width.into());
        for (i, kind) in kinds.iter().enumerate() {
            buffer.clear();
            let value = row.get_wide_text(i as u16 + 1, &mut buffer)?.then(|| String::from_utf16_lossy(&buffer));
            let binary = matches!(kind, DataType::Binary { .. } | DataType::Varbinary { .. } | DataType::LongVarbinary { .. });
            cells.push(value.map(|text| if binary { format!("0x{text}") } else { text }));
        }
        if !rows.push(cells) {
            break;
        }
    }
    Ok(rows)
}

fn is_number(kind: &DataType) -> bool {
    matches!(
        kind,
        DataType::Integer
            | DataType::SmallInt
            | DataType::TinyInt
            | DataType::BigInt
            | DataType::Decimal { .. }
            | DataType::Numeric { .. }
            | DataType::Float { .. }
            | DataType::Real
            | DataType::Double
    )
}

/// The rows of a query of Quadra's own, as text. NULL becomes empty.
fn query(connection: &Connection, sql: &str) -> Result<Vec<Vec<String>>, String> {
    let read = || -> Result<Vec<Vec<String>>, odbc_api::Error> {
        let mut found = Vec::new();
        let Some(mut cursor) = connection.execute(sql, (), None)? else { return Ok(found) };
        let width = cursor.num_result_cols()? as u16;
        let mut buffer = Vec::new();
        while let Some(mut row) = cursor.next_row()? {
            let mut cells = Vec::with_capacity(width.into());
            for column in 1..=width {
                buffer.clear();
                row.get_wide_text(column, &mut buffer)?;
                cells.push(String::from_utf16_lossy(&buffer));
            }
            found.push(cells);
        }
        Ok(found)
    };
    read().map_err(|error| readable(&error))
}

fn first_column(connection: &Connection, sql: &str) -> Result<Vec<String>, String> {
    Ok(query(connection, sql)?.into_iter().filter_map(|row| row.into_iter().next()).collect())
}

/// A name in brackets, whatever it contains.
pub fn quoted(name: &str) -> String {
    format!("[{}]", name.replace(']', "]]"))
}

pub fn current_database(connection: &Connection) -> Option<String> {
    first_column(connection, "SELECT DB_NAME()").ok()?.into_iter().next()
}

/// The user's own databases, and the one in use even if it is a system one.
pub fn databases(connection: &Connection) -> Result<Vec<String>, String> {
    first_column(
        connection,
        "SELECT name FROM sys.databases WHERE state = 0 AND HAS_DBACCESS(name) = 1 \
         AND (database_id > 4 OR name = DB_NAME()) ORDER BY name",
    )
}

/// Tables of the current database, named "schema.table" outside the usual dbo.
pub fn schema(connection: &Connection) -> Result<Vec<Table>, String> {
    let columns = query(
        connection,
        "SELECT CASE s.name WHEN 'dbo' THEN o.name ELSE s.name + '.' + o.name END, o.type, c.name, t.name, \
           CASE WHEN EXISTS (SELECT 1 FROM sys.indexes i \
             JOIN sys.index_columns k ON k.object_id = i.object_id AND k.index_id = i.index_id \
             WHERE i.is_primary_key = 1 AND k.object_id = c.object_id AND k.column_id = c.column_id) \
           THEN 'pk' ELSE '' END, \
           (SELECT TOP 1 CASE rs.name WHEN 'dbo' THEN r.name ELSE rs.name + '.' + r.name END + '.' + rc.name \
             FROM sys.foreign_key_columns f \
             JOIN sys.objects r ON r.object_id = f.referenced_object_id \
             JOIN sys.schemas rs ON rs.schema_id = r.schema_id \
             JOIN sys.columns rc ON rc.object_id = f.referenced_object_id AND rc.column_id = f.referenced_column_id \
             WHERE f.parent_object_id = c.object_id AND f.parent_column_id = c.column_id) \
         FROM sys.objects o \
         JOIN sys.schemas s ON s.schema_id = o.schema_id \
         JOIN sys.columns c ON c.object_id = o.object_id \
         JOIN sys.types t ON t.user_type_id = c.user_type_id \
         WHERE o.type IN ('U', 'V') AND o.is_ms_shipped = 0 \
         ORDER BY s.name, o.name, c.column_id",
    )?;

    let mut tables: Vec<Table> = Vec::new();
    for row in columns {
        let Ok([table, kind, column, data_type, key, points_to]) = <[String; 6]>::try_from(row) else { continue };
        if tables.last().is_none_or(|last| last.name != table) {
            // The type is padded to two characters
            tables.push(Table { name: table, view: kind.trim() == "V", columns: Vec::new() });
        }
        let field = Field {
            name: column,
            kind: data_type,
            pk: key == "pk",
            fk: (!points_to.is_empty()).then_some(points_to),
        };
        if let Some(table) = tables.last_mut() {
            table.columns.push(field);
        }
    }
    Ok(tables)
}

#[tauri::command(async)]
pub fn mssql_connect(mssql: State<'_, Mssql>, login: Login) -> Result<String, String> {
    mssql.connect(&login)
}

#[tauri::command(async)]
pub fn mssql_disconnect(mssql: State<'_, Mssql>) {
    mssql.disconnect();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn login(windows: bool) -> Login {
        Login {
            server: " .\\SQLEXPRESS ".into(),
            windows,
            user: "sa".into(),
            password: "a;b}c".into(),
            trust: true,
        }
    }

    #[test]
    fn typed_values_cannot_add_settings() {
        assert_eq!(
            connection_string(&login(false), "ODBC Driver 18 for SQL Server"),
            "Driver={ODBC Driver 18 for SQL Server};Server={.\\SQLEXPRESS};APP=Quadra;Uid={sa};Pwd={a;b}}c};\
             Encrypt=yes;TrustServerCertificate=yes;"
        );
        assert_eq!(
            connection_string(&login(true), "SQL Server"),
            "Driver={SQL Server};Server={.\\SQLEXPRESS};APP=Quadra;Trusted_Connection=yes;"
        );
    }

    #[test]
    fn an_unreachable_server_is_explained() {
        let mssql = Mssql::default();
        let mut nowhere = login(true);
        nowhere.server = "127.0.0.1,9".into();
        let error = mssql.connect(&nowhere).unwrap_err();
        assert!(error.starts_with("Could not connect to SQL Server. ") && !error.contains("[Microsoft]"), "{error}");
        assert!(!mssql.connected());
    }
}
