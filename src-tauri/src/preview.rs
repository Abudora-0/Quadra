//! Live preview: serves the open project to the preview frame and the browser.
//! It listens on this PC only and lives inside the app, so it stops with it.

use crate::packs::{self, Tool};
use crate::paths::{self, resolve_root};
use crate::runner::{Job, CREATE_NO_WINDOW};
use std::fs::{self, File};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex, RwLock};
use std::thread;
use std::time::Duration;
use tauri::State;

/// The first port tried, the next ones are used when it is taken.
const FIRST_PORT: u16 = 5173;
const CONSOLE_PATH: &str = "/__quadra/console.js";
const CONSOLE_SCRIPT: &str = include_str!("preview_console.js");
const CONSOLE_TAG: &str = "<script src=\"/__quadra/console.js\"></script>";
/// EJS pages are rendered by the browser, with these two scripts
const EJS_PATH: &str = "/__quadra/ejs.js";
const EJS_LIBRARY: &str = include_str!("vendor/ejs.min.js");
const RENDER_PATH: &str = "/__quadra/render.js";
const RENDER_SCRIPT: &str = include_str!("preview_ejs.js");
/// Only Quadra and the pages themselves may put a preview in a frame
const FRAMING: &str = "frame-ancestors 'self' http://tauri.localhost http://localhost:1420";
const MAX_HEAD: u64 = 32 * 1024;
const MAX_BODY: usize = 8 * 1024 * 1024;
const MAX_PHP_OUTPUT: u64 = 8 * 1024 * 1024;
const PHP_TIME: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct Preview(Mutex<Option<Server>>);

struct Server {
    port: u16,
    root: Arc<RwLock<PathBuf>>,
}

/// Serve this project, starting the server the first time. Returns the port.
#[tauri::command(async)]
pub fn start_preview(preview: State<'_, Preview>, root: String) -> Result<u16, String> {
    let root = resolve_root(&root);
    let mut server = preview.0.lock().unwrap();
    if let Some(server) = server.as_ref() {
        *server.root.write().unwrap() = root;
        return Ok(server.port);
    }

    let (port, listeners) = listen().map_err(|error| format!("Could not start the preview server: {error}"))?;
    let shared = Arc::new(RwLock::new(root));
    for listener in listeners {
        let root = shared.clone();
        thread::spawn(move || serve(listener, port, root));
    }
    *server = Some(Server { port, root: shared });
    Ok(port)
}

#[tauri::command]
pub fn open_in_browser(preview: State<'_, Preview>, path: String) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let port = preview.0.lock().unwrap().as_ref().map(|server| server.port).ok_or("The preview is not running.")?;
    // Only ever our own address. The path is already encoded by the page it came from.
    let url = format!("http://localhost:{port}/{}", path.trim_start_matches('/'));
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, url) = (wide("open"), wide(&url));
    // SAFETY: both strings end in a zero and outlive the call
    let result = unsafe {
        ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), url.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL)
    };
    if result as usize > 32 {
        Ok(())
    } else {
        Err("Windows could not open the browser.".into())
    }
}

/// Both loopback addresses, because "localhost" can mean either one.
fn listen() -> io::Result<(u16, Vec<TcpListener>)> {
    for port in (FIRST_PORT..FIRST_PORT + 20).chain([0]) {
        // Windows lets two programs share a port in some cases, so ask first
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
        if port != 0 && TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_ok() {
            continue;
        }
        let Ok(v4) = TcpListener::bind(address) else { continue };
        let port = v4.local_addr()?.port();
        match TcpListener::bind((Ipv6Addr::LOCALHOST, port)) {
            Ok(v6) => return Ok((port, vec![v4, v6])),
            Err(error) if error.kind() == io::ErrorKind::AddrInUse => continue,
            // No IPv6 on this PC
            Err(_) => return Ok((port, vec![v4])),
        }
    }
    Err(io::Error::other("no free port"))
}

fn serve(listener: TcpListener, port: u16, root: Arc<RwLock<PathBuf>>) {
    for stream in listener.incoming().flatten() {
        let root = root.clone();
        thread::spawn(move || {
            // A browser may open a connection and never use it
            let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
            let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
            if let Ok(Some(request)) = read_request(&stream) {
                let root = root.read().unwrap().clone();
                let response = respond(&request, port, &root);
                let _ = write_response(&stream, response, request.method != "HEAD");
            }
        });
    }
}

struct Request {
    method: String,
    /// Path and query, still encoded
    target: String,
    /// Names in lower case
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(key, _)| key == name).map(|(_, value)| value.as_str())
    }

    /// A page being shown, as opposed to a file a script asked for.
    fn is_page_load(&self) -> bool {
        matches!(self.header("sec-fetch-dest"), None | Some("document" | "iframe" | "frame"))
    }
}

fn read_request(stream: &TcpStream) -> io::Result<Option<Request>> {
    let mut reader = BufReader::new(stream);
    let mut head = (&mut reader).take(MAX_HEAD);
    let mut line = String::new();
    head.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let (Some(method), Some(target)) = (parts.next(), parts.next()) else {
        return Ok(None);
    };
    let (method, target) = (method.to_string(), target.to_string());

    let mut headers = Vec::new();
    loop {
        line.clear();
        if head.read_line(&mut line)? == 0 {
            return Ok(None);
        }
        let Some((name, value)) = line.trim_end().split_once(':') else {
            if line.trim_end().is_empty() {
                break;
            }
            continue;
        };
        headers.push((name.to_ascii_lowercase(), value.trim().to_string()));
    }

    let mut request = Request { method, target, headers, body: Vec::new() };
    let length = request.header("content-length").and_then(|value| value.parse().ok()).unwrap_or(0);
    if length > MAX_BODY {
        return Ok(None);
    }
    request.body = vec![0; length];
    reader.read_exact(&mut request.body)?;
    Ok(Some(request))
}

enum Body {
    Bytes(Vec<u8>),
    /// Sent from disk, so a large video is never held in memory
    File(File, u64),
}

struct Response {
    status: u16,
    headers: Vec<(String, String)>,
    body: Body,
}

impl Response {
    fn new(status: u16, content_type: &str, body: Body) -> Self {
        let mut headers = vec![("Content-Type".to_string(), content_type.to_string())];
        if content_type.starts_with("text/html") {
            headers.push(("Content-Security-Policy".into(), FRAMING.into()));
        }
        Response { status, headers, body }
    }

    /// A short page of our own, with the console script so the address bar follows.
    fn notice(status: u16, text: &str) -> Self {
        let text = text.replace('&', "&amp;").replace('<', "&lt;");
        let page = format!(
            "<!doctype html><html><head>{CONSOLE_TAG}<meta charset=\"utf-8\"><title>Preview</title></head>\
             <body style=\"font:15px 'Segoe UI',sans-serif;color:#24403d;padding:32px\">{text}</body></html>"
        );
        Response::new(status, "text/html; charset=utf-8", Body::Bytes(page.into_bytes()))
    }
}

fn write_response(mut stream: &TcpStream, response: Response, with_body: bool) -> io::Result<()> {
    let length = match &response.body {
        Body::Bytes(bytes) => bytes.len() as u64,
        Body::File(_, length) => *length,
    };
    let reason = match response.status {
        200 => "OK",
        301 => "Moved Permanently",
        302 => "Found",
        404 => "Not Found",
        _ => "Status",
    };
    let mut head = format!("HTTP/1.1 {} {reason}\r\n", response.status);
    for (name, value) in &response.headers {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    // Always the newest version of the file, never a cached one
    head.push_str(&format!("Content-Length: {length}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"));
    stream.write_all(head.as_bytes())?;
    if with_body {
        match response.body {
            Body::Bytes(bytes) => stream.write_all(&bytes)?,
            Body::File(file, length) => {
                io::copy(&mut file.take(length), &mut stream)?;
            }
        }
    }
    Ok(())
}

fn respond(request: &Request, port: u16, root: &Path) -> Response {
    // Stops a web site reaching in by pointing its own name at this PC
    let host = request.header("host").unwrap_or_default();
    let ours = ["localhost", "127.0.0.1", "[::1]"].iter().any(|name| host == format!("{name}:{port}"));
    if !ours {
        return Response::notice(403, "This address is only for this PC.");
    }

    let (path, query) = request.target.split_once('?').unwrap_or((&request.target, ""));
    let own = match path {
        CONSOLE_PATH => Some(CONSOLE_SCRIPT),
        EJS_PATH => Some(EJS_LIBRARY),
        RENDER_PATH => Some(RENDER_SCRIPT),
        _ => None,
    };
    if let Some(script) = own {
        return Response::new(200, "text/javascript; charset=utf-8", Body::Bytes(script.into()));
    }

    let missing = || {
        let name = percent_decode(path).unwrap_or_else(|| path.to_string());
        Response::notice(404, &format!("{} is not in this project.", name.trim_start_matches('/')))
    };
    let Some(relative) = local_path(path) else { return missing() };
    let mut file = root.join(relative);
    let mut name = path.to_string();
    if file.is_dir() {
        // Without the slash, links inside the page would resolve one level up
        if !path.ends_with('/') {
            let location = format!("{path}/{}{query}", if query.is_empty() { "" } else { "?" });
            let mut response = Response::notice(301, "Moved.");
            response.headers.push(("Location".into(), location));
            return response;
        }
        let Some(index) = ["index.html", "index.htm", "index.php", "index.ejs"].into_iter().find(|index| file.join(index).is_file())
        else {
            return missing();
        };
        file.push(index);
        name.push_str(index);
    }
    if !file.is_file() {
        return missing();
    }

    let extension = file.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase();
    if extension == "php" {
        return php(request, port, root, &file, &name, query);
    }
    if !matches!(request.method.as_str(), "GET" | "HEAD") {
        return Response::notice(405, "Only PHP pages can receive a form.");
    }
    // Included templates and other requests from scripts get the source as it is
    if extension == "ejs" && request.is_page_load() {
        return match fs::read_to_string(&file) {
            Ok(template) => ejs_page(&template, &name),
            Err(_) => Response::notice(500, "This template is not readable as UTF-8 text."),
        };
    }
    let content_type = content_type(&extension);
    let opened = File::open(&file).and_then(|handle| Ok((handle.metadata()?.len(), handle)));
    let Ok((length, handle)) = opened else { return missing() };
    if content_type.starts_with("text/html") && request.is_page_load() {
        let mut page = Vec::new();
        if handle.take(MAX_BODY as u64).read_to_end(&mut page).is_err() {
            return missing();
        }
        return Response::new(200, content_type, Body::Bytes(with_console(page)));
    }
    Response::new(200, content_type, Body::File(handle, length))
}

/// A page that renders the template itself, so no Node is needed.
fn ejs_page(template: &str, name: &str) -> Response {
    let path = percent_decode(name).unwrap_or_else(|| name.to_string());
    let data = serde_json::json!({ "template": template, "path": path, "console": CONSOLE_TAG });
    // Nothing in the template may end the script element early
    let data = data.to_string().replace('<', "\\u003c");
    let page = format!(
        "<!doctype html><meta charset=\"utf-8\"><script type=\"application/json\" id=\"__quadra_ejs\">{data}</script>\
         <script src=\"{EJS_PATH}\"></script><script src=\"{RENDER_PATH}\"></script>"
    );
    Response::new(200, "text/html; charset=utf-8", Body::Bytes(page.into_bytes()))
}

/// The file a URL asks for, relative to the project. None for anything that
/// could reach outside it, and for hidden files such as .git and .env.
fn local_path(url: &str) -> Option<PathBuf> {
    let decoded = percent_decode(url)?;
    let mut path = PathBuf::new();
    for part in decoded.split('/').filter(|part| !part.is_empty()) {
        // Windows ignores a trailing dot or space, which would disguise a name
        if part.starts_with('.') || part.ends_with(['.', ' ']) || part.contains(['\\', ':', '\0']) {
            return None;
        }
        path.push(part);
    }
    Some(path)
}

pub(crate) fn percent_decode(text: &str) -> Option<String> {
    let mut bytes = text.bytes();
    let mut out = Vec::with_capacity(text.len());
    while let Some(byte) = bytes.next() {
        if byte != b'%' {
            out.push(byte);
            continue;
        }
        let digit = |byte: Option<u8>| (byte? as char).to_digit(16);
        let (high, low) = (digit(bytes.next())?, digit(bytes.next())?);
        out.push((high * 16 + low) as u8);
    }
    String::from_utf8(out).ok()
}

/// Add the console script without adding a line, so error line numbers still match.
fn with_console(mut page: Vec<u8>) -> Vec<u8> {
    let lower = page.to_ascii_lowercase();
    // Just past the first such tag. "<head" must not match "<header>".
    let after = |tag: &[u8]| {
        let start = lower
            .windows(tag.len() + 1)
            .position(|w| w.starts_with(tag) && (w[tag.len()] == b'>' || w[tag.len()].is_ascii_whitespace()))?;
        Some(start + lower[start..].iter().position(|&byte| byte == b'>')? + 1)
    };
    // Never before the doctype, which would switch the browser to quirks mode
    let at = after(b"<head")
        .or_else(|| after(b"<html"))
        .or_else(|| after(b"<!doctype"))
        .unwrap_or(if page.starts_with(b"\xEF\xBB\xBF") { 3 } else { 0 });
    page.splice(at..at, CONSOLE_TAG.bytes());
    page
}

fn content_type(extension: &str) -> &'static str {
    match extension {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" | "cjs" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "txt" | "csv" | "md" | "ejs" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "mp3" => "audio/mpeg",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "pdf" => "application/pdf",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

/// Run a PHP page the way a web server would, through CGI.
fn php(request: &Request, port: u16, root: &Path, file: &Path, name: &str, query: &str) -> Response {
    let Some(tool) = packs::tool("php") else {
        return Response::notice(503, "PHP is not installed yet. Install it from the Packs screen in Quadra.");
    };
    let mut command = Command::new(tool.exe.with_file_name("php-cgi.exe"));
    if let Err(error) = configure_php(&mut command, &tool) {
        return Response::notice(500, &format!("Could not prepare PHP: {error}"));
    }
    command
        .current_dir(file.parent().unwrap_or(root))
        .env("REDIRECT_STATUS", "200")
        .env("GATEWAY_INTERFACE", "CGI/1.1")
        .env("SERVER_PROTOCOL", "HTTP/1.1")
        .env("SERVER_NAME", "localhost")
        .env("SERVER_PORT", port.to_string())
        .env("DOCUMENT_ROOT", root)
        .env("SCRIPT_FILENAME", file)
        .env("SCRIPT_NAME", name)
        .env("REQUEST_URI", &request.target)
        .env("QUERY_STRING", query)
        .env("REQUEST_METHOD", &request.method)
        .env("CONTENT_LENGTH", request.body.len().to_string())
        .env("CONTENT_TYPE", request.header("content-type").unwrap_or_default());
    for (header, value) in &request.headers {
        // HTTP_PROXY would redirect the script's own web requests
        if !matches!(header.as_str(), "content-type" | "content-length" | "proxy") {
            command.env(format!("HTTP_{}", header.to_ascii_uppercase().replace('-', "_")), value);
        }
    }

    let (output, errors) = match run(command, &request.body) {
        Ok(Some(result)) => result,
        Ok(None) => return Response::notice(504, "PHP took longer than 30 seconds, so it was stopped."),
        Err(error) => return Response::notice(500, &format!("Could not run PHP: {error}")),
    };
    let (status, headers, mut body) = parse_cgi(output);
    let is_html = headers
        .iter()
        .any(|(key, value)| key.eq_ignore_ascii_case("content-type") && value.starts_with("text/html"));
    if is_html && request.is_page_load() {
        body = with_console(body);
        // Warnings and errors also go to the console
        body.extend_from_slice(console_calls(&String::from_utf8_lossy(&errors), root).as_bytes());
    }
    Response { status, headers, body: Body::Bytes(body) }
}

/// Our own PHP gets its settings from a php.ini, because under a web server it
/// ignores the command line. A PHP that was already on the PC keeps its own.
fn configure_php(command: &mut Command, php: &Tool) -> io::Result<()> {
    if !php.own {
        return Ok(());
    }
    // Sessions and uploads would otherwise land in the Windows temp folder
    let data = paths::app_dir().join("data").join("php");
    fs::create_dir_all(&data)?;
    let settings = format!(
        "extension_dir=\"{extensions}\"\nextension=mbstring\ndisplay_errors=1\nlog_errors=1\n\
         session.save_path=\"{data}\"\nupload_tmp_dir=\"{data}\"\nsys_temp_dir=\"{data}\"\n",
        extensions = php.exe.with_file_name("ext").display(),
        data = data.display(),
    );
    let ini = data.join("php.ini");
    if fs::read_to_string(&ini).ok().as_deref() != Some(settings.as_str()) {
        paths::write_atomic(&ini, settings.as_bytes())?;
    }
    command.env("PHPRC", &data).env_remove("PHP_INI_SCAN_DIR");
    Ok(())
}

/// PHP's error log as console entries that point at their file and line.
fn console_calls(log: &str, root: &Path) -> String {
    // A stack trace belongs to the message above it
    let mut messages: Vec<String> = Vec::new();
    for line in log.lines().filter(|line| !line.trim().is_empty()) {
        let trace = line.starts_with([' ', '#']) || line.starts_with("Stack trace");
        match messages.last_mut() {
            Some(message) if trace => {
                message.push('\n');
                message.push_str(line);
            }
            _ => messages.push(line.to_string()),
        }
    }
    // PHP reports Windows paths, which are compared here with forward slashes.
    // Both are one byte, so positions found this way fit the original too.
    let inside = format!(" in {}/", root.to_string_lossy().replace('\\', "/"));
    messages.iter().map(|message| console_call(message, &inside)).collect()
}

fn console_call(message: &str, inside: &str) -> String {
    let plain = message.replace('\\', "/");
    // "... in C:/project/page.php on line 3", where a stack trace ends
    let place = plain.rfind(" on line ").and_then(|end| {
        let line: u32 = plain[end + 9..].split_whitespace().next()?.parse().ok()?;
        let start = plain[..end].rfind(inside)? + inside.len();
        Some((plain[start..end].to_string(), line))
    });
    let mut text = message.lines().next().unwrap_or_default();
    if let Some(at) = plain.find(inside).filter(|&at| place.is_some() && at < text.len()) {
        text = &text[..at];
    }
    // Lines without this prefix were written by the script's own error_log()
    let (level, text) = match text.strip_prefix("PHP ") {
        Some(rest) if ["Warning", "Notice", "Deprecated"].iter().any(|kind| rest.starts_with(kind)) => ("warn", rest),
        Some(rest) => ("error", rest),
        None => ("log", text),
    };
    let (path, line) = place.unwrap_or_default();
    let values = serde_json::json!([level, text.replace(":  ", ": "), path, line]).to_string();
    format!("<script>window.__quadra?.(...{})</script>", values.replace('<', "\\u003c"))
}

/// Run to the end, within the time and size limits. None means it took too long.
fn run(mut command: Command, input: &[u8]) -> io::Result<Option<(Vec<u8>, Vec<u8>)>> {
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let job = Arc::new(Job::new().ok_or_else(|| io::Error::other("Windows could not prepare the program"))?);
    let mut child = command.spawn()?;
    if !job.add(&child) {
        let _ = child.kill();
        return Err(io::Error::other("Windows could not prepare the program"));
    }

    let (done_tx, done_rx) = mpsc::channel::<()>();
    let watched = job.clone();
    let watchdog = thread::spawn(move || {
        let late = done_rx.recv_timeout(PHP_TIME) == Err(RecvTimeoutError::Timeout);
        if late {
            watched.kill();
        }
        late
    });
    let stdin = child.stdin.take();
    let input = input.to_vec();
    thread::spawn(move || stdin.map(|mut stdin| stdin.write_all(&input)));
    let stderr = child.stderr.take();
    let errors = thread::spawn(move || {
        let mut kept = Vec::new();
        if let Some(mut stderr) = stderr {
            let _ = (&mut stderr).take(64 * 1024).read_to_end(&mut kept);
            // Keep draining, so a noisy script is not left waiting
            let _ = io::copy(&mut stderr, &mut io::sink());
        }
        kept
    });

    let mut output = Vec::new();
    if let Some(stdout) = child.stdout.take() {
        stdout.take(MAX_PHP_OUTPUT).read_to_end(&mut output)?;
    }
    // Ends a script that is still printing, and anything it started
    job.kill();
    child.wait()?;
    drop(done_tx);
    if watchdog.join().unwrap_or(false) {
        return Ok(None);
    }
    Ok(Some((output, errors.join().unwrap_or_default())))
}

/// Split CGI output into the status, the headers and the page.
fn parse_cgi(mut output: Vec<u8>) -> (u16, Vec<(String, String)>, Vec<u8>) {
    let end = |mark: &[u8]| output.windows(mark.len()).position(|w| w == mark).map(|at| (at, mark.len()));
    let Some((at, gap)) = end(b"\r\n\r\n").or_else(|| end(b"\n\n")) else {
        return (500, vec![("Content-Type".into(), "text/plain".into())], output);
    };
    let body = output.split_off(at + gap);
    let mut status = None;
    let mut headers = Vec::new();
    for line in String::from_utf8_lossy(&output[..at]).lines() {
        let Some((name, value)) = line.split_once(':') else { continue };
        let (name, value) = (name.trim(), value.trim());
        if name.eq_ignore_ascii_case("status") {
            status = value.split(' ').next().and_then(|code| code.parse().ok());
        } else {
            let mut value = value.to_string();
            // The preview frame counts as another site than Quadra, where browsers
            // drop ordinary cookies and so every PHP session
            if name.eq_ignore_ascii_case("set-cookie") && !value.to_ascii_lowercase().contains("samesite") {
                value.push_str("; SameSite=None; Secure");
            }
            headers.push((name.to_string(), value));
        }
    }
    let redirects = headers.iter().any(|(name, _)| name.eq_ignore_ascii_case("location"));
    (status.unwrap_or(if redirects { 302 } else { 200 }), headers, body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls_cannot_leave_the_project_or_read_hidden_files() {
        for bad in ["/..", "/a/../../x", "/%2e%2e/x", "/a%5c..%5cx", "/C:/x", "/.env", "/a/.git/config", "/x.php.", "/%zz"] {
            assert!(local_path(bad).is_none(), "{bad} was accepted");
        }
        assert_eq!(local_path("/css/my%20style.css"), Some(PathBuf::from("css").join("my style.css")));
        assert_eq!(local_path("/"), Some(PathBuf::new()));
    }

    #[test]
    fn the_console_script_adds_no_line_and_follows_the_doctype() {
        let add = |page: &str| String::from_utf8(with_console(page.as_bytes().to_vec())).unwrap();
        let tag = CONSOLE_TAG;
        assert_eq!(add("<!DOCTYPE html>\n<HTML>\n<Head>\n<header>"), format!("<!DOCTYPE html>\n<HTML>\n<Head>{tag}\n<header>"));
        assert_eq!(add("<!doctype html>\n<header>x"), format!("<!doctype html>{tag}\n<header>x"));
        assert_eq!(add("<p>hi"), format!("{tag}<p>hi"));
    }

    #[test]
    fn php_errors_point_at_their_line() {
        let log = "PHP Warning:  Undefined variable $a in C:\\site\\sub\\x.php on line 3\n\
                   PHP Fatal error:  Uncaught Error: no </script> in C:\\site\\x.php:4\n\
                   Stack trace:\n#0 {main}\n  thrown in C:\\site\\x.php on line 4\nnote to self\n";
        let calls = console_calls(log, Path::new("C:\\site"));
        let expected = [
            r#"["warn","Warning: Undefined variable $a","sub/x.php",3]"#,
            r#"["error","Fatal error: Uncaught Error: no \u003c/script>","x.php",4]"#,
            r#"["log","note to self","",0]"#,
        ];
        assert_eq!(calls.matches("<script>").count(), 3, "{calls}");
        for call in expected {
            assert!(calls.contains(call), "{call} is not in {calls}");
        }
    }

    #[test]
    fn cgi_headers_become_the_status_and_headers() {
        let (status, headers, body) = parse_cgi(b"Status: 404 Not Found\r\nContent-Type: text/html\r\n\r\nhi\n\nthere".to_vec());
        assert_eq!((status, headers.len(), body.as_slice()), (404, 1, b"hi\n\nthere".as_slice()));
        assert_eq!(parse_cgi(b"Location: a.php\n\n".to_vec()).0, 302);
        let cookies = parse_cgi(b"Set-Cookie: a=1; path=/\nSet-Cookie: b=2; SameSite=Lax\n\n".to_vec()).1;
        assert_eq!(cookies[0].1, "a=1; path=/; SameSite=None; Secure");
        assert_eq!(cookies[1].1, "b=2; SameSite=Lax");
    }
}
