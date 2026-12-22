//! The Git screen. Runs the Git already installed on this PC, in the project folder.

use crate::paths::resolve_root;
use crate::runner::CREATE_NO_WINDOW;
use serde::Serialize;
use std::env;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::thread;

/// Enough for any real change, and keeps a huge one from freezing the window
const MAX_DIFF: usize = 400_000;
const MAX_CHANGES: usize = 500;
/// A repository can name programs for Git to run. Looking at one must not run them.
const SAFE_DIFF: [&str; 3] = ["--no-color", "--no-ext-diff", "--no-textconv"];
/// Without this "[id].js" is a pattern, and discarding it would delete "i.js" and "d.js" too
const EXACT: &str = "--literal-pathspecs";

fn executable() -> Option<PathBuf> {
    let on_path = env::var_os("PATH").map(|path| env::split_paths(&path).collect::<Vec<_>>());
    let usual = [("ProgramFiles", r"Git\cmd"), ("LOCALAPPDATA", r"Programs\Git\cmd")]
        .into_iter()
        .filter_map(|(variable, folder)| Some(PathBuf::from(env::var_os(variable)?).join(folder)));
    on_path
        .unwrap_or_default()
        .into_iter()
        .chain(usual)
        .map(|folder| folder.join("git.exe"))
        .find(|path| path.is_file())
}

fn output(folder: &Path, args: &[&str], input: Option<&str>) -> Result<Output, String> {
    let mut command = Command::new(executable().ok_or("Git was not found on this PC.")?);
    command
        .current_dir(folder)
        .args(["-c", "core.quotepath=off", "-c", "core.fsmonitor=false"])
        .args(args)
        // There is no console to answer in, so ask nothing there
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        // Looking at the status must not lock out a stage or commit at the same moment
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let failed = |error: std::io::Error| format!("Could not run Git: {error}");
    let mut child = command.spawn().map_err(failed)?;
    if let (Some(text), Some(mut stdin)) = (input, child.stdin.take()) {
        stdin.write_all(text.as_bytes()).map_err(failed)?;
    }
    child.wait_with_output().map_err(failed)
}

/// What Git printed, or what it said went wrong.
fn git(folder: &Path, args: &[&str]) -> Result<String, String> {
    checked(output(folder, args, None)?)
}

fn checked(done: Output) -> Result<String, String> {
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).into_owned();
    if done.status.success() {
        return Ok(text(&done.stdout));
    }
    let error = text(&done.stderr);
    Err(if error.trim().is_empty() { text(&done.stdout) } else { error }.trim().to_string())
}

#[derive(Serialize, Default, Debug)]
pub struct Change {
    path: String,
    /// Where a renamed file used to be
    from: Option<String>,
    /// Git's letter for what is ready to commit, and for what is not yet
    staged: Option<char>,
    unstaged: Option<char>,
}

#[derive(Serialize, Default, Debug)]
pub struct Status {
    installed: bool,
    /// The top folder of the repository the project is in
    repo: Option<String>,
    /// False when that folder is above the project
    own: bool,
    branch: String,
    upstream: bool,
    remote: bool,
    ahead: u32,
    behind: u32,
    identity: bool,
    /// A merge is half done, waiting for its conflicts to be settled
    merging: bool,
    changes: Vec<Change>,
    more: usize,
}

/// `git status --porcelain=v2 --branch -z`
fn parse_status(text: &str, status: &mut Status) {
    let mut records = text.split('\0').filter(|record| !record.is_empty());
    let letter = |xy: &str, at: usize| xy.chars().nth(at).filter(|&c| c != '.');
    while let Some(record) = records.next() {
        let Some((kind, rest)) = record.split_once(' ') else { continue };
        let change = match kind {
            "#" => {
                if let Some(name) = rest.strip_prefix("branch.head ") {
                    status.branch = name.to_string();
                } else if rest.starts_with("branch.upstream ") {
                    status.upstream = true;
                } else if let Some(counts) = rest.strip_prefix("branch.ab ") {
                    let mut numbers = counts.split(' ').map(|part| part[1..].parse().unwrap_or(0));
                    status.ahead = numbers.next().unwrap_or(0);
                    status.behind = numbers.next().unwrap_or(0);
                }
                continue;
            }
            // XY, six facts about the file, then the path, which may hold spaces
            "1" => rest.splitn(8, ' ').collect::<Vec<_>>(),
            "2" => rest.splitn(9, ' ').collect(),
            "u" => rest.splitn(10, ' ').collect(),
            "?" => vec!["..", rest],
            _ => continue,
        };
        let (Some(xy), Some(path)) = (change.first(), change.last()) else { continue };
        // A rename carries its old path as the next record
        let from = (kind == "2").then(|| records.next().unwrap_or_default().to_string());
        let change = Change {
            path: path.to_string(),
            from,
            staged: if kind == "u" { None } else { letter(xy, 0) },
            unstaged: match kind {
                "?" => Some('?'),
                "u" => Some('U'),
                _ => letter(xy, 1),
            },
        };
        if status.changes.len() < MAX_CHANGES {
            status.changes.push(change);
        } else {
            status.more += 1;
        }
    }
}

fn status(root: &Path) -> Result<Status, String> {
    let mut status = Status { installed: executable().is_some(), ..Default::default() };
    if !status.installed {
        return Ok(status);
    }
    // Starting Git is the slow part, so each run answers as much as it can
    let found = output(root, &["rev-parse", "--show-toplevel", "--git-path", "MERGE_HEAD"], None)?;
    if !found.status.success() {
        let error = String::from_utf8_lossy(&found.stderr);
        // Anything else, such as a folder owned by another user, is worth showing
        return if error.contains("not a git repository") { Ok(status) } else { Err(error.trim().to_string()) };
    }
    let text = String::from_utf8_lossy(&found.stdout);
    let mut lines = text.lines();
    let top = PathBuf::from(lines.next().unwrap_or_default());
    status.merging = lines.next().is_some_and(|path| root.join(path).is_file());
    status.own = top.canonicalize().ok() == root.canonicalize().ok();
    let (listing, config) = thread::scope(|scope| {
        // Fails when none of these is set, which is an answer too
        let config = scope.spawn(|| {
            git(&top, &["config", "--name-only", "--get-regexp", r"^(user\.(name|email)|remote\..*\.url)$"]).unwrap_or_default()
        });
        let listing = git(&top, &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"]);
        (listing, config.join().unwrap_or_default())
    });
    parse_status(&listing?, &mut status);
    let configured = |key| config.lines().any(|line| line == key);
    status.identity = configured("user.name") && configured("user.email");
    status.remote = config.lines().any(|line| line.starts_with("remote."));
    status.repo = Some(top.to_string_lossy().replace('/', "\\"));
    Ok(status)
}

fn merge_in_progress(top: &Path) -> bool {
    git(top, &["rev-parse", "--git-path", "MERGE_HEAD"])
        .map(|path| top.join(path.trim()).is_file())
        .unwrap_or(false)
}

#[tauri::command(async)]
pub fn git_status(root: String) -> Result<Status, String> {
    status(&resolve_root(&root))
}

#[tauri::command(async)]
pub fn git_init(root: String) -> Result<(), String> {
    git(&resolve_root(&root), &["init", "-q", "-b", "main"]).map(drop)
}

/// `repo` is the folder git_status reported, and paths are relative to it.
#[tauri::command(async)]
pub fn git_diff(repo: String, path: String, staged: bool, untracked: bool) -> Result<String, String> {
    let folder = Path::new(&repo);
    let text = if untracked {
        // Compared with nothing, so every line shows as added. Exit code 1 means "they differ".
        let args = [&["diff", "--no-index"], &SAFE_DIFF[..], &["--", "/dev/null", &path]].concat();
        let done = output(folder, &args, None)?;
        if done.status.code() == Some(1) {
            String::from_utf8_lossy(&done.stdout).into_owned()
        } else {
            checked(done)?
        }
    } else {
        let cached: &[&str] = if staged { &["--cached"] } else { &[] };
        git(folder, &[&[EXACT, "diff"], cached, &SAFE_DIFF[..], &["--", &path]].concat())?
    };
    Ok(limit(text))
}

fn limit(mut text: String) -> String {
    if text.len() > MAX_DIFF {
        let end = (0..=MAX_DIFF).rev().find(|&at| text.is_char_boundary(at)).unwrap_or(0);
        text.truncate(end);
        text.push_str("\n... the rest is too long to show\n");
    }
    text
}

#[tauri::command(async)]
pub fn git_stage(repo: String, paths: Vec<String>, stage: bool) -> Result<(), String> {
    let action: &[&str] = if stage { &["add", "-A"] } else { &["reset", "-q"] };
    // Read from input, a few hundred paths are too long for a command line
    let args = [&[EXACT], action, &["--pathspec-from-file=-", "--pathspec-file-nul"]].concat();
    checked(output(Path::new(&repo), &args, Some(&paths.join("\0")))?).map(drop)
}

/// Throw away what is not staged. A file Git does not know yet is deleted.
#[tauri::command(async)]
pub fn git_discard(repo: String, path: String, untracked: bool) -> Result<(), String> {
    let args: &[&str] = if untracked { &["clean", "-f", "-q"] } else { &["checkout", "-q"] };
    git(Path::new(&repo), &[&[EXACT], args, &["--", &path]].concat()).map(drop)
}

#[tauri::command(async)]
pub fn git_commit(repo: String, message: String) -> Result<(), String> {
    // Read from input, so no message can be mistaken for an option
    checked(output(Path::new(&repo), &["commit", "-q", "-F", "-"], Some(&message))?).map(drop)
}

#[tauri::command(async)]
pub fn git_identity(repo: String, name: String, email: String) -> Result<(), String> {
    // For this repository only, the PC's own settings are left alone
    git(Path::new(&repo), &["config", "--local", "user.name", &name])?;
    git(Path::new(&repo), &["config", "--local", "user.email", &email]).map(drop)
}

#[derive(Serialize, Debug)]
pub struct Commit {
    hash: String,
    author: String,
    when: String,
    subject: String,
    refs: String,
}

#[tauri::command(async)]
pub fn git_log(repo: String) -> Result<Vec<Commit>, String> {
    let folder = Path::new(&repo);
    // A new repository has no commits to list
    if git(folder, &["rev-parse", "--verify", "-q", "HEAD"]).is_err() {
        return Ok(Vec::new());
    }
    let text = git(folder, &["log", "-n", "200", "--date=relative", "--pretty=format:%h%x1f%an%x1f%ad%x1f%D%x1f%s"])?;
    Ok(text
        .lines()
        .filter_map(|line| {
            let mut parts = line.splitn(5, '\x1f').map(str::to_string);
            let (hash, author, when, refs) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
            Some(Commit { hash, author, when, refs, subject: parts.next()? })
        })
        .collect())
}

#[tauri::command(async)]
pub fn git_show(repo: String, hash: String) -> Result<String, String> {
    if hash.is_empty() || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("That is not a commit.".into());
    }
    let args = [&["show", "--patch"], &SAFE_DIFF[..], &[&hash, "--"]].concat();
    git(Path::new(&repo), &args).map(limit)
}

#[tauri::command(async)]
pub fn git_branches(repo: String) -> Result<Vec<String>, String> {
    let text = git(Path::new(&repo), &["for-each-ref", "--format=%(refname:short)", "refs/heads"])?;
    Ok(text.lines().map(str::to_string).collect())
}

#[tauri::command(async)]
pub fn git_switch(repo: String, branch: String, create: bool) -> Result<(), String> {
    let folder = Path::new(&repo);
    // Also refuses a name that starts with a dash and would read as an option
    git(folder, &["check-ref-format", "--branch", &branch])
        .map_err(|_| format!("\"{branch}\" is not a usable branch name."))?;
    let args: &[&str] = if create { &["switch", "-q", "-c", &branch] } else { &["switch", "-q", &branch] };
    git(folder, args).map(drop)
}

#[tauri::command(async)]
pub fn git_sync(repo: String, push: bool) -> Result<(), String> {
    let folder = Path::new(&repo);
    if !push {
        // Never merges behind the user's back
        return git(folder, &["pull", "-q", "--ff-only"]).map(drop);
    }
    if git(folder, &["rev-parse", "--abbrev-ref", "@{upstream}"]).is_ok() {
        return git(folder, &["push", "-q"]).map(drop);
    }
    let remotes = git(folder, &["remote"])?;
    let remote = remotes.lines().next().ok_or("This repository has no remote to push to.")?;
    git(folder, &["push", "-q", "-u", remote, "HEAD"]).map(drop)
}

// ---- stash ----

#[derive(Serialize, Debug)]
pub struct Stash {
    index: usize,
    message: String,
}

#[tauri::command(async)]
pub fn git_stash_list(repo: String) -> Result<Vec<Stash>, String> {
    let text = git(Path::new(&repo), &["stash", "list", "--format=%gs"])?;
    Ok(text
        .lines()
        .enumerate()
        .map(|(index, line)| {
            // "WIP on main: abc123 subject" or "On main: the name you gave"
            let message = line.split_once(": ").map_or(line, |(_, rest)| rest);
            Stash { index, message: message.to_string() }
        })
        .collect())
}

/// Puts the changes, new files included, aside and gives back a clean folder.
#[tauri::command(async)]
pub fn git_stash_push(repo: String, message: String) -> Result<(), String> {
    let folder = Path::new(&repo);
    let message = message.trim();
    if message.is_empty() {
        git(folder, &["stash", "push", "-u", "-q"]).map(drop)
    } else {
        git(folder, &["stash", "push", "-u", "-q", "-m", message]).map(drop)
    }
}

/// Bring a stash back. With `drop` it is removed once it applied cleanly.
#[tauri::command(async)]
pub fn git_stash_apply(repo: String, index: usize, drop: bool) -> Result<(), String> {
    let name = format!("stash@{{{index}}}");
    git(Path::new(&repo), &["stash", if drop { "pop" } else { "apply" }, "-q", &name]).map(std::mem::drop)
}

#[tauri::command(async)]
pub fn git_stash_drop(repo: String, index: usize) -> Result<(), String> {
    let name = format!("stash@{{{index}}}");
    git(Path::new(&repo), &["stash", "drop", "-q", &name]).map(drop)
}

// ---- merge ----

/// "merged", or "conflicts" when the files that clash are left for the user to settle.
#[tauri::command(async)]
pub fn git_merge(repo: String, branch: String) -> Result<String, String> {
    let folder = Path::new(&repo);
    git(folder, &["check-ref-format", "--branch", &branch]).map_err(|_| format!("\"{branch}\" is not a usable branch name."))?;
    match git(folder, &["merge", "--no-edit", &branch]) {
        Ok(_) => Ok("merged".into()),
        Err(_) if merge_in_progress(folder) => Ok("conflicts".into()),
        Err(error) => Err(error),
    }
}

#[tauri::command(async)]
pub fn git_merge_abort(repo: String) -> Result<(), String> {
    git(Path::new(&repo), &["merge", "--abort"]).map(drop)
}

/// A file inside the repository, from a path that cannot climb out of it.
fn repo_file(repo: &str, path: &str) -> Result<PathBuf, String> {
    let relative = Path::new(path);
    let safe = relative.components().all(|part| matches!(part, std::path::Component::Normal(_)));
    if !safe || path.is_empty() {
        return Err("That path is not inside the repository.".into());
    }
    Ok(Path::new(repo).join(relative))
}

#[tauri::command(async)]
pub fn git_conflict_text(repo: String, path: String) -> Result<String, String> {
    let file = repo_file(&repo, &path)?;
    let text = std::fs::read_to_string(&file).map_err(|error| format!("Could not read {path}: {error}"))?;
    Ok(text.replace("\r\n", "\n"))
}

/// Save the settled file and mark it resolved.
#[tauri::command(async)]
pub fn git_resolve(repo: String, path: String, text: String) -> Result<(), String> {
    let file = repo_file(&repo, &path)?;
    if text.lines().any(|line| line.starts_with("<<<<<<< ") || line.starts_with(">>>>>>> ")) {
        return Err("Some conflicts are still open in this file.".into());
    }
    // The view works with \n, the file keeps the line endings it had
    let crlf = std::fs::read_to_string(&file).is_ok_and(|old| old.contains("\r\n"));
    let text = if crlf { text.replace('\n', "\r\n") } else { text };
    std::fs::write(&file, text).map_err(|error| format!("Could not save {path}: {error}"))?;
    git(Path::new(&repo), &[EXACT, "add", "--", &path]).map(drop)
}

// ---- clone ----

fn clone_url_ok(url: &str) -> bool {
    let url = url.trim();
    !url.starts_with('-')
        && !url.contains(char::is_whitespace)
        && ["https://", "http://", "ssh://", "git@"].iter().any(|start| url.starts_with(start))
}

/// A folder name from the end of the address: .../quadra.git gives "quadra"
fn clone_name(url: &str) -> String {
    let last = url.trim().trim_end_matches('/').rsplit(['/', ':']).next().unwrap_or("");
    let name: String = last
        .trim_end_matches(".git")
        .chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, '-' | '_' | '.') { c } else { '-' })
        .collect();
    if name.trim_matches('.').is_empty() { "repository".into() } else { name }
}

/// Copies a repository into a new folder of the projects folder and gives back that project.
#[tauri::command(async)]
pub fn git_clone(url: String) -> Result<String, String> {
    if !clone_url_ok(&url) {
        return Err("Paste the web address of the repository, starting with https://".into());
    }
    let projects = crate::paths::app_dir().join("projects");
    std::fs::create_dir_all(&projects).map_err(|error| format!("Could not prepare the projects folder: {error}"))?;
    let base = clone_name(&url);
    let mut name = base.clone();
    let mut number = 2;
    while projects.join(&name).exists() {
        name = format!("{base}-{number}");
        number += 1;
    }
    // Other transports can run programs, and the address came from a text box
    let args = ["-c", "protocol.ext.allow=never", "-c", "protocol.file.allow=never", "clone", "-q", "--", url.trim(), &name];
    git(&projects, &args)?;
    Ok(format!("projects/{name}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn clone_addresses_and_names() {
        assert!(clone_url_ok("https://github.com/Abudora-0/Quadra.git"));
        assert!(clone_url_ok("git@github.com:me/thing.git"));
        assert!(!clone_url_ok("--upload-pack=calc"));
        assert!(!clone_url_ok("ext::sh -c calc"));
        assert!(!clone_url_ok("C:\\stuff\\repo"));
        assert!(!clone_url_ok("https://a.com/x y"));
        assert_eq!(clone_name("https://github.com/Abudora-0/Quadra.git"), "Quadra");
        assert_eq!(clone_name("git@github.com:me/my repo.git/"), "my-repo");
        assert_eq!(clone_name("https://example.com/"), "example.com");
    }

    #[test]
    fn a_repository_from_first_file_to_pushed_branch() {
        let base = env::temp_dir().join("quadra-git-test");
        let _ = fs::remove_dir_all(&base);
        let (root, remote) = (base.join("my project"), base.join("remote.git"));
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&remote).unwrap();
        let repo = root.to_string_lossy().into_owned();
        let write = |name: &str, text: &str| fs::write(root.join(name), text).unwrap();

        assert!(status(&root).unwrap().repo.is_none());
        git_init(repo.clone()).unwrap();
        git_identity(repo.clone(), "Test".into(), "test@example.com".into()).unwrap();
        write("a file.txt", "one\n");
        let now = status(&root).unwrap();
        assert!(now.own && now.identity && now.branch == "main" && !now.remote);
        assert_eq!((now.changes[0].path.as_str(), now.changes[0].unstaged), ("a file.txt", Some('?')));
        assert!(git_diff(repo.clone(), "a file.txt".into(), false, true).unwrap().contains("\n+one\n"));
        assert!(git_log(repo.clone()).unwrap().is_empty());

        // Unstaging works even before the first commit
        let paths = vec!["a file.txt".to_string()];
        git_stage(repo.clone(), paths.clone(), true).unwrap();
        assert_eq!(status(&root).unwrap().changes[0].staged, Some('A'));
        git_stage(repo.clone(), paths.clone(), false).unwrap();
        assert_eq!(status(&root).unwrap().changes[0].staged, None);
        git_stage(repo.clone(), paths.clone(), true).unwrap();
        git_commit(repo.clone(), "-first\n\nwith a body".into()).unwrap();
        let log = git_log(repo.clone()).unwrap();
        assert_eq!((log.len(), log[0].subject.as_str(), log[0].author.as_str()), (1, "-first", "Test"));
        assert!(git_show(repo.clone(), log[0].hash.clone()).unwrap().contains("+one"));
        assert!(git_show(repo.clone(), "--help".into()).is_err());

        write("a file.txt", "two\n");
        write("junk.txt", "x");
        assert!(git_diff(repo.clone(), "a file.txt".into(), false, false).unwrap().contains("-one\n+two"));
        git_discard(repo.clone(), "a file.txt".into(), false).unwrap();
        git_discard(repo.clone(), "junk.txt".into(), true).unwrap();
        assert!(status(&root).unwrap().changes.is_empty());

        // Brackets in a name are not a pattern, other files are left alone
        for name in ["[id].js", "i.js", "d.js"] {
            write(name, "x");
        }
        git_discard(repo.clone(), "[id].js".into(), true).unwrap();
        assert!(!root.join("[id].js").exists() && root.join("i.js").exists() && root.join("d.js").exists());
        fs::remove_file(root.join("i.js")).unwrap();
        fs::remove_file(root.join("d.js")).unwrap();

        // More paths than fit on a Windows command line
        let many: Vec<String> = (0..500).map(|i| format!("{}-{i}.txt", "long-name".repeat(9))).collect();
        many.iter().for_each(|name| write(name, "x"));
        git_stage(repo.clone(), many.clone(), true).unwrap();
        assert!(status(&root).unwrap().changes.iter().all(|change| change.staged == Some('A')));
        git_stage(repo.clone(), many.clone(), false).unwrap();
        assert!(status(&root).unwrap().changes.iter().all(|change| change.staged.is_none()));
        many.iter().for_each(|name| fs::remove_file(root.join(name)).unwrap());

        fs::rename(root.join("a file.txt"), root.join("b.txt")).unwrap();
        git_stage(repo.clone(), vec!["a file.txt".into(), "b.txt".into()], true).unwrap();
        let renamed = &status(&root).unwrap().changes[0];
        assert_eq!((renamed.staged, renamed.from.as_deref()), (Some('R'), Some("a file.txt")));
        git_commit(repo.clone(), "rename".into()).unwrap();

        git_switch(repo.clone(), "feature".into(), true).unwrap();
        assert_eq!(git_branches(repo.clone()).unwrap(), ["feature", "main"]);
        assert!(git_switch(repo.clone(), "-f".into(), false).is_err());

        git(&remote, &["init", "-q", "--bare"]).unwrap();
        git(&root, &["remote", "add", "origin", &remote.to_string_lossy()]).unwrap();
        git_sync(repo.clone(), true).unwrap();
        let pushed = status(&root).unwrap();
        assert!(pushed.remote && pushed.upstream && pushed.ahead == 0);
        git_sync(repo.clone(), false).unwrap();

        // Stash puts changes aside, new files too, and brings them back
        write("b.txt", "stashed\n");
        write("new.txt", "fresh\n");
        git_stash_push(repo.clone(), "my work".into()).unwrap();
        assert!(status(&root).unwrap().changes.is_empty());
        let stashes = git_stash_list(repo.clone()).unwrap();
        assert_eq!((stashes.len(), stashes[0].message.as_str()), (1, "my work"));
        git_stash_apply(repo.clone(), 0, true).unwrap();
        assert_eq!(status(&root).unwrap().changes.len(), 2);
        assert!(git_stash_list(repo.clone()).unwrap().is_empty());
        git_discard(repo.clone(), "b.txt".into(), false).unwrap();
        git_discard(repo.clone(), "new.txt".into(), true).unwrap();

        // Two branches that change the same line clash, and the clash can be settled
        write("b.txt", "feature side\n");
        git_stage(repo.clone(), vec!["b.txt".into()], true).unwrap();
        git_commit(repo.clone(), "feature change".into()).unwrap();
        git_switch(repo.clone(), "main".into(), false).unwrap();
        write("b.txt", "main side\n");
        git_stage(repo.clone(), vec!["b.txt".into()], true).unwrap();
        git_commit(repo.clone(), "main change".into()).unwrap();
        assert_eq!(git_merge(repo.clone(), "feature".into()).unwrap(), "conflicts");
        let clashing = status(&root).unwrap();
        assert!(clashing.merging && clashing.changes[0].unstaged == Some('U'));
        // A project may be a folder inside the repository
        fs::create_dir(root.join("inner")).unwrap();
        assert!(status(&root.join("inner")).unwrap().merging);
        fs::remove_dir(root.join("inner")).unwrap();
        let text = git_conflict_text(repo.clone(), "b.txt".into()).unwrap();
        assert!(text.contains("<<<<<<<") && text.contains("feature side") && text.contains("main side"));
        assert!(git_resolve(repo.clone(), "b.txt".into(), text).is_err());
        assert!(git_conflict_text(repo.clone(), "..\\x".into()).is_err());
        git_resolve(repo.clone(), "b.txt".into(), "both\n".into()).unwrap();
        git_commit(repo.clone(), "merged".into()).unwrap();
        assert!(!status(&root).unwrap().merging);
        assert_eq!(git_merge(repo.clone(), "feature".into()).unwrap(), "merged");

        // A folder inside the repository is not its own
        let inner = root.join("inner");
        fs::create_dir_all(&inner).unwrap();
        assert!(!status(&inner).unwrap().own);
        fs::remove_dir_all(&base).unwrap();
    }
}
