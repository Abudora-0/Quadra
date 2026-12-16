//! How each language is compiled and run.
//!
//! Build output goes to data/build, never beside the user's files, so running
//! grades.ts cannot overwrite a grades.js they wrote themselves.

use crate::extensions;
use crate::packs::{self, Tool};
use crate::paths;
use std::env;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

/// One process of a run. The last one is the user's program.
pub struct Step {
    pub command: Command,
    /// Output is held back and only shown if this step fails
    pub quiet: bool,
}

impl Step {
    fn new(command: Command) -> Step {
        Step { command, quiet: false }
    }
}

// A piped C program holds its output back until it ends, so a prompt would only
// appear after the input it asks for. This runs before main and turns that off.
const UNBUFFERED: &str = "#include <stdio.h>\n\
__attribute__((constructor)) static void quadra_unbuffered(void) {\n\
    setvbuf(stdout, NULL, _IONBF, 0);\n\
}\n";

// With piped input, Node stays alive after a program has finished reading. A
// console does not do that, so a paused stdin is made to let go.
const NODE_CONSOLE: &str = "const input = process.stdin\n\
const { pause, resume } = input\n\
input.pause = function () { this.unref?.(); return pause.call(this) }\n\
input.resume = function () { this.ref?.(); return resume.call(this) }\n";

/// The steps to run `script`. `build` is an empty folder for compiler output.
const DEBUG_PYTHON: &str = include_str!("debug_python.py");
const DEBUG_NODE: &str = include_str!("debug_node.cjs");
const DEBUG_GDB: &str = include_str!("debug_gdb.py");

/// `debug` puts the language's debugger helper between Quadra and the program.
pub fn plan(script: &Path, build: &Path, debug: bool) -> Result<Vec<Step>, String> {
    let folder = script.parent().ok_or("The file has no folder.")?;
    let name = script.file_name().ok_or("That is not a file.")?;
    let stem = script.file_stem().ok_or("That is not a file.")?.to_string_lossy().into_owned();
    let extension = script.extension().unwrap_or_default().to_string_lossy().to_lowercase();

    if debug && !matches!(extension.as_str(), "py" | "js" | "mjs" | "cjs" | "ts" | "c" | "cpp" | "cc" | "cxx") {
        return Err("Quadra can debug Python, JavaScript, TypeScript, C and C++.".into());
    }
    let helper = |name: &str, source: &str| {
        let path = build.join(name);
        fs::write(&path, source).map_err(|error| format!("Could not prepare the debugger: {error}"))?;
        Ok::<_, String>(path)
    };

    let run_in_folder = |program: &Path| {
        let mut command = Command::new(program);
        command.current_dir(folder);
        command
    };

    Ok(match extension.as_str() {
        "py" => {
            let python = need("python", "Python")?;
            let mut command = run_in_folder(&python.exe);
            // Unbuffered so output appears live, UTF-8 so any language prints
            command.args(["-u", "-X", "utf8"]);
            if python.own {
                // Settings for another Python on this PC must not leak into this one
                command.arg("-s");
                forget(&mut command, &["PYTHONHOME", "PYTHONPATH", "PYTHONSTARTUP"]);
            }
            if debug {
                command.arg(helper("quadra_debug.py", DEBUG_PYTHON)?);
            }
            command.arg(name);
            vec![Step::new(command)]
        }

        "c" | "cpp" | "cc" | "cxx" => {
            let gcc = need("gcc", "GCC")?;
            let bin = gcc.exe.parent().ok_or("GCC has no folder.")?;
            let (compiler, stub) = match extension.as_str() {
                "c" => (gcc.exe.clone(), "quadra_unbuffered.c"),
                _ => (gcc.exe.with_file_name("g++.exe"), "quadra_unbuffered.cpp"),
            };
            let stub = build.join(stub);
            fs::write(&stub, UNBUFFERED).map_err(|error| format!("Could not prepare the build: {error}"))?;
            let program = build.join(format!("{stem}.exe"));

            let mut compile = run_in_folder(&compiler);
            compile.arg("-Wall").arg(name).arg(&stub).arg("-o").arg(&program);
            let mut run = if debug {
                compile.args(["-g", "-O0"]);
                let gdb = gcc.exe.with_file_name("gdb.exe");
                if !gdb.is_file() {
                    return Err("This GCC came without gdb, so C and C++ cannot be debugged with it.".into());
                }
                let mut run = run_in_folder(&gdb);
                run.args(["-q", "-batch", "-nx"]);
                // The program shares gdb's output, so gdb's own messages go nowhere
                for setting in ["logging file NUL", "logging redirect on", "logging enabled on"] {
                    run.arg("-ex").arg(format!("set {setting}"));
                }
                run.arg("-x").arg(helper("quadra_debug_gdb.py", DEBUG_GDB)?).arg("--args").arg(&program);
                forget(&mut run, &["PYTHONHOME", "PYTHONPATH"]);
                run
            } else {
                run_in_folder(&program)
            };
            for command in [&mut compile, &mut run] {
                // The compiler's own DLLs, and the ones a compiled program needs
                prepend_path(command, bin);
                if gcc.own {
                    forget(command, &["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "LIBRARY_PATH", "GCC_EXEC_PREFIX"]);
                }
            }
            vec![Step::new(compile), Step::new(run)]
        }

        "cs" => {
            let dotnet = need("dotnet", ".NET")?;
            let root = dotnet.exe.parent().ok_or(".NET has no folder.")?;
            let output = build.join("out");
            // The SDK keeps its scratch files in TEMP, keep those with the build
            let scratch = build.join("tmp");
            fs::create_dir_all(&scratch).map_err(|error| format!("Could not prepare the build: {error}"))?;

            let mut compile = run_in_folder(&dotnet.exe);
            compile
                .arg("build")
                .arg(name)
                .arg("-o")
                .arg(&output)
                // Native AOT is on by default for single files, and would need a download
                .args(["-nologo", "-v", "quiet", "-p:PublishAot=false", "-p:UseSharedCompilation=false"])
                .env("TEMP", &scratch)
                .env("TMP", &scratch);
            dotnet_environment(&mut compile, root);

            // cmd sets the console to UTF-8 first, .NET takes its encoding from there
            let mut run = run_in_folder(Path::new("cmd.exe"));
            run.raw_arg(format!(
                "/d /s /c \"chcp 65001 >nul & \"{}\" \"{}\"\"",
                dotnet.exe.display(),
                output.join(format!("{stem}.dll")).display()
            ));
            dotnet_environment(&mut run, root);
            vec![Step { command: compile, quiet: true }, Step::new(run)]
        }

        "java" => {
            let jdk = need("jdk", "The JDK")?;
            let classes = build.join("classes");
            let mut compile = run_in_folder(&jdk.exe);
            compile
                .args(["-J-Dstdout.encoding=UTF-8", "-J-Dstderr.encoding=UTF-8"])
                .args(["-encoding", "UTF-8", "-sourcepath", ".", "-d"])
                .arg(&classes)
                .arg(name);
            let mut run = run_in_folder(&jdk.exe.with_file_name("java.exe"));
            run.args(["-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "-cp"])
                .arg(&classes)
                .arg(class_name(&fs::read_to_string(script).unwrap_or_default(), &stem));
            for command in [&mut compile, &mut run] {
                forget(command, &["CLASSPATH"]);
                if jdk.own {
                    forget(command, &["JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS"]);
                }
            }
            vec![Step::new(compile), Step::new(run)]
        }

        "js" | "mjs" | "cjs" => {
            let mut command = node(folder, build)?;
            if debug {
                command.arg(helper("quadra_debug.cjs", DEBUG_NODE)?);
            }
            command.current_dir(folder).arg(name);
            vec![Step::new(command)]
        }

        "ts" => {
            let mut run = node(folder, build)?;
            let typescript = need("typescript", "TypeScript")?;
            // <pack>/tsc/lib/tsc.exe
            let pack = typescript.exe.ancestors().nth(3).ok_or("TypeScript has no folder.")?;

            let mut compile = run_in_folder(&typescript.exe);
            compile
                .args(["--ignoreConfig", "--pretty", "false", "--sourceMap", "--skipLibCheck"])
                .args(["--target", "es2022", "--module", "nodenext", "--rootDir", "."])
                .arg("--outDir")
                .arg(build)
                .arg("--typeRoots")
                .arg(pack.join("node_modules").join("@types"))
                .args(["--types", "node"])
                .arg(name);
            run.current_dir(folder)
                // The compiled file lives elsewhere, packages are still the project's
                .env("NODE_PATH", folder.join("node_modules"))
                .arg("--enable-source-maps");
            if debug {
                run.arg(helper("quadra_debug.cjs", DEBUG_NODE)?);
            }
            run.arg(build.join(format!("{stem}.js")));
            vec![Step::new(compile), Step::new(run)]
        }

        "php" => {
            let php = need("php", "PHP")?;
            let mut command = run_in_folder(&php.exe);
            if php.own {
                let extensions = php.exe.with_file_name("ext");
                // No php.ini from elsewhere, and the one extension most programs expect
                command
                    .arg("-n")
                    .arg("-d")
                    .arg(format!("extension_dir=\"{}\"", extensions.display()))
                    .args(["-d", "extension=mbstring"]);
                forget(&mut command, &["PHPRC", "PHP_INI_SCAN_DIR"]);
            }
            command.args(["-d", "display_errors=stderr", "-d", "log_errors=0"]).arg(name);
            vec![Step::new(command)]
        }

        // Another kind of file may have an extension that knows how to run it
        other => {
            let runner = extensions::runner_for(other).ok_or("Quadra cannot run this kind of file.")?;
            let fill = |part: &String| {
                part.replace("{file}", &name.to_string_lossy())
                    .replace("{stem}", &stem)
                    .replace("{build}", &build.to_string_lossy())
            };
            let step = |parts: &[String]| {
                let (program, args) = parts.split_first().ok_or("The extension has an empty command.")?;
                let mut command = run_in_folder(Path::new(&fill(program)));
                command.args(args.iter().map(fill));
                Ok::<_, String>(Step::new(command))
            };
            let mut steps = Vec::new();
            if !runner.compile.is_empty() {
                steps.push(step(&runner.compile)?);
            }
            steps.push(step(&runner.run)?);
            steps
        }
    })
}

fn need(id: &str, label: &str) -> Result<Tool, String> {
    packs::tool(id).ok_or_else(|| format!("{label} is not installed."))
}

fn node(folder: &Path, build: &Path) -> Result<Command, String> {
    let node = need("node", "Node")?;
    let failed = |error: io::Error| format!("Could not prepare the run: {error}");

    let console = build.join("quadra_console.cjs");
    fs::write(&console, NODE_CONSOLE).map_err(failed)?;
    // Node reads the nearest package.json above a file. These stop it reaching
    // one above the Quadra folder, which could change how .js files are read.
    fs::write(build.join("package.json"), "{}\n").map_err(failed)?;
    let projects = paths::app_dir().join("projects");
    if folder.starts_with(&projects) && !projects.join("package.json").exists() {
        fs::write(projects.join("package.json"), "{}\n").map_err(failed)?;
    }

    let mut command = Command::new(&node.exe);
    command.arg("--require").arg(console);
    if node.own {
        forget(&mut command, &["NODE_OPTIONS", "NODE_PATH"]);
    }
    Ok(command)
}

fn forget(command: &mut Command, names: &[&str]) {
    for name in names {
        command.env_remove(name);
    }
}

pub fn prepend_path(command: &mut Command, folder: &Path) {
    let mut path = OsString::from(folder);
    path.push(";");
    path.push(env::var_os("PATH").unwrap_or_default());
    command.env("PATH", path);
}

/// Keeps the SDK quiet, private and inside the Quadra folder.
fn dotnet_environment(command: &mut Command, root: &Path) {
    let data: PathBuf = paths::app_dir().join("data");
    command
        .env("DOTNET_ROOT", root)
        .env("DOTNET_CLI_HOME", data.join("dotnet"))
        .env("NUGET_PACKAGES", data.join("nuget"))
        .env("DOTNET_CLI_TELEMETRY_OPTOUT", "1")
        .env("DOTNET_NOLOGO", "1")
        // Both are on by default and change the PC outside this folder
        .env("DOTNET_GENERATE_ASPNET_CERTIFICATE", "false")
        .env("DOTNET_ADD_GLOBAL_TOOLS_TO_PATH", "false")
        .env("DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE", "1")
        .env("DOTNET_CLI_USE_MSBUILD_SERVER", "0")
        .env("MSBUILDDISABLENODEREUSE", "1");
}

/// A file in a package has to be started by its full name.
fn class_name(source: &str, stem: &str) -> String {
    source
        .lines()
        .find_map(|line| line.trim().strip_prefix("package ")?.split_once(';'))
        .map(|(package, _)| format!("{}.{stem}", package.trim()))
        .unwrap_or_else(|| stem.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn java_classes_in_a_package_use_the_full_name() {
        assert_eq!(class_name("public class A {}", "A"), "A");
        assert_eq!(class_name("// x\npackage com.example;\nclass A {}", "A"), "com.example.A");
    }
}
