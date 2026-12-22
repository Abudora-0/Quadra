/** Every call into the Rust side, with its types in one place. */
import { Channel, invoke } from '@tauri-apps/api/core'

export interface TreeNode {
  name: string
  path: string
  dir: boolean
  children: TreeNode[]
}

export interface FileText {
  text: string
  bom: boolean
  crlf: boolean
}

export interface Found {
  path: string
  version: string
}

export interface PackStatus {
  id: string
  version: string
  download_bytes: number
  disk_bytes: number
  installed: boolean
  /** Set when an install from this PC is in use instead */
  external: Found | null
  /** Why this pack would not work on this PC */
  warning: string | null
}

export interface PackOverview {
  dir: string
  custom_dir: boolean
  use_existing: boolean
  portable: boolean
  app_bytes: number
  packs_bytes: number
  packs: PackStatus[]
}

export interface InstallProgress {
  stage: 'download' | 'verify' | 'unpack'
  done: number
  total: number
}

export type TerminalEvent =
  | { type: 'output'; stream: 'out' | 'err'; text: string }
  | { type: 'exit'; code: number | null; stopped: boolean }

export type RunEvent =
  | { type: 'output'; stream: 'out' | 'err'; text: string }
  | { type: 'started' }
  | { type: 'exit'; code: number | null; ms: number; stopped: boolean }
  | ({ type: 'paused' } & Pause)

export interface Pause {
  reason: 'breakpoint' | 'step' | 'exception'
  message: string
  /** Where the program is, the innermost call first */
  frames: { name: string; file: string; line: number; locals: { name: string; value: string }[] }[]
}

export interface Breakpoint {
  file: string
  line: number
}

export type Step = 'continue' | 'over' | 'into' | 'out'

/** The engines that take SQL */
export type Engine = 'sqlite' | 'mysql' | 'mssql'
export type EngineId = Engine | 'mongodb'
export type ServerStatus = 'stopped' | 'starting' | 'running'

export interface Table {
  name: string
  view: boolean
  columns: { name: string; kind: string; pk: boolean; fk: string | null }[]
}

export interface QueryResult {
  columns: { name: string; numeric: boolean }[]
  /** The first rows only, total says how many there are */
  rows: (string | null)[][]
  total: number
  truncated: boolean
}

export interface Report {
  messages: { line: number; statement: string; text: string; ok: boolean }[]
  results: (QueryResult | Documents)[]
  ran: number
  failed: boolean
  ms: number
  /** The server database in use afterwards */
  database: string | null
}

/** What one MongoDB statement gave back */
export interface Documents {
  docs: unknown[]
  /** There were more than these */
  more: boolean
  /** Came from a search, rather than being one value */
  found: boolean
}

export interface Collection {
  name: string
  /** Null for a view */
  count: number | null
}

export interface MongoReport extends Report {
  results: Documents[]
  database: string
  databases: string[]
  collections: Collection[]
}

export interface SqlLogin {
  server: string
  windows: boolean
  user: string
  password: string
  trust: boolean
}

function channel<T>(onMessage: (message: T) => void) {
  const result = new Channel<T>()
  result.onmessage = onMessage
  return result
}

export interface Change {
  path: string
  /** Where a renamed file used to be */
  from: string | null
  /** Git's letter for what is ready to commit, and for what is not yet */
  staged: string | null
  unstaged: string | null
}

export interface GitStatus {
  installed: boolean
  /** The top folder of the repository the project is in */
  repo: string | null
  /** False when that folder is above the project */
  own: boolean
  branch: string
  upstream: boolean
  remote: boolean
  ahead: number
  behind: number
  identity: boolean
  /** A merge is half done, waiting for its conflicts to be settled */
  merging: boolean
  changes: Change[]
  more: number
}

export interface Stash {
  index: number
  message: string
}

export interface Commit {
  hash: string
  author: string
  when: string
  subject: string
  refs: string
}

export interface Extension {
  id: string
  enabled: boolean
  error: string | null
  name: string
  description: string
  /** By file extension */
  snippets: Record<string, { prefix: string; detail: string; body: string }[]>
  templates: { name: string; files: Record<string, string> }[]
  runners: { name: string; extensions: string[]; compile: string[]; run: string[] }[]
  languages: { name: string; extensions: string[]; syntax: string }[]
}

export interface Update {
  latest: string
  newer: boolean
  url: string
  notes: string
}

export interface SearchHit {
  path: string
  line: number
  column: number
  before: string
  matched: string
  after: string
}

/** How one run of a practice check went */
export interface Checked {
  stdout: string
  stderr: string
  code: number | null
  timed_out: boolean
}

export const api = {
  searchFiles: (root: string, query: string, caseSensitive: boolean, wholeWord: boolean, regex: boolean) =>
    invoke<{ hits: SearchHit[]; files: number; more: boolean }>('search_files', { root, query, caseSensitive, wholeWord, regex }),
  checkUpdate: (current: string) => invoke<Update>('check_update', { current }),
  openReleasePage: (url: string) => invoke<void>('open_release_page', { url }),
  listExtensions: () => invoke<{ folder: string; items: Extension[] }>('list_extensions'),
  setExtension: (id: string, on: boolean) => invoke<void>('set_extension', { id, on }),
  openExtensions: (example: boolean) => invoke<void>('open_extensions', { example }),
  gitStatus: (root: string) => invoke<GitStatus>('git_status', { root }),
  gitInit: (root: string) => invoke<void>('git_init', { root }),
  gitDiff: (repo: string, path: string, staged: boolean, untracked: boolean) =>
    invoke<string>('git_diff', { repo, path, staged, untracked }),
  gitStage: (repo: string, paths: string[], stage: boolean) => invoke<void>('git_stage', { repo, paths, stage }),
  gitDiscard: (repo: string, path: string, untracked: boolean) => invoke<void>('git_discard', { repo, path, untracked }),
  gitCommit: (repo: string, message: string) => invoke<void>('git_commit', { repo, message }),
  gitIdentity: (repo: string, name: string, email: string) => invoke<void>('git_identity', { repo, name, email }),
  gitLog: (repo: string) => invoke<Commit[]>('git_log', { repo }),
  gitShow: (repo: string, hash: string) => invoke<string>('git_show', { repo, hash }),
  gitBranches: (repo: string) => invoke<string[]>('git_branches', { repo }),
  gitSwitch: (repo: string, branch: string, create: boolean) => invoke<void>('git_switch', { repo, branch, create }),
  gitSync: (repo: string, push: boolean) => invoke<void>('git_sync', { repo, push }),
  gitStashList: (repo: string) => invoke<Stash[]>('git_stash_list', { repo }),
  gitStashPush: (repo: string, message: string) => invoke<void>('git_stash_push', { repo, message }),
  gitStashApply: (repo: string, index: number, drop: boolean) => invoke<void>('git_stash_apply', { repo, index, drop }),
  gitStashDrop: (repo: string, index: number) => invoke<void>('git_stash_drop', { repo, index }),
  gitMerge: (repo: string, branch: string) => invoke<'merged' | 'conflicts'>('git_merge', { repo, branch }),
  gitMergeAbort: (repo: string) => invoke<void>('git_merge_abort', { repo }),
  gitConflictText: (repo: string, path: string) => invoke<string>('git_conflict_text', { repo, path }),
  gitResolve: (repo: string, path: string, text: string) => invoke<void>('git_resolve', { repo, path, text }),
  gitClone: (url: string) => invoke<string>('git_clone', { url }),
  ensureProject: (root: string) => invoke<void>('ensure_project', { root }),
  portablePath: (path: string) => invoke<string>('portable_path', { path }),
  listTree: (root: string) => invoke<TreeNode[]>('list_tree', { root }),
  readFile: (root: string, path: string) => invoke<FileText>('read_file', { root, path }),
  writeFile: (root: string, path: string, file: FileText) =>
    invoke<void>('write_file', { root, path, ...file }),
  saveExport: (path: string, bytes: Uint8Array) =>
    // The picture travels as raw bytes, the path beside it
    invoke<void>('save_export', bytes, { headers: { path: encodeURIComponent(path) } }),
  createEntry: (root: string, path: string, dir: boolean) =>
    invoke<void>('create_entry', { root, path, dir }),
  renameEntry: (root: string, from: string, to: string) =>
    invoke<void>('rename_entry', { root, from, to }),
  deleteEntry: (root: string, path: string) => invoke<void>('delete_entry', { root, path }),

  loadSettings: () => invoke<unknown>('load_settings'),
  saveSettings: (settings: unknown) => invoke<void>('save_settings', { settings }),

  packOverview: () => invoke<PackOverview>('pack_overview'),
  detectInstalls: () => invoke<Record<string, Found>>('detect_installs'),
  installPack: (id: string, onProgress: (progress: InstallProgress) => void) =>
    invoke<void>('install_pack', { id, progress: channel(onProgress) }),
  cancelInstall: () => invoke<void>('cancel_install'),
  removePack: (id: string) => invoke<void>('remove_pack', { id }),
  useExistingInstall: (id: string) => invoke<void>('use_existing_install', { id }),
  forgetExistingInstall: (id: string) => invoke<void>('forget_existing_install', { id }),
  setPackOptions: (useExisting: boolean, portable: boolean) =>
    invoke<void>('set_pack_options', { useExisting, portable }),
  setPacksDir: (path: string | null) => invoke<void>('set_packs_dir', { path }),

  /** `install` runs npm install first, for a Node project with packages still to fetch */
  /** Breakpoints run the file under the debugger, null runs it plainly */
  runFile: (
    root: string,
    path: string,
    input: string,
    install: boolean,
    breakpoints: Breakpoint[] | null,
    onEvent: (event: RunEvent) => void,
  ) => invoke<void>('run_file', { root, path, input, install, breakpoints, events: channel(onEvent) }),
  debugStep: (step: Step) => invoke<void>('debug_step', { step }),
  debugBreakpoints: (root: string, breakpoints: Breakpoint[]) =>
    invoke<void>('debug_breakpoints', { root, breakpoints }),
  missingPackages: (root: string, path: string) => invoke<string[]>('missing_packages', { root, path }),
  sendInput: (text: string) => invoke<void>('send_input', { text }),
  endInput: () => invoke<void>('end_input'),
  stopRun: () => invoke<void>('stop_run'),
  /** Builds a file once and runs it on each input, for the practice checks */
  checkRun: (root: string, path: string, inputs: string[], onResult: (result: Checked) => void) =>
    invoke<void>('check_run', { root, path, inputs, results: channel(onResult) }),

  terminalCd: (root: string, cwd: string, target: string) => invoke<string>('terminal_cd', { root, cwd, target }),
  terminalRun: (root: string, cwd: string, line: string, onEvent: (event: TerminalEvent) => void) =>
    invoke<void>('terminal_run', { root, cwd, line, events: channel(onEvent) }),
  terminalInput: (text: string) => invoke<void>('terminal_input', { text }),
  terminalEndInput: () => invoke<void>('terminal_end_input'),
  terminalStop: () => invoke<void>('terminal_stop'),

  dbRun: (engine: Engine, root: string, database: string, script: string, firstLine: number) =>
    invoke<Report>('db_run', { engine, root, database, script, firstLine }),
  dbImport: (engine: Engine, root: string, database: string, path: string) =>
    invoke<Report>('db_import', { engine, root, database, path }),
  dbCancel: () => invoke<void>('db_cancel'),
  dbStatus: (engine: EngineId) => invoke<ServerStatus>('db_status', { engine }),
  dbDatabases: (engine: Engine) => invoke<string[]>('db_databases', { engine }),
  dbCreate: (engine: Engine, name: string) => invoke<void>('db_create', { engine, name }),
  dbSchema: (engine: Engine, root: string, database: string) =>
    invoke<Table[]>('db_schema', { engine, root, database }),
  /** Returns the database to open */
  dbPractice: (engine: Engine, root: string, name: string) => invoke<string>('db_practice', { engine, root, name }),
  dbExport: (result: number, path: string) => invoke<void>('db_export', { result, path }),

  mongoRun: (database: string, script: string, firstLine: number) =>
    invoke<MongoReport>('mongo_run', { database, script, firstLine }),
  /** The databases and collections, without running anything */
  mongoBrowse: (database: string) => invoke<MongoReport>('mongo_browse', { database }),
  /** Returns the database to open */
  mongoPractice: (name: string) => invoke<string>('mongo_practice', { name }),
  mongoExport: (result: number, path: string) => invoke<void>('mongo_export', { result, path }),

  /** Returns the server's version */
  mssqlConnect: (login: SqlLogin) => invoke<string>('mssql_connect', { login }),
  mssqlDisconnect: () => invoke<void>('mssql_disconnect'),

  /** Returns the port the project is served on */
  startPreview: (root: string) => invoke<number>('start_preview', { root }),
  openInBrowser: (path: string) => invoke<void>('open_in_browser', { path }),
}
