//! Cuts a script into statements, so each one can report its own result and line.

use rusqlite::ffi;
use std::ffi::CString;

#[derive(Clone, Copy, PartialEq)]
pub enum Dialect {
    Sqlite,
    MariaDb,
    /// Sends whole batches, which a line saying GO ends
    SqlServer,
}

pub struct Statement<'a> {
    pub text: &'a str,
    /// Where it starts in the script, counting from 1
    pub line: usize,
}

pub fn split(script: &str, dialect: Dialect) -> Vec<Statement<'_>> {
    let maria = dialect == Dialect::MariaDb;
    let server = dialect == Dialect::SqlServer;
    let bytes = script.as_bytes();
    let mut found = Vec::new();
    // Ends a statement. MariaDB scripts can change it for procedures.
    let mut delimiter = ";";
    // First byte of the statement being read, comments before it left out
    let mut start: Option<usize> = None;
    let (mut i, mut counted, mut line) = (0, 0, 1);

    let mut push = |from: usize, to: usize| {
        line += script[counted..from].matches('\n').count();
        counted = from;
        found.push(Statement { text: script[from..to].trim_end(), line });
    };

    while i < bytes.len() {
        let rest = &bytes[i..];
        let line_end = || rest.iter().position(|&b| b == b'\n').unwrap_or(rest.len());

        // "DELIMITER $$" is a command for the client, the server never sees it
        if maria && start.is_none() && rest.len() > 10 && rest[..9].eq_ignore_ascii_case(b"delimiter") {
            if rest[9] == b' ' || rest[9] == b'\t' {
                let end = line_end();
                if let Some(next) = script[i + 9..i + end].split_whitespace().next() {
                    delimiter = next;
                }
                i += end;
                continue;
            }
        }

        if server && go_line(&script[..i], &script[i..]) {
            if let Some(from) = start.take() {
                push(from, i);
            }
            i += line_end();
            continue;
        }

        // MariaDB only takes "--" as a comment when a space follows it
        let dashes = rest.starts_with(b"--") && (!maria || rest.get(2).map_or(true, |b| b.is_ascii_whitespace()));
        if dashes || (maria && rest[0] == b'#') {
            i += line_end();
            continue;
        }
        if rest.starts_with(b"/*") {
            // MariaDB runs what is inside /*! */
            if maria && (rest.starts_with(b"/*!") || rest.starts_with(b"/*M!")) {
                start.get_or_insert(i);
            }
            i += script[i + 2..].find("*/").map_or(rest.len(), |at| at + 4);
            continue;
        }

        if !server && rest.starts_with(delimiter.as_bytes()) {
            let after = i + delimiter.len();
            // A trigger has semicolons inside it, which SQLite itself can tell apart
            if maria || start.map_or(true, |from| complete(&script[from..after])) {
                if let Some(from) = start.take() {
                    push(from, if maria { i } else { after });
                }
                i = after;
                continue;
            }
        }

        let byte = rest[0];
        if !byte.is_ascii_whitespace() {
            start.get_or_insert(i);
        }
        let close = match byte {
            b'\'' | b'"' => byte,
            // A backtick means nothing to SQL Server
            b'`' if !server => byte,
            b'[' if !maria => b']',
            _ => {
                i += 1;
                continue;
            }
        };
        // Skip over the quoted text. A doubled quote simply opens it again.
        i += 1;
        while i < bytes.len() && bytes[i] != close {
            i += if maria && close != b'`' && bytes[i] == b'\\' { 2 } else { 1 };
        }
        i += 1;
    }

    if let Some(from) = start {
        push(from, script.len());
    }
    found
}

/// GO on a line of its own, which SQL Server's own tools treat as the end of a batch.
fn go_line(before: &str, from: &str) -> bool {
    let starts_line = before.rsplit('\n').next().is_some_and(|line| line.trim().is_empty());
    let line = from.lines().next().unwrap_or_default();
    let after = line.get(2..).unwrap_or_default().trim();
    starts_line
        && line.get(..2).is_some_and(|word| word.eq_ignore_ascii_case("go"))
        && (after.is_empty() || after == ";" || after.starts_with("--"))
}

/// True when SQLite sees a whole statement rather than part of one.
fn complete(text: &str) -> bool {
    let Ok(text) = CString::new(text) else { return true };
    // SAFETY: a valid C string, which SQLite only reads
    unsafe { ffi::sqlite3_complete(text.as_ptr()) != 0 }
}

/// The first word, which tells what kind of statement it is.
pub fn keyword(statement: &str) -> String {
    statement.chars().take_while(char::is_ascii_alphabetic).collect::<String>().to_ascii_uppercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(script: &str, dialect: Dialect) -> Vec<(usize, &str)> {
        split(script, dialect).iter().map(|s| (s.line, s.text)).collect()
    }

    #[test]
    fn splits_around_quotes_and_comments() {
        let script = "-- a; b\nSELECT ';' AS \"x;y\"; /* ; */\n\nSELECT 'it''s; fine';\n;\nSELECT 3";
        assert_eq!(
            parts(script, Dialect::Sqlite),
            [(2, "SELECT ';' AS \"x;y\";"), (4, "SELECT 'it''s; fine';"), (6, "SELECT 3")]
        );
        assert_eq!(
            parts("SELECT 'a\\'; b'; # c;\nSELECT 2;", Dialect::MariaDb),
            [(1, "SELECT 'a\\'; b'"), (2, "SELECT 2")]
        );
        assert_eq!(parts("-- only a note\n", Dialect::MariaDb), []);
    }

    #[test]
    fn sql_server_scripts_split_only_at_go() {
        let script = "CREATE TABLE t (n int);\nINSERT t VALUES (1);\ngo\n\nSELECT 'a\nGO\n' AS [x\nGO\n];\n  GO -- done\nGOTO here;";
        assert_eq!(
            parts(script, Dialect::SqlServer),
            [
                (1, "CREATE TABLE t (n int);\nINSERT t VALUES (1);"),
                (5, "SELECT 'a\nGO\n' AS [x\nGO\n];"),
                (11, "GOTO here;")
            ]
        );
    }

    #[test]
    fn keeps_triggers_and_procedures_whole() {
        let trigger = "CREATE TRIGGER t AFTER INSERT ON a BEGIN\n  UPDATE b SET n = 1;\n  DELETE FROM c;\nEND;";
        assert_eq!(parts(trigger, Dialect::Sqlite), [(1, trigger)]);

        let script = "DELIMITER $$\nCREATE PROCEDURE p()\nBEGIN\n  SELECT 1;\nEND$$\nDELIMITER ;\nCALL p();";
        assert_eq!(
            parts(script, Dialect::MariaDb),
            [(2, "CREATE PROCEDURE p()\nBEGIN\n  SELECT 1;\nEND"), (7, "CALL p()")]
        );
    }
}
