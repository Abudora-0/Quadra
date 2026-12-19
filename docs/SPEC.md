# Quadra: requirements and design handoff

Quadra is a free, personal Windows 10+ desktop app that puts code, databases, diagrams and live web preview in one light window for university work.

## Product

Quadra replaces per-language PATH setup, command-line runs and separate database and diagram tools with one window. The owner is a CS student who uses it for lab work and assignments.

Four tools, one shell:
- Code: editor, language switcher, Run and Stop, stdin box, output panel, tabs and files, autosave.
- Data: SQL editor and results grid for SQLite, MySQL and MongoDB, plus connect-only SQL Server.
- Diagrams: drag-first flowchart, UML class, sequence, ER, DFD and use case diagrams, with an optional code mode.
- Live preview: HTML, CSS and JavaScript rendered beside the editor as you type.

Hard constraints:
- Target machine: budget laptop, about 8 GB RAM, i5-class CPU. Idle RAM under 150 MB for the core app.
- The core installer stays tiny. Every compiler, runtime and database is an optional pack downloaded on demand.
- No admin rights and no PATH changes. Everything lives in one app folder.
- Works offline once packs are installed.
- Windows 10 or later, 64-bit.

Extras that must ship: starter templates and snippets, sample practice databases (Library, Hospital, Online shop), export of code plus output as an image or PDF for assignments, saved stdin inputs, autosave.

## Architecture

Tauri 2 is agreed. The rest is a proposal for you to confirm or challenge before building.

| Layer | Proposal | Why |
| --- | --- | --- |
| Shell | Tauri 2 (Rust core, system WebView2) | Small footprint, no bundled Chromium |
| UI | TypeScript with Svelte 5 (Vite), plain CSS variables for themes | Language themes are just swapped variable sets |
| Editor | CodeMirror 6 | Lighter than Monaco on an 8 GB laptop, themeable |
| Process runner | Rust side spawns compiler and program as child processes, streams stdout and stderr to the UI, accepts stdin, kills the process tree on Stop | Run, Stop and stdin all depend on it |
| Pack manager | Rust module: download, verify checksum, unzip into the app folder, record in a manifest | One mechanism for every language and database |
| Databases | SQLite via rusqlite. MariaDB as a child process started on first use and stopped after idle. MongoDB as a child process. SQL Server through a client driver only | Lazy servers keep RAM low |
| Diagrams | Embedded open-source draw.io editor, with Mermaid for code mode | Proven drag editor, no need to build one |
| Live preview | Built-in static file server plus an iframe, reload on save | No pack needed |
| Storage | Plain files in the project folder, small JSON for settings and the pack manifest | Easy to back up and inspect |

Process lifetime rule: any server process Quadra starts (MariaDB, MongoDB, preview server, a running program) must be stopped when the app closes, and no orphan may survive a crash on the next launch.

## Packs

A pack is a compiler, runtime or database downloaded from its official source on demand. The core app ships with none.
- Packs install into <app folder>/packs/<name>/. Nothing is written to PATH, the registry or Program Files.
- Before use, verify the download against the publisher's checksum. Show a clear error if it fails.
- Each pack shows size on disk, status (installed, not installed, found on this PC) and a single Install or Remove button.
- Use existing installs: detect Java, Python and others already on the PC and offer to use them with zero extra disk.
- Portable mode: the whole app folder can live on a USB drive and keep working.
- The install folder can be changed. The Packs screen shows total storage split into app and packs.
- When the user presses Run for a language whose pack is missing, offer to install it right there, then continue the run.
- Remove deletes the pack folder and updates the manifest. It never touches the user's own project files.

## Languages

Every language has its own accent colour. The whole UI retints when the user switches language (see Design system). Sizes are approximate, read them from the real download.

| Language | Pack | Run command | File | Pack size |
| --- | --- | --- | --- | --- |
| Python | Python 3.14 | python grades.py | grades.py | 24 MB |
| C | GCC 13 (MinGW) | gcc grades.c -o grades && grades | grades.c | 110 MB |
| C++ | GCC 13 (MinGW), shared with C | g++ grades.cpp -o grades && grades | grades.cpp | shared |
| C# | .NET 10 SDK | dotnet run Grades.cs | Grades.cs | 380 MB |
| Java | JDK 21 (or existing install) | javac Grades.java && java Grades | Grades.java | 210 MB |
| JavaScript | Node 26 | node grades.js | grades.js | 45 MB |
| TypeScript | Node 26 plus TypeScript | tsc grades.ts && node grades.js | grades.ts | +7 MB |
| PHP | PHP 8.3 | php grades.php | grades.php | 32 MB |
| HTML, CSS, EJS | none, built-in preview server | open in Live preview | index.html | 0 |

Later: MERN and other stack templates. Not in the first release.

## Databases

| Engine | How it runs | Notes |
| --- | --- | --- |
| SQLite | Built into the app, no pack | Default for quick practice |
| MySQL | Bundled MariaDB 11.8 LTS as the MySQL-compatible engine, about 190 MB pack | Starts on first use, sleeps after 10 idle minutes, local port 3307 |
| MongoDB | Optional download, about 870 MB (server and shell) | Needs a CPU with AVX. Warn before install if the CPU lacks it. Local port 27018 |
| SQL Server | Connect only, no engine installed | The user supplies host and login for a server they already have |

- The Data screen has a connection and schema tree, a SQL editor, a results grid, Export CSV and a mini schema panel.
- Practice databases (Library, Hospital, Online shop) load with one click.
- Import a .sql file into the active database.
- Generate ER diagram: reads the schema of the open database and builds an ER diagram in the Diagrams tool. Moving boxes in the diagram never changes the database.
- MongoDB has a document view: collections on the left, the query editor on top, expandable JSON results and Export JSON.

## Diagrams

Diagrams are very important to the owner. They are drag-first, with code as an optional mode.
- Types: flowchart, UML class, sequence, ER, DFD, use case.
- Drag mode: shape library on the left, canvas in the middle, properties panel on the right. Boxes and arrows are separate objects that can be moved, resized and relabelled.
- Code mode: Mermaid first, PlantUML later. The code view stays in sync with the canvas where the diagram type allows it.
- Export: PNG, SVG and PDF, with a light-for-print option.
- The diagram editor is open source (draw.io), about 54 MB before trimming, included with the app, not a separate download.
- ER specifics: entity boxes list fields with PK and FK tags. One-to-many arrows point to the many side and carry a short label.
- Diagram files save as plain files in the project folder (for example library.erd) so they sit next to code and SQL.

## Screens

Nine screens were designed at 1280 by 800. The direction is called Lagoon: dark teal, classic IDE layout, lime accent by default.

| Screen | What it holds | Behaviour to build |
| --- | --- | --- |
| Home | Four tool tiles (Code, Data, Diagrams, Live preview), recent files, start-from-template chips, packs summary | Tiles open each tool. Recents reopen files. Templates create a project |
| Code | Top bar with language chips, Run and Stop, left rail, file tree, tabs, editor, output panel with command line, Output, Input and Problems tabs, stdin box, status bar | Switching language retints the UI and swaps file, command and pack info. Run streams output live. Stop kills the process tree |
| Language themes | Nine palette cards with swatches and hex values | Reference only. Same data drives the Code screen |
| Data | Engine chips, server status card, tables with PK and FK tags, practice databases, SQL editor, results grid, Export CSV | Run executes the selection or the whole script. Results show row count and time |
| Diagrams | Type chips, Drag and Code toggle, shape library, canvas, properties panel, code view | Drag shapes, edit fields, export |
| Live preview | File tabs and editor, browser frame with address bar, Desktop, Tablet and Phone sizes, console drawer | Reload on save or keystroke. Console shows logs and errors |
| Packs | Grouped rows for languages, databases and tools with status, size and Install or Remove, storage card, two toggles, install folder | Install and Remove update total storage live |
| Export as image | Modal with a live preview sheet, format PNG, PDF or SVG, Dark or Light-for-print look, toggles for output, line numbers and name header, task title field | Save or copy. The sheet shows code, output, name and registration number fields |
| Logo | Four-tile mark, meaning, icon sizes, light and one-colour versions | Source for the app icon and favicon |

All tool screens share one frame: 52 px top bar, 56 px icon rail, 28 px status bar. The accent colour and the tinted greys change with the language.

## Design system

Fonts: Familjen Grotesk for the interface (400, 500, 600, 700). Spline Sans Mono for code and output (400, 500, 600). Bundle both with the app, no network fetch.

Default Lagoon tokens: background #0A1F21, editor #0C2528, panel #0F2A2D, raised #14363A, border #1F4A4F, strong border #2B6A70, text #DDEBE6, muted text #9DBBB5, accent lime #C8F25A with dark text #0A1F21 on it.

Layout rules: 52 px top bar, 56 px rail, 232 px file panel, 28 px status bar. Corner radius 9 px for buttons, 14 to 22 px for cards. Icons are 1.7 px stroke line icons, no emoji. Real buttons and labelled inputs, text contrast at least 4.5 to 1.

Language themes. Each language swaps the first eight colours below. Text colours and syntax colours never change.

| Language | Background | Editor | Panel | Raised | Border | Strong border | Accent | Dot |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Python | #0A1F14 | #0C2519 | #0F2A1C | #143624 | #1F4A31 | #2B6A46 | #7BE08A | #5FD07A |
| C | #0A1726 | #0C1C2E | #0F2236 | #142E48 | #1F4468 | #2B5F8E | #6EB1FF | #6EB1FF |
| C++ | #080D24 | #0A112D | #0D1536 | #131D48 | #1E2D6B | #2D44A6 | #6C8CFF | #5C7DF0 |
| C# | #150E26 | #1A1130 | #1D1438 | #271A4A | #3A2670 | #5738A8 | #B48CFF | #A478E0 |
| Java | #1F0F12 | #251317 | #2A161B | #381D23 | #5A2A33 | #8A3F4B | #FF7A6B | #E5765C |
| JavaScript | #1C1A08 | #221F0A | #27240D | #33300F | #524C16 | #7E7522 | #F5D547 | #F0D34A |
| TypeScript | #071A2A | #0A2133 | #0C2740 | #123454 | #1B4C78 | #2A6FA8 | #35B6F2 | #4F8FDB |
| PHP | #121228 | #161733 | #1A1B3D | #242650 | #343775 | #4F54B0 | #8E96FF | #8A91D6 |
| HTML and CSS | #1F110B | #26150E | #2C1A12 | #3A2418 | #5C3724 | #8A5236 | #FF8A5C | #E8754A |

Tool accents: Code lime #C8F25A, Data cyan #5CC8E0 on a #081F26 base, Diagrams mint #9FE3D6, Live preview pale #E4EEE9. Data screen uses base #081F26, panel #0A252D, raised #123844, border #1B4A58, strong border #2A6A7E.

Syntax colours (all themes): keyword #FF9AB3, type and builtin #9FE3D6, function #7CC4FF, string #BFE59A, number #FFD28A, comment #6F9A94, default text #DDEBE6.

Language and file icons: one-colour line drawings from an open icon set (Catppuccin, MIT) in the real app, coloured by kind. The mockups used plain colour dots.

Logo (updated 2026-12-16): a Q ring whose tail is a text cursor block. Ring #F2F2F3 on dark (follows the text colour in the app), cursor #60CDFF. Wordmark is the lowercase word quadra in Spline Sans Mono semibold. The four tool tiles (blue Code, violet Data, amber Diagrams, coral Live preview) remain as the tool icons on the Home screen. Source: src/lib/ui/mark.ts.

<svg viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
  <rect x="1" y="1" width="12" height="12" rx="4" fill="#C8F25A"/>
  <circle cx="21" cy="7" r="6" fill="#7CC4FF"/>
  <circle cx="7" cy="21" r="6" fill="#9FE3D6"/>
  <rect x="15" y="15" width="12" height="12" rx="4" fill="#E4EEE9"/>
</svg>

## Build order

Build in small steps and run the app after each one. Do not start a milestone before the previous one works.

1. Shell and theme. Tauri 2 project, the frame (top bar, rail, panels, status bar), fonts, CSS variable themes, Home screen, navigation between tools.
2. Editor and run for Python. CodeMirror editor, tabs, files, autosave, process runner with live output, stdin box, Stop. Python pack as the first pack.
3. Pack manager. Download, checksum, unzip, manifest, Packs screen, detect existing installs, offer install when Run needs a missing pack.
4. More languages. C and C++ (GCC), Java, JavaScript, TypeScript, PHP, C#. Language switching with the retint, templates and snippets.
5. Live preview. Static server, device sizes, console drawer.
6. Data. SQLite first, then MariaDB with lazy start and idle sleep, results grid, practice databases, SQL import, CSV export. MongoDB and SQL Server last.
7. Diagrams. Embed the diagram editor, file save, export, Mermaid code mode, ER generation from a database.
8. Export as image. Code plus output sheet to PNG, PDF and SVG, with the light-for-print look.
9. Polish. App icon from the logo, installer, portable mode, performance check on an 8 GB laptop, accessibility pass.

Done means: cold start under 3 seconds, idle RAM under 150 MB for the core app, and a clean uninstall that leaves no files outside the app folder.

## Deferred and open questions

Deferred (wanted later, not in the first release):
- Debugger with breakpoints and step controls.
- Git UI.
- Extension system.
- Full language servers (autocomplete beyond basic words).
- MERN and other stack templates.
- PlantUML in diagram code mode.

Decisions (confirmed by the owner, 2026-12-13):
- UI: Svelte 5. Editor: CodeMirror 6.
- Versions: Python 3.14, .NET 10, Node 26, MariaDB 11.8 LTS. The mockups still show the older numbers.
- MariaDB comes from archive.mariadb.org (Windows zip), verified with its sha256sums.txt.
- draw.io: ship its web build inside the app with the Apache 2.0 licence. Its icon terms forbid use in Atlassian products, and its name and logo must not be used.
- MongoDB view (design at milestone 6): collections on the left, query box on top, expandable JSON results.
- Title bar: window buttons are merged into the 52 px top bar. Windows 11 snap layouts flyout is not done yet.
- Portable zip is the main download. WebView2 data stays in data/ beside the exe.
- Name: keep Quadra, check again before any public release.
- MongoDB (2026-12-14): 8.0 server plus MongoDB's own shell (mongosh), so queries are typed exactly as in its documentation. 6.0 would be smaller but is no longer supported.
- SQL Server (2026-12-14): through the ODBC drivers Windows already has (odbc-api). Windows sign-in or a SQL login, and the password is never saved.
- Installer (2026-12-14): a setup file that writes nothing to the registry, so it is not listed in Installed apps and brings its own uninstaller. Built by `npm run ship` next to the portable zip.

Design mockups: docs/design/quadra-screens.html (nine screens, open in a browser). Where they differ from the tables above, follow the mockups for layout and this file for versions.
