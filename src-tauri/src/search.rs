//! Search in every text file of a project, for Ctrl+Shift+F.

use crate::files::{MAX_FILE_BYTES, SKIPPED};
use crate::paths::resolve_root;
use regex::RegexBuilder;
use serde::Serialize;
use std::fs;
use std::path::Path;

const MAX_HITS: usize = 500;
const MAX_FILES: usize = 5000;
/// Long lines are cut around the match so the list stays readable
const SHOWN_CHARS: usize = 160;

#[derive(Serialize)]
pub struct Hit {
    path: String,
    line: usize,
    column: usize,
    /// The line split around the match, so the list can mark it
    before: String,
    matched: String,
    after: String,
}

#[derive(Serialize)]
pub struct Found {
    hits: Vec<Hit>,
    files: usize,
    /// More matches exist than are listed
    more: bool,
}

#[tauri::command(async)]
pub fn search_files(root: String, query: String, case_sensitive: bool, whole_word: bool, regex: bool) -> Result<Found, String> {
    if query.is_empty() {
        return Ok(Found { hits: Vec::new(), files: 0, more: false });
    }
    let mut pattern = if regex { query } else { regex::escape(&query) };
    if whole_word {
        pattern = format!(r"\b(?:{pattern})\b");
    }
    let matcher = RegexBuilder::new(&pattern)
        .case_insensitive(!case_sensitive)
        .size_limit(1 << 20)
        .build()
        .map_err(|_| "That is not a valid pattern.".to_string())?;

    let dir = resolve_root(&root);
    if !dir.is_dir() {
        return Err("The project folder no longer exists.".into());
    }
    let mut found = Found { hits: Vec::new(), files: 0, more: false };
    let mut visited = 0;
    walk(&dir, "", &matcher, &mut found, &mut visited);
    Ok(found)
}

fn walk(dir: &Path, prefix: &str, matcher: &regex::Regex, found: &mut Found, visited: &mut usize) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = entries.flatten().collect();
    // Same order as the file tree: folders first, then by name
    entries.sort_by_key(|entry| (!entry.file_type().is_ok_and(|kind| kind.is_dir()), entry.file_name().to_string_lossy().to_lowercase()));
    for entry in entries {
        if found.more || *visited >= MAX_FILES {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let is_dir = entry.file_type().is_ok_and(|kind| kind.is_dir());
        if name.starts_with('.') || (is_dir && SKIPPED.contains(&name.as_str())) {
            continue;
        }
        let path = format!("{prefix}{name}");
        if is_dir {
            walk(&entry.path(), &format!("{path}/"), matcher, found, visited);
        } else {
            *visited += 1;
            search_file(&entry.path(), path, matcher, found);
        }
    }
}

fn search_file(file: &Path, path: String, matcher: &regex::Regex, found: &mut Found) {
    if fs::metadata(file).map_or(true, |meta| meta.len() > MAX_FILE_BYTES) {
        return;
    }
    let Ok(bytes) = fs::read(file) else { return };
    // Pictures, databases and other binary files are not searched
    if bytes.contains(&0) {
        return;
    }
    let Ok(text) = String::from_utf8(bytes) else { return };
    let mut matched = false;
    for (index, line) in text.lines().enumerate() {
        let Some(at) = matcher.find(line) else { continue };
        if found.hits.len() >= MAX_HITS {
            found.more = true;
            break;
        }
        matched = true;
        let column = line[..at.start()].chars().count();
        let length = line[at.start()..at.end()].chars().count();
        let (before, matched, after) = excerpt(line, column, length);
        found.hits.push(Hit { path: path.clone(), line: index + 1, column: column + 1, before, matched, after });
    }
    if matched {
        found.files += 1;
    }
}

/// The line without its indent, shortened around the match: what comes before, the match, what follows
fn excerpt(line: &str, column: usize, length: usize) -> (String, String, String) {
    let chars: Vec<char> = line.chars().collect();
    let indent = chars.iter().take_while(|c| c.is_whitespace()).count().min(column);
    let start = if column - indent > SHOWN_CHARS / 4 { column - SHOWN_CHARS / 4 } else { indent };
    let end = (start + SHOWN_CHARS).min(chars.len());
    let match_end = (column + length).min(end);
    let take = |from: usize, to: usize| chars[from..to].iter().collect::<String>();
    let before = format!("{}{}", if start > indent { "..." } else { "" }, take(start, column));
    let after = format!("{}{}", take(match_end, end), if end < chars.len() { "..." } else { "" });
    (before, take(column, match_end), after)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_text_in_nested_files_and_skips_binary_and_ignored_folders() {
        let dir = std::env::temp_dir().join(format!("quadra-search-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("sub")).unwrap();
        fs::create_dir_all(dir.join("node_modules")).unwrap();
        fs::write(dir.join("a.py"), "x = 1\nprint(Total)\n").unwrap();
        fs::write(dir.join("sub").join("b.js"), "let total = 2\nconst totals = 3\n").unwrap();
        fs::write(dir.join("node_modules").join("c.js"), "total\n").unwrap();
        fs::write(dir.join("d.bin"), b"total\0\x01").unwrap();
        let root = dir.to_string_lossy().into_owned();

        let both = search_files(root.clone(), "total".into(), false, false, false).unwrap();
        assert_eq!(both.hits.len(), 3, "two lines of sub/b.js, then a.py, folders come first");
        assert_eq!(both.files, 2);
        assert_eq!(both.hits[0].path, "sub/b.js");
        assert_eq!((both.hits[2].path.as_str(), both.hits[2].line, both.hits[2].column), ("a.py", 2, 7));

        let word = search_files(root.clone(), "total".into(), false, true, false).unwrap();
        assert_eq!(word.hits.len(), 2, "whole word skips totals");
        let case = search_files(root.clone(), "total".into(), true, false, false).unwrap();
        assert_eq!(case.hits.len(), 2, "capital T in a.py does not match");
        let pattern = search_files(root.clone(), r"tot\w+ = \d".into(), false, false, true).unwrap();
        assert_eq!(pattern.hits.len(), 2, "both lines of b.js");
        assert!(search_files(root, "(".into(), false, false, true).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
