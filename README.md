<div align="center">

<img src="site/favicon.svg" width="96" alt="Quadra logo: a Q ring with a text cursor as its tail">

# Quadra

Code, databases, diagrams and live web preview in one small Windows app, made for university coursework.

[![Latest release](https://img.shields.io/github/v/release/Abudora-0/Quadra?style=flat-square&color=2F7DF6&labelColor=1C1C1C)](https://github.com/Abudora-0/Quadra/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Abudora-0/Quadra/total?style=flat-square&color=8B5CF6&labelColor=1C1C1C)](https://github.com/Abudora-0/Quadra/releases)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-D08700?style=flat-square&labelColor=1C1C1C)
![Built with Tauri 2](https://img.shields.io/badge/Tauri-2-E8622C?style=flat-square&labelColor=1C1C1C)
![Rust](https://img.shields.io/badge/Rust-core-2F7DF6?style=flat-square&labelColor=1C1C1C)
![Svelte 5](https://img.shields.io/badge/Svelte-5-8B5CF6?style=flat-square&labelColor=1C1C1C)
[![MIT licence](https://img.shields.io/badge/licence-MIT-D08700?style=flat-square&labelColor=1C1C1C)](LICENSE)

`windows` `tauri` `rust` `svelte` `code-editor` `sqlite` `mongodb` `er-diagram` `live-preview` `students`

[Website](https://quadra-desk.vercel.app) | [Download](https://quadra-desk.vercel.app/download) | [Docs](https://quadra-desk.vercel.app/docs) | [Report a bug](https://github.com/Abudora-0/Quadra/issues)

<img src="site/img/code.webp" width="860" alt="Quadra's Code screen running a Python program">

</div>

<p align="center">
  <b>English</b> |
  <a href="docs/i18n/README.ur.md">اردو</a> |
  <a href="docs/i18n/README.hi.md">हिन्दी</a> |
  <a href="docs/i18n/README.es.md">Español</a> |
  <a href="docs/i18n/README.zh-CN.md">简体中文</a> |
  <a href="docs/i18n/README.ar.md">العربية</a> |
  <a href="docs/i18n/README.fr.md">Français</a> |
  <a href="docs/i18n/README.pt-BR.md">Português</a>
</p>

## What it is

A lab session usually means an editor for each language, a database client, a diagram tool and a browser, plus an evening spent fixing PATH. Quadra puts that work in one window. You pick a language, write the code and press Run.

The app itself is about 7 MB to download. Compilers and database servers are separate packs that you add when you need them.

## What you can do with it

| Tool | What it does |
| --- | --- |
| Code | Python, C, C++, C#, Java, JavaScript, TypeScript and PHP, with live output, saved inputs, Stop, completion, folding, error underlines, tidy on save, search across files (Ctrl+Shift+F), quick open (Ctrl+P), a built-in terminal and autosave |
| Debugger | Breakpoints, stepping, variables and the call stack for Python, JavaScript, TypeScript, C and C++ |
| Data | SQLite built in, MySQL practice on MariaDB, MongoDB, and connections to a SQL Server you already have. Practice databases, `.sql` import, CSV export, editing rows in the grid, query history and a quick chart of any result |
| Diagrams | Flowchart, UML class, sequence, ER, data flow, use case, state, mind map and Gantt, by dragging shapes or writing Mermaid or PlantUML. It can draw the ER diagram of an open database |
| Live preview | HTML, CSS, JavaScript, PHP and EJS pages that reload as you type, at desktop, tablet and phone widths, with a console |
| Git | Changes, diffs, commits, history, branches, merge with a simple conflict view, stash, clone, pull and push, using the Git installed on your PC |
| Practice | 17 small exercises in Python, JavaScript, TypeScript, C, C++, C#, Java and PHP that run your program on test inputs and show what passed |

Code and output can be exported together as PNG, PDF or SVG, with your name and registration number at the top and a light look for printing. Each language also has its own accent colour on a matte black window.

There is a MERN template that installs its packages for you, and extensions: folders that add your own snippets, templates and run commands.

<img src="site/img/data.webp" width="860" alt="A SQL query and its results on the Data screen">
<img src="site/img/diagrams.webp" width="860" alt="An ER diagram generated from the library practice database">
<img src="site/img/debug.webp" width="860" alt="The debugger paused on a breakpoint">
<img src="site/img/git.webp" width="860" alt="The Git screen showing changed files and a diff">

## How it works

<p align="center">
  <img src="docs/how-it-works.svg" alt="Quadra looks for the compiler, downloads and checks a pack if it is missing, runs your program with live output, and reloads the page preview as you type.">
</p>

1. When you press Run, Quadra looks for the compiler or runtime on your PC. If there is none, it offers the matching pack, downloads it from its publisher and checks it against a fixed checksum before unpacking.
2. Your program is built into a separate folder, so compiled files never land beside your source. Its output appears line by line, and you can type input into the same panel.
3. MariaDB and MongoDB start the first time you use them and stop after ten idle minutes or when Quadra closes. SQLite is built into the app.
4. The debugger puts a small helper in charge of your program. The helper reports to Quadra over a connection that stays on your PC.
5. Live preview serves your project from your own PC and reloads the page as you type.

## Install

Pick one:

| File | For |
| --- | --- |
| [`Quadra-Setup.exe`](https://quadra-desk.vercel.app/download) | Installing for your user account, with Start menu shortcuts and an uninstaller. No admin rights, nothing written to the registry |
| [`Quadra-portable.zip`](https://quadra-desk.vercel.app/download/portable) | Unzipping anywhere, including a USB drive. Turn on Portable mode on the Packs screen before moving between PCs |

The files are not code signed, so Windows may say the publisher is unknown. Choose More info, then Run anyway.

Quadra needs 64-bit Windows 10 or later and Microsoft Edge WebView2, which Windows 11 and most Windows 10 PCs already have.

## Packs

| Pack | Download |
| --- | --- |
| Python | 33 MB |
| GCC (C and C++) | 99 MB |
| .NET SDK (C#) | 304 MB |
| JDK (Java) | 205 MB |
| Node.js | 41 MB |
| TypeScript | 10 MB, needs Node.js |
| PHP | 34 MB |
| MariaDB (MySQL) | 99 MB |
| MongoDB | 874 MB, needs a CPU with AVX |

Each pack comes from its publisher and is checked against a pinned checksum before it is unpacked. If a compiler is already on your PC, Quadra can use that one instead.

Everything Quadra saves stays in its own folder, in `projects`, `packs`, `extensions` and `data`. There is no account, telemetry or advertising.

## Build it yourself

You need Windows, [Node.js](https://nodejs.org) and [Rust](https://rustup.rs) with the MSVC toolchain.

```powershell
npm install
```

```powershell
npm run app
```

The first build downloads the draw.io files Quadra uses (55 MB) and writes the app to `src-tauri/target/release/quadra.exe`.

| Command | What it does |
| --- | --- |
| `npm run check` | Type checks the interface |
| `npm run app` | Builds the exe |
| `npm run ship` | Builds the exe, portable zip and setup file into `build/`, then clears the Cargo cache. Run `npx tauri build --bundles nsis` once first |
| `npm run icon` | Redraws the app icon |

The code is in `src/` (Svelte and TypeScript), `src-tauri/` (Rust) and `site/` (the website). The requirements and design system are in [docs/SPEC.md](docs/SPEC.md).

## Known limits

- SQL Server support has not been run against a live server yet, and MongoDB has not been tried against a server of your own.
- The debugger has only been tried with Python, Node.js and GCC installed on the PC, not with the downloadable packs.
- There is no language server, so completion covers common cases only.
- Windows only.

## Help test it

[docs/TESTING.md](docs/TESTING.md) has ten things to try in about 30 minutes, and how to report what goes wrong.

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to send one, and the [code of conduct](CODE_OF_CONDUCT.md) applies to everyone taking part. Please report security problems the way [SECURITY.md](SECURITY.md) describes.

## Credits

Diagram editing uses parts of [draw.io](https://github.com/jgraph/drawio) under the Apache License 2.0. EJS (Apache 2.0) renders `.ejs` pages, and the file and language icons are line drawings from the [Catppuccin icon set](https://github.com/catppuccin/vscode-icons) (MIT), with a few more drawn for Quadra. The editor is [CodeMirror](https://codemirror.net), the shell is [Tauri](https://tauri.app), and the fonts are Familjen Grotesk and Spline Sans Mono under the SIL Open Font License.

## Licence

[MIT](LICENSE)
