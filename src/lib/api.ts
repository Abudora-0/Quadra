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

export type RunEvent =
  | { type: 'output'; stream: 'out' | 'err'; text: string }
  | { type: 'started' }
  | { type: 'exit'; code: number | null; ms: number; stopped: boolean }

function channel<T>(onMessage: (message: T) => void) {
  const result = new Channel<T>()
  result.onmessage = onMessage
  return result
}

export const api = {
  ensureProject: (root: string) => invoke<void>('ensure_project', { root }),
  portablePath: (path: string) => invoke<string>('portable_path', { path }),
  listTree: (root: string) => invoke<TreeNode[]>('list_tree', { root }),
  readFile: (root: string, path: string) => invoke<FileText>('read_file', { root, path }),
  writeFile: (root: string, path: string, file: FileText) =>
    invoke<void>('write_file', { root, path, ...file }),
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

  runFile: (root: string, path: string, input: string, onEvent: (event: RunEvent) => void) =>
    invoke<void>('run_file', { root, path, input, events: channel(onEvent) }),
  sendInput: (text: string) => invoke<void>('send_input', { text }),
  endInput: () => invoke<void>('end_input'),
  stopRun: () => invoke<void>('stop_run'),

  /** Returns the port the project is served on */
  startPreview: (root: string) => invoke<number>('start_preview', { root }),
  openInBrowser: (path: string) => invoke<void>('open_in_browser', { path }),
}
