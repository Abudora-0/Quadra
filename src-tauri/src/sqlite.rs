//! SQLite, built into Quadra. A database is a .db file in the project.

use crate::data::{Failure, Field, Outcome, Rows, Table};
use crate::paths::inside;
use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use std::time::Duration;

/// Opened for each run and closed after it, so the file can be renamed or deleted.
pub fn open(root: &str, database: &str) -> Result<Connection, String> {
    let file = inside(root, database)?;
    let flags = OpenFlags::default() - OpenFlags::SQLITE_OPEN_CREATE;
    let connection = Connection::open_with_flags(file, flags)
        .map_err(|error| format!("Could not open {database}: {error}"))?;
    prepare(&connection).map_err(|error| format!("Could not open {database}: {error}"))?;
    Ok(connection)
}

pub fn prepare(connection: &Connection) -> rusqlite::Result<()> {
    // Another program may be using the file for a moment
    connection.busy_timeout(Duration::from_secs(3))?;
    // Off by default in SQLite, which would let practice data break its own rules
    connection.pragma_update(None, "foreign_keys", true)
}

pub fn execute(connection: &Connection, statement: &str) -> Result<Vec<Outcome>, Failure> {
    run(connection, statement).map_err(|error| match error {
        rusqlite::Error::SqlInputError { msg, sql, offset, .. } => Failure {
            message: msg,
            line: sql.get(..offset.max(0) as usize).map_or(0, |before| before.matches('\n').count()),
        },
        other => Failure { message: other.to_string(), line: 0 },
    })
}

fn run(connection: &Connection, sql: &str) -> rusqlite::Result<Vec<Outcome>> {
    let mut statement = connection.prepare(sql)?;
    let width = statement.column_count();
    if width == 0 {
        let before = connection.total_changes();
        statement.raw_execute()?;
        return Ok(vec![Outcome::Changed(connection.total_changes() - before)]);
    }

    let mut result = Rows::new(statement.column_names().map(str::to_string));
    let mut rows = statement.raw_query();
    while let Some(row) = rows.next()? {
        let mut cells = Vec::with_capacity(width);
        for i in 0..width {
            let value = row.get_ref(i)?;
            if matches!(value, ValueRef::Text(_) | ValueRef::Blob(_)) {
                result.columns[i].numeric = false;
            }
            cells.push(match value {
                ValueRef::Null => None,
                ValueRef::Integer(n) => Some(n.to_string()),
                // Debug keeps the ".0" that tells a real number from a whole one
                ValueRef::Real(n) => Some(format!("{n:?}")),
                ValueRef::Text(text) => Some(String::from_utf8_lossy(text).into_owned()),
                ValueRef::Blob(blob) => Some(format!("<{} bytes>", blob.len())),
            });
        }
        if !result.push(cells) {
            break;
        }
    }
    Ok(vec![Outcome::Rows(result)])
}

pub fn schema(connection: &Connection) -> rusqlite::Result<Vec<Table>> {
    let mut list = connection.prepare(
        "SELECT name, type FROM sqlite_schema \
         WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )?;
    let mut columns = connection.prepare("SELECT name, type, pk FROM pragma_table_info(?1)")?;
    let mut keys = connection.prepare("SELECT \"from\", \"table\", \"to\" FROM pragma_foreign_key_list(?1)")?;

    let names = list
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)? == "view")))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut tables = Vec::new();
    for (name, view) in names {
        let links = keys
            .query_map([&name], |row| {
                let target: Option<String> = row.get(2)?;
                let table: String = row.get(1)?;
                let target = target.map_or(table.clone(), |column| format!("{table}.{column}"));
                Ok((row.get::<_, String>(0)?, target))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        // A view over a dropped table cannot list its columns, the rest still should show
        let fields = columns
            .query_map([&name], |row| {
                let column: String = row.get(0)?;
                Ok(Field {
                    fk: links.iter().find(|(from, _)| *from == column).map(|(_, to)| to.clone()),
                    name: column,
                    kind: row.get::<_, String>(1)?.to_lowercase(),
                    pk: row.get::<_, i64>(2)? > 0,
                })
            })
            .and_then(Iterator::collect)
            .unwrap_or_default();
        tables.push(Table { name, view, columns: fields });
    }
    Ok(tables)
}
