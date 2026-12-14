//! Cuts a MongoDB shell script into statements and marks each one, so the shell
//! can say which result belongs to which line. Lines are never added or removed,
//! so the shell's own line numbers stay true.

pub struct Statement<'a> {
    pub text: &'a str,
    /// Where it starts in the script, counting from 1
    pub line: usize,
    /// Byte offset of `text` in the script
    start: usize,
}

/// The first word of statements that have no value to show
const NO_VALUE: [&str; 17] = [
    "async", "break", "class", "const", "continue", "do", "for", "function", "if", "let", "return",
    "switch", "throw", "try", "var", "while", "{",
];

pub fn split(script: &str) -> Vec<Statement<'_>> {
    let bytes = script.as_bytes();
    let mut found = Vec::new();
    // First and one past the last byte of the statement being read, comments left out
    let mut current: Option<(usize, usize)> = None;
    let mut depth = 0usize;
    let mut i = 0;

    let mut push = |range: Option<(usize, usize)>| {
        if let Some((start, end)) = range {
            let line = script[..start].matches('\n').count() + 1;
            found.push(Statement { text: &script[start..end], line, start });
        }
    };

    while i < bytes.len() {
        let rest = &bytes[i..];
        if rest.starts_with(b"//") {
            i += rest.iter().position(|&b| b == b'\n').unwrap_or(rest.len());
            continue;
        }
        if rest.starts_with(b"/*") {
            i += script[i + 2..].find("*/").map_or(rest.len(), |at| at + 4);
            continue;
        }
        let byte = rest[0];
        if byte == b'\n' {
            if depth == 0 && current.is_some_and(|(start, end)| ends_here(&script[start..end], &script[i..])) {
                push(current.take());
            }
            i += 1;
            continue;
        }
        if byte == b';' && depth == 0 {
            push(current.take());
            i += 1;
            continue;
        }
        if byte.is_ascii_whitespace() {
            i += 1;
            continue;
        }

        let before = current.map(|(start, end)| &script[start..end]);
        let next = match byte {
            b'\'' | b'"' | b'`' => quoted_end(bytes, i),
            b'/' if regex_may_start(before) => regex_end(bytes, i),
            _ => {
                match byte {
                    b'(' | b'[' | b'{' => depth += 1,
                    b')' | b']' | b'}' => depth = depth.saturating_sub(1),
                    _ => {}
                }
                i + 1
            }
        };
        // A multi-byte character moves on one byte at a time, so the end stays on a boundary
        current = Some((current.map_or(i, |(start, _)| start), next));
        i = next;
    }
    push(current);
    found
}

/// Whether a line break after `text` ends the statement, given what follows it.
fn ends_here(text: &str, after: &str) -> bool {
    let after = skip_blank(after);
    // "a\n  .sort()" and "{ }\nelse" carry on
    let carries_on = after.starts_with(['.', ',', ')', ']', '?', ':', '&', '|', '=', '+', '*', '%'])
        || ["else", "catch", "finally"].iter().any(|word| first_word(after) == *word);
    // "a =\n 1" and "if (x)\n run()" are not finished
    let unfinished = !text.ends_with("++")
        && !text.ends_with("--")
        && text.ends_with(['=', '+', '-', '*', '/', '%', '&', '|', '^', '!', '<', '>', '?', ':', ',', '.'])
        || matches!(first_word(text), "if" | "for" | "while") && text.ends_with(')')
        || text.ends_with("else")
        || text == "do";
    !carries_on && !unfinished
}

fn skip_blank(mut text: &str) -> &str {
    loop {
        text = text.trim_start();
        let skip = match text.get(..2) {
            Some("//") => text.find('\n').unwrap_or(text.len()),
            Some("/*") => text.find("*/").map_or(text.len(), |at| at + 2),
            _ => return text,
        };
        text = &text[skip..];
    }
}

fn first_word(text: &str) -> &str {
    if text.starts_with('{') {
        return "{";
    }
    let end = text.find(|c: char| !c.is_ascii_alphanumeric() && c != '_' && c != '$');
    &text[..end.unwrap_or(text.len())]
}

/// One past the closing quote, or the end of the script.
fn quoted_end(bytes: &[u8], open: usize) -> usize {
    let mut i = open + 1;
    while i < bytes.len() && bytes[i] != bytes[open] {
        i += if bytes[i] == b'\\' { 2 } else { 1 };
    }
    (i + 1).min(bytes.len())
}

/// A slash after a value divides it, anywhere else it starts a regular expression.
fn regex_may_start(before: Option<&str>) -> bool {
    before.is_none_or(|text| {
        text.ends_with(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*'])
            || text.ends_with("return")
    })
}

fn regex_end(bytes: &[u8], open: usize) -> usize {
    let mut i = open + 1;
    let mut class = false;
    while i < bytes.len() && bytes[i] != b'\n' {
        match bytes[i] {
            b'\\' => i += 1,
            b'[' => class = true,
            b']' => class = false,
            b'/' if !class => return i + 1,
            _ => {}
        }
        i += 1;
    }
    // No closing slash, so it was a division after all
    open + 1
}

/// The script with every statement marked. `show` and `use` are commands of the
/// interactive shell, so they are written out as the calls they stand for.
pub fn mark(script: &str) -> String {
    let mut out = String::new();
    let mut done = 0;
    for (index, statement) in split(script).iter().enumerate() {
        out += &script[done..statement.start];
        done = statement.start + statement.text.len();

        let at = format!("__quadra.at({index});");
        let text = command(statement.text);
        let text = text.as_deref().unwrap_or(statement.text);
        if NO_VALUE.contains(&first_word(text)) {
            out += &format!("{at}{text}");
        } else {
            out += &format!("{at}__quadra.show({text})");
        }
        // Without one, the next line could be read as part of this statement
        if !script[done..].starts_with(';') && !text.ends_with('}') {
            out.push(';');
        }
    }
    out += &script[done..];
    out
}

fn command(text: &str) -> Option<String> {
    let mut words = text.split_whitespace();
    let (command, name, more) = (words.next()?, words.next()?, words.next());
    match (command, name, more) {
        ("use", name, None) if name.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-') => {
            Some(format!("__quadra.use(\"{name}\")"))
        }
        ("show", "collections" | "tables", None) => Some("db.getCollectionNames()".into()),
        ("show", "dbs" | "databases", None) => Some("__quadra.databases()".into()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(script: &str) -> Vec<(usize, &str)> {
        split(script).iter().map(|s| (s.line, s.text)).collect()
    }

    #[test]
    fn splits_at_line_breaks_and_semicolons() {
        let script = "// a; b\ndb.a.find() // note\ndb.b.find(); x = 1\n\n  db.c.insertOne({\n    s: \";\\\"\",\n  })";
        assert_eq!(
            parts(script),
            [(2, "db.a.find()"), (3, "db.b.find()"), (3, "x = 1"), (5, "db.c.insertOne({\n    s: \";\\\"\",\n  })")]
        );
    }

    #[test]
    fn keeps_chains_and_blocks_together() {
        let chain = "db.a.find()\n  // newest first\n  .sort({ n: -1 })\n  .limit(2)";
        assert_eq!(parts(chain), [(1, chain)]);
        let branch = "if (x > 1)\n  print(x)\nelse {\n  print(0)\n}";
        assert_eq!(parts(branch), [(1, branch)]);
        assert_eq!(parts("const n =\n  4\nn++\nn / 2"), [(1, "const n =\n  4"), (3, "n++"), (4, "n / 2")]);
    }

    #[test]
    fn brackets_inside_a_regular_expression_do_not_count() {
        assert_eq!(parts("db.a.find({ n: /^\\(a;[)]/i })\nx"), [(1, "db.a.find({ n: /^\\(a;[)]/i })"), (2, "x")]);
        assert_eq!(parts("a = 4 / 2; b"), [(1, "a = 4 / 2"), (1, "b")]);
        assert_eq!(parts("'héllo ✓ ☺'"), [(1, "'héllo ✓ ☺'")]);
    }

    #[test]
    fn marking_keeps_every_line_where_it_was() {
        assert_eq!(
            mark("const a = 1\ndb.a.find() // all\nuse shop\nshow collections;"),
            "__quadra.at(0);const a = 1;\n__quadra.at(1);__quadra.show(db.a.find()); // all\n\
             __quadra.at(2);__quadra.show(__quadra.use(\"shop\"));\n\
             __quadra.at(3);__quadra.show(db.getCollectionNames());"
        );
        assert_eq!(mark("// nothing\n"), "// nothing\n");
    }
}
